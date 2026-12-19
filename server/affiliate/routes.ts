import { Router, Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import jwt from 'jsonwebtoken';
import { db, User } from '../db';
import {
  registerAffiliateUser,
  loginAffiliateUser,
  sanitizeUserForAffiliate,
  isAgentOrManager,
  isManager,
  getEffectiveAffiliateRole,
} from './authService';
import { assignParentManager, getManagerTeam } from './hierarchyService';
import { getManagerTeamAgentFullInfo } from './managerTeamService';
import { findActiveSalesManagerByCode, salesManagerCanonicalCode, salesManagerPublicSummary } from './managerCodeService';
import {
  submitAgentRequest,
  submitManagerUpgradeRequest,
  listMyApplications,
  getAffiliateDashboardSummary,
  getAgentApplicationPrefill,
} from './applicationService';
import { createReferralSale, listMyReferrals } from './salesService';
import { attributePaidOrderToAgent } from './onlineAttribution';
import { getReferralOverviewForUser } from './referralOverview';
import { STANDARD_REJECTION_REASONS } from './rejectionReasons';
import {
  getAffiliateAdminStats,
  listAdminRequests,
  reviewAffiliateRequest,
  listAdminReferrals,
  verifyReferralSale,
  createManualAdminSale,
  importCsvSalesForAdmin,
  listAllAffiliatesForAdmin,
  listAdminAffiliatesDirectory,
  getAdminAgentFullProfile,
} from './adminService';
import {
  getOdooAdapterStatus,
  testOdooConnection,
  verifyOdooWebhookSignature,
  isOdooSyncActive,
} from './odooAdapter';
import {
  buildAffiliateContract,
  requiredContractLevelFor,
  hasAcceptedCurrentContract,
  recordContractAcceptance,
  getLatestAcceptance,
  getCommissionSettings,
} from './contractService';
import {
  getWalletSummary,
  listWalletTransactions,
  getLastPayoutDestination,
  listMyPayouts,
  createPayoutRequest,
  listAdminPayouts,
  reviewPayoutRequest,
  releasePendingCommissionsForWallet,
  releasePendingForSale,
  getAdminFinanceReport,
} from './walletService';
import { AffiliateContractLevel } from '../db';
import { getClientIp, getUserAgent } from '../auditLogger';
import { resolveReferralCode } from '../referralService';

type MiddlewareFn = (req: Request, res: Response, next: NextFunction) => any;

export function createAffiliateRouter(
  authMiddleware: MiddlewareFn,
  adminMiddleware: MiddlewareFn,
  jwtSecret: string
): Router {
  const router = Router();

  const NATIONAL_CARD_DIR = path.join(process.cwd(), 'data', 'national_id_cards');
  const NATIONAL_CARD_MIMES: Record<string, string> = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
  };
  const MAX_NATIONAL_CARD_BYTES = 2 * 1024 * 1024;
  const DATA_URL_RE = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=\s]+)$/;

  function parseNationalIdCardDataUrl(raw: unknown): { ok: true; mime: string; buffer: Buffer } | { ok: false; status: number; code: string; error: string } {
    const match = DATA_URL_RE.exec(String(raw || '').trim());
    if (!match) {
      return { ok: false, status: 400, code: 'INVALID_NATIONAL_ID_CARD', error: 'عکس کارت ملی باید JPG یا PNG باشد.' };
    }
    const mime = match[1];
    const buffer = Buffer.from(match[2].replace(/\s/g, ''), 'base64');
    if (!buffer.length) {
      return { ok: false, status: 400, code: 'INVALID_NATIONAL_ID_CARD', error: 'فایل عکس کارت ملی خوانا نیست.' };
    }
    if (buffer.length > MAX_NATIONAL_CARD_BYTES) {
      return { ok: false, status: 413, code: 'NATIONAL_ID_CARD_TOO_LARGE', error: 'حجم عکس کارت ملی نباید بیشتر از ۲ مگابایت باشد.' };
    }
    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8;
    const isPng = buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    if ((mime === 'image/jpeg' && !isJpeg) || (mime === 'image/png' && !isPng)) {
      return { ok: false, status: 400, code: 'INVALID_NATIONAL_ID_CARD', error: 'محتوای فایل با فرمت اعلام‌شده هم‌خوانی ندارد.' };
    }
    return { ok: true, mime, buffer };
  }

  function saveNationalIdCard(userId: number, mime: string, buffer: Buffer): { mime: string; path: string } {
    fs.mkdirSync(NATIONAL_CARD_DIR, { recursive: true });
    const ext = NATIONAL_CARD_MIMES[mime] || 'jpg';
    const fileName = `user-${userId}-${Date.now()}.${ext}`;
    const filePath = path.join(NATIONAL_CARD_DIR, fileName);
    fs.writeFileSync(filePath, buffer, { mode: 0o600 });
    return { mime, path: `data/national_id_cards/${fileName}` };
  }

  function issueAuthToken(res: Response, user: User): string {
    const token = jwt.sign({ sub: user.id, role: user.role }, jwtSecret, { expiresIn: '7d' });
    res.cookie('karovita_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.cookie('karovita_role', user.role, {
      sameSite: 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    return token;
  }

  // ============================================================================
  // 1. AUTH & PROFILE (/api/auth/register, /api/auth/login, /api/me/dashboard)
  // ============================================================================
  router.post('/auth/register', async (req: Request, res: Response) => {
    const { full_name, phone, email, password } = req.body || {};
    const result = await registerAffiliateUser({ full_name, phone, email, password });
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    const token = issueAuthToken(res, result.user);
    return res.status(201).json({
      token,
      user: sanitizeUserForAffiliate(result.user),
    });
  });

  router.post('/auth/login', async (req: Request, res: Response) => {
    const { phone, password } = req.body || {};
    const result = await loginAffiliateUser(phone, password);
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    const token = issueAuthToken(res, result.user);
    return res.json({
      token,
      user: sanitizeUserForAffiliate(result.user),
    });
  });

  router.get('/me/dashboard', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const summary = getAffiliateDashboardSummary(user.id);
    if (!summary) {
      return res.status(404).json({ message: 'کاربر یافت نشد.' });
    }
    const requiredLevel = requiredContractLevelFor(user);
    const contractAccepted = hasAcceptedCurrentContract(user, requiredLevel);
    return res.json({
      user: sanitizeUserForAffiliate(user),
      ...summary,
      contract: {
        required_level: requiredLevel,
        accepted: contractAccepted,
      },
    });
  });

  // ============================================================================
  // 2b. CONTRACT GATE (/api/affiliate/contract/...)
  // قبل از نمایش پنل نمایندگی، کاربرِ دارای نقش agent/manager باید نسخه‌ی جاری
  // قرارداد نقش خودش را پذیرفته باشد. این گیت هم سمت سرور (API های حساس ۴۰۳)
  // و هم سمت کلاینت (پاپ‌آپ پذیرش) اعمال می‌شود.
  // ============================================================================

  // دریافت قرارداد لازم برای نقش فعلی کاربر
  router.get('/contract/required', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const level = requiredContractLevelFor(user);
    return res.json({
      required_level: level,
      accepted: level ? hasAcceptedCurrentContract(user, level) : true,
      latest_acceptance: level ? getLatestAcceptance(user.id, level) : null,
    });
  });

  // دریافت متن کامل قرارداد جاری برای یک سطح
  router.get('/contract/:level', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const level = req.params.level as AffiliateContractLevel;
    if (level !== 'agent' && level !== 'manager') {
      return res.status(400).json({ code: 'INVALID_CONTRACT_LEVEL', message: 'سطح قرارداد باید agent یا manager باشد.' });
    }
    const effective = getEffectiveAffiliateRole(user);
    const allowed =
      level === 'agent' ? (effective === 'agent' || effective === 'manager' || effective === 'admin') : (effective === 'manager' || effective === 'admin');
    if (!allowed && user.affiliate_role !== level && user.role !== 'admin') {
      return res.status(403).json({ code: 'CONTRACT_LEVEL_FORBIDDEN', message: 'دسترسی به متن این قرارداد ندارید.' });
    }
    return res.json({ contract: buildAffiliateContract(user, level) });
  });

  // پذیرش قرارداد (امضای الکترونیکی)
  router.post('/contract/:level/accept', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const level = req.params.level as AffiliateContractLevel;
    if (level !== 'agent' && level !== 'manager') {
      return res.status(400).json({ code: 'INVALID_CONTRACT_LEVEL', message: 'سطح قرارداد باید agent یا manager باشد.' });
    }
    const result = recordContractAcceptance(user, level, getClientIp(req), getUserAgent(req));
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.status(201).json({
      message: level === 'manager' ? 'قرارداد مدیر فروش کارویتا با موفقیت پذیرفته شد.' : 'قرارداد نمایندگی کارویتا با موفقیت پذیرفته شد.',
      acceptance: result.acceptance,
    });
  });

  // دریافت اطلاعات پذیرش / وضعیت قراردادها برای کاربر
  router.get('/contracts/my', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const list = (db.affiliateContractAcceptances || [])
      .filter((a) => a.user_id === user.id)
      .sort((x, y) => y.id - x.id);
    return res.json({
      commission: getCommissionSettings(),
      contract_versions: { agent: '2.0', manager: '2.0' },
      acceptances: list,
    });
  });

  // ============================================================================
  // 2. REQUESTS (/api/requests/agent, /api/requests/manager, /api/requests/my)
  // ============================================================================
  router.get('/requests/agent/prefill', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const prefill = getAgentApplicationPrefill(user.id);
    if (!prefill) {
      return res.status(404).json({ message: 'کاربر یافت نشد.' });
    }
    return res.json({ prefill });
  });

  // اعتبارسنجی زنده کد معرف مدیر فروش در فرم درخواست نمایندگی
  router.get('/requests/agent/validate-manager-code', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const result = findActiveSalesManagerByCode(code, user.id);
    if (!result.ok) {
      return res.status(200).json({ valid: false, code: result.code, message: result.error });
    }
    return res.status(200).json({ valid: true, manager: salesManagerPublicSummary(result.manager) });
  });

  router.post('/requests/agent', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const { full_name, phone, email, national_code, national_id_card_data_url, city, activity_field, description, user_note, sales_manager_code } = req.body || {};
    const parsedCard = parseNationalIdCardDataUrl(national_id_card_data_url);
    if (!parsedCard.ok) {
      return res.status(parsedCard.status).json({ code: parsedCard.code, message: parsedCard.error });
    }
    const savedCard = saveNationalIdCard(user.id, parsedCard.mime, parsedCard.buffer);
    const result = submitAgentRequest({
      user_id: user.id,
      full_name,
      phone,
      email,
      national_code,
      national_id_card: savedCard,
      city,
      activity_field,
      description: description ?? user_note,
      sales_manager_code: req.body.salesManagerCode ?? sales_manager_code,
    });
    if (!result.ok) {
      // درخواست ثبت نشد؛ فایل یتیم نباید روی سرور بماند
      try { fs.unlinkSync(path.join(process.cwd(), savedCard.path)); } catch { /* ignore */ }
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.status(201).json({
      message: 'درخواست نمایندگی شما ثبت شد و در انتظار بررسی مدیریت است.',
      request: result.application,
      user: sanitizeUserForAffiliate(user),
    });
  });

  router.post('/requests/manager', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const { user_note, description } = req.body || {};
    const result = submitManagerUpgradeRequest(user.id, description ?? user_note);
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.status(201).json({
      message: 'درخواست ارتقا به مدیر فروش ثبت شد و برای تایید مدیریت ارسال گردید.',
      request: result.application,
    });
  });

  router.get('/requests/my', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const requests = listMyApplications(user.id);
    return res.json({ count: requests.length, requests });
  });

  // ============================================================================
  // 3. REFERRALS & SALES (/api/referrals, /api/referrals/my)
  // ============================================================================
  router.post('/referrals', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    if (!isAgentOrManager(user)) {
      return res.status(403).json({
        code: 'AGENT_ROLE_REQUIRED',
        message: 'فقط نمایندگان تاییدشده یا مدیران فروش مجاز به ثبت مشتری و فروش هستند.',
      });
    }
    // گیت قرارداد: تا پذیرش نسخه‌ی جاری، ثبت فروش/بازارهای مالی قفل است
    const requiredLevel = requiredContractLevelFor(user);
    if (!hasAcceptedCurrentContract(user, requiredLevel)) {
      return res.status(403).json({
        code: 'CONTRACT_NOT_ACCEPTED',
        message: 'پیش از استفاده از پنل نمایندگی باید قرارداد جاری نقش خود را از بخش «پنل نمایندگی» پذیرفته باشید.',
      });
    }

    const {
      customer_name,
      customer_phone,
      customer_mobile,
      product_name,
      sale_amount,
      invoice_amount,
      invoice_ref,
      invoice_number,
      receipt_url,
      notes,
    } = req.body || {};

    const result = createReferralSale({
      agent_id: user.id,
      customer_name,
      customer_phone: customer_phone ?? customer_mobile,
      product_name,
      invoice_amount: invoice_amount ?? sale_amount ?? 0,
      invoice_ref: invoice_ref ?? invoice_number ?? null,
      receipt_url,
      notes,
      created_by: user.id,
      source: 'manual',
      auto_verify: false,
    });

    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }

    return res.status(201).json({
      message: 'اطلاعات مشتری و خرید ثبت شد و در انتظار تایید مدیریت است.',
      referral: {
        ...result.sale,
        verification_status: 'pending',
        customer_phone: result.sale.customer_mobile,
        sale_amount: result.sale.invoice_amount,
        invoice_ref: result.sale.invoice_number || null,
      },
    });
  });

  router.get('/referrals/my', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const referrals = listMyReferrals(user.id);
    return res.json({ count: referrals.length, referrals });
  });

  // 3a. نمای کلی مشتریان معرفی‌شده و خریدهایشان (نماینده / مدیر فروش)
  // دسترسی فقط بر اساس توکن؛ هیچ agent_id از کلاینت پذیرفته نمی‌شود.
  // scope=personal فقط فعالیت شخصی نماینده را برمی‌گرداند (بدون نمایندگان تیم مدیر فروش).
  router.get('/referrals/overview', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    if (!isAgentOrManager(user)) {
      return res.status(403).json({
        code: 'AGENT_ROLE_REQUIRED',
        message: 'دسترسی فقط برای نمایندگان تاییدشده، مدیران فروش یا ادمین مجاز است.',
      });
    }
    const scope = req.query.scope === 'personal' ? 'personal' : 'team';
    const overview = getReferralOverviewForUser(user.id, { scope });
    return res.json(overview);
  });

  // ============================================================================
  // 3b. WALLET & PAYOUTS (/api/wallet/*)
  // ============================================================================
  router.get('/wallet/me', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const role = getEffectiveAffiliateRole(user);
    if (role !== 'agent' && role !== 'manager' && user.role !== 'admin') {
      return res.status(403).json({
        code: 'AFFILIATE_ROLE_REQUIRED',
        message: 'کیف پول فقط برای نمایندگان و مدیران فروش فعال است.',
      });
    }
    return res.json({
      wallet: getWalletSummary(user.id),
      transactions: listWalletTransactions(user.id),
      last_destination: getLastPayoutDestination(user.id),
      payouts: listMyPayouts(user.id),
    });
  });

  router.post('/wallet/payouts', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const requiredLevel = requiredContractLevelFor(user);
    if (!hasAcceptedCurrentContract(user, requiredLevel)) {
      return res.status(403).json({
        code: 'CONTRACT_NOT_ACCEPTED',
        message: 'پیش از درخواست تسویه باید قرارداد جاری نقش خود را از بخش «پنل نمایندگی» پذیرفته باشید.',
      });
    }
    const result = createPayoutRequest(user.id, {
      amount: Number(req.body?.amount),
      iban: String(req.body?.iban || ''),
      card_number: req.body?.card_number ? String(req.body.card_number) : null,
      account_holder_name: String(req.body?.account_holder_name || ''),
    });
    if (!result.ok) {
      return res.status(400).json({ code: result.code, message: result.error });
    }
    return res.status(201).json({
      message: 'درخواست تسویه حساب ثبت شد و در انتظار تایید مدیریت است.',
      payout: result.payout,
      wallet: getWalletSummary(user.id),
    });
  });

  router.get('/wallet/payouts', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    const payouts = listMyPayouts(user.id);
    return res.json({ count: payouts.length, payouts });
  });

  // ============================================================================
  // 4. MANAGER HIERARCHY (/api/affiliate/manager/team)
  // ============================================================================
  router.get('/affiliate/manager/team', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    if (!isManager(user)) {
      return res.status(403).json({
        code: 'MANAGER_ROLE_REQUIRED',
        message: 'دسترسی فقط برای مدیران فروش (سطح ۲) یا ادمین مجاز است.',
      });
    }
    const team = getManagerTeam(user.id);
    return res.json({ count: team.length, team, my_code: salesManagerCanonicalCode(user) });
  });

  // اطلاعات کامل یک نماینده زیرمجموعه (تیم من) + مشتریان و اشتراک‌های آن‌ها
  router.get('/affiliate/manager/team/:agentId/full-info', authMiddleware, (req: Request, res: Response) => {
    const user = (req as any).user as User;
    if (!isManager(user)) {
      return res.status(403).json({
        code: 'MANAGER_ROLE_REQUIRED',
        message: 'دسترسی فقط برای مدیران فروش (سطح ۲) یا ادمین مجاز است.',
      });
    }
    const agentId = Number(req.params.agentId);
    if (!Number.isInteger(agentId) || agentId < 1) {
      return res.status(400).json({ code: 'INVALID_AGENT_ID', message: 'شناسه نماینده نامعتبر است.' });
    }
    const result = getManagerTeamAgentFullInfo(user.id, agentId);
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.json({ info: result.info });
  });

  router.post('/affiliate/manager/assign', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const agentId = Number(req.body?.agent_id);
    const managerId = req.body?.manager_id === null || req.body?.manager_id === '' ? null : Number(req.body?.manager_id);
    if (!Number.isInteger(agentId) || agentId < 1) {
      return res.status(400).json({ message: 'شناسه نماینده نامعتبر است.' });
    }
    if (managerId !== null && (!Number.isInteger(managerId) || managerId < 1)) {
      return res.status(400).json({ message: 'شناسه مدیر فروش نامعتبر است.' });
    }
    const result = assignParentManager(agentId, managerId);
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.json({ message: 'ساختار سلسله‌مراتبی نماینده بروزرسانی شد.', agent: result.agent });
  });

  // ============================================================================
  // 5. ADMIN PANEL (/api/admin/stats, /api/admin/requests, /api/admin/referrals)
  // ============================================================================
  router.get('/admin/stats', authMiddleware, adminMiddleware, (_req: Request, res: Response) => {
    return res.json(getAffiliateAdminStats());
  });

  router.get('/admin/affiliates', authMiddleware, adminMiddleware, (_req: Request, res: Response) => {
    const affiliates = listAllAffiliatesForAdmin();
    return res.json({ count: affiliates.length, affiliates });
  });

  // فهرست کامل نمایندگان (تاییدشده/ردشده) با فیلتر بر اساس نقش و نتیجه
  router.get('/admin/affiliates/directory', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const role = typeof req.query.role === 'string' ? req.query.role : undefined;
    const outcome = typeof req.query.outcome === 'string' ? req.query.outcome : undefined;
    const search = typeof req.query.search === 'string' ? req.query.search : undefined;
    const rows = listAdminAffiliatesDirectory({ role, outcome, search });
    const approved = rows.filter(r => r.outcome === 'approved').length;
    const rejected = rows.filter(r => r.outcome === 'rejected').length;
    const managers = rows.filter(r => r.affiliate_role === 'manager').length;
    const agents = rows.filter(r => r.affiliate_role === 'agent').length;
    return res.json({ count: rows.length, summary: { approved, rejected, managers, agents }, rows });
  });

  router.get('/admin/affiliates/:id/full-profile', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const agentId = Number(req.params.id);
    if (!Number.isInteger(agentId) || agentId < 1) {
      return res.status(400).json({ code: 'INVALID_AGENT_ID', message: 'شناسه نماینده نامعتبر است.' });
    }
    const result = getAdminAgentFullProfile(agentId);
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.json({ profile: result.profile });
  });

  router.get('/admin/requests', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const type = typeof req.query.type === 'string' ? req.query.type : undefined;
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const requests = listAdminRequests({ type, status });
    return res.json({ count: requests.length, requests });
  });

  router.get('/admin/requests/:id/national-id-card', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const id = Number(req.params.id);
    const app = db.affiliateApplications.find(a => a.id === id);
    if (!app) {
      return res.status(404).json({ message: 'درخواست یافت نشد.' });
    }
    const applicant = db.getUserById(app.user_id);
    const storedPath = applicant?.national_id_card_path || null;
    if (!storedPath) {
      return res.status(404).json({ message: 'عکس کارت ملی برای این درخواست ثبت نشده است.' });
    }
    const filePath = path.join(process.cwd(), storedPath);
    if (!filePath.startsWith(NATIONAL_CARD_DIR) || !fs.existsSync(filePath)) {
      return res.status(404).json({ message: 'فایل عکس کارت ملی یافت نشد.' });
    }
    res.setHeader('Cache-Control', 'no-store');
    return res.sendFile(filePath);
  });

  router.get('/admin/rejection-reasons', authMiddleware, adminMiddleware, (_req: Request, res: Response) => {
    return res.json({
      count: STANDARD_REJECTION_REASONS.length,
      reasons: STANDARD_REJECTION_REASONS.map((r) => ({ code: r.code, label: r.label, description: r.description })),
    });
  });

  router.patch('/admin/requests/:id/review', authMiddleware, adminMiddleware, async (req: Request, res: Response) => {
    const admin = (req as any).user as User;
    const requestId = Number(req.params.id);
    if (!Number.isInteger(requestId) || requestId < 1) {
      return res.status(400).json({ message: 'شناسه درخواست نامعتبر است.' });
    }
    const decision = req.body?.status;
    if (decision !== 'approved' && decision !== 'rejected') {
      return res.status(400).json({ message: 'وضعیت بررسی باید approved یا rejected باشد.' });
    }
    const adminNote = req.body?.admin_note ?? req.body?.rejection_reason ?? null;
    const result = await reviewAffiliateRequest(requestId, admin.id, decision, adminNote);
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.json({
      message: decision === 'approved' ? 'درخواست با موفقیت تایید شد.' : 'درخواست رد شد.',
      request: result.application,
      user: result.user,
    });
  });

  router.get('/admin/referrals', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const agentId = req.query.agent_id ? Number(req.query.agent_id) : undefined;
    const referrals = listAdminReferrals({ status, agent_id: agentId });
    return res.json({ count: referrals.length, referrals });
  });

  router.patch('/admin/referrals/:id/verify', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const admin = (req as any).user as User;
    const saleId = Number(req.params.id);
    if (!Number.isInteger(saleId) || saleId < 1) {
      return res.status(400).json({ message: 'شناسه رکورد فروش نامعتبر است.' });
    }
    const decision = req.body?.status ?? req.body?.verification_status;
    if (decision !== 'verified' && decision !== 'rejected') {
      return res.status(400).json({ message: 'وضعیت تایید باید verified یا rejected باشد.' });
    }
    const reason = req.body?.rejection_reason ?? req.body?.admin_note ?? null;
    const result = verifyReferralSale(saleId, admin.id, decision, reason);
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.json({
      message: decision === 'verified' ? 'خرید واقعی تایید شد.' : 'رکورد خرید رد شد.',
      referral: result.sale,
      agent_verified_customers_count: result.agent_verified_customers_count,
    });
  });

  router.post('/admin/referrals/manual', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const admin = (req as any).user as User;
    const agentId = Number(req.body?.agent_id);
    if (!Number.isInteger(agentId) || agentId < 1) {
      return res.status(400).json({ message: 'شناسه نماینده نامعتبر است.' });
    }
    const {
      customer_name,
      customer_phone,
      customer_mobile,
      product_name,
      sale_amount,
      invoice_amount,
      invoice_ref,
      invoice_number,
      receipt_url,
      notes,
      auto_verify,
    } = req.body || {};

    const result = createManualAdminSale({
      agent_id: agentId,
      customer_name,
      customer_phone: customer_phone ?? customer_mobile,
      product_name,
      invoice_amount: invoice_amount ?? sale_amount ?? 0,
      invoice_ref: invoice_ref ?? invoice_number ?? null,
      receipt_url,
      notes,
      admin_id: admin.id,
      auto_verify: auto_verify !== false,
    });

    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.status(201).json({
      message: 'خرید تاییدشده به‌صورت دستی برای نماینده ثبت شد.',
      referral: result.sale,
    });
  });

  router.post('/admin/referrals/import-csv', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const admin = (req as any).user as User;
    const csvText = String(req.body?.csv_text || '');
    const autoVerify = req.body?.auto_verify !== false;
    if (!csvText.trim()) {
      return res.status(400).json({ message: 'محتوای CSV خالی است.' });
    }
    const summary = importCsvSalesForAdmin(csvText, admin.id, autoVerify);
    return res.json({
      message: `ایمپورت انجام شد: ${summary.imported_count} رکورد موفق، ${summary.failed_count} خطا.`,
      ...summary,
    });
  });

  // ============================================================================
  // 5b. ADMIN WALLET, PAYOUTS & COMMISSION SETTINGS
  // ============================================================================
  router.get('/admin/commission-settings', authMiddleware, adminMiddleware, (_req: Request, res: Response) => {
    return res.json({ commission: getCommissionSettings() });
  });

  router.put('/admin/commission-settings', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const body = req.body || {};
    const percent = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 100) / 100 : null;
    const agentRate = percent(body.agent_commission_rate);
    const managerRate = percent(body.manager_commission_rate);
    const teamRate = body.team_incentive_rate === undefined ? undefined : percent(body.team_incentive_rate);
    const minWithdrawal = Number(body.min_withdrawal_amount);

    if (agentRate === null || managerRate === null || teamRate === null) {
      return res.status(400).json({ code: 'INVALID_RATE', message: 'درصد پورسانت باید عددی بین ۰ تا ۱۰۰ باشد.' });
    }
    if (body.min_withdrawal_amount !== undefined && (!Number.isFinite(minWithdrawal) || minWithdrawal < 0)) {
      return res.status(400).json({ code: 'INVALID_MIN_WITHDRAWAL', message: 'حداقل مبلغ برداشت نامعتبر است.' });
    }

    db.affiliateCommissionSettings.agent_commission_rate = agentRate;
    db.affiliateCommissionSettings.manager_commission_rate = managerRate;
    if (teamRate !== undefined) db.affiliateCommissionSettings.team_incentive_rate = teamRate;
    if (body.min_withdrawal_amount !== undefined) {
      db.affiliateCommissionSettings.min_withdrawal_amount = Math.floor(minWithdrawal);
    }
    db.saveToFile();
    return res.json({ message: 'تنظیمات پورسانت ذخیره شد.', commission: getCommissionSettings() });
  });

  router.get('/admin/finance-report', authMiddleware, adminMiddleware, (_req: Request, res: Response) => {
    return res.json(getAdminFinanceReport());
  });

  router.get('/admin/payouts', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const status = typeof req.query.status === 'string' ? req.query.status : undefined;
    const valid = status === 'pending' || status === 'paid' || status === 'rejected' ? status : undefined;
    const payouts = listAdminPayouts(valid);
    return res.json({ count: payouts.length, payouts });
  });

  router.patch('/admin/payouts/:id/review', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const admin = (req as any).user as User;
    const payoutId = Number(req.params.id);
    if (!Number.isInteger(payoutId) || payoutId < 1) {
      return res.status(400).json({ code: 'INVALID_PAYOUT_ID', message: 'شناسه درخواست تسویه نامعتبر است.' });
    }
    const decision = req.body?.status ?? req.body?.decision;
    if (decision !== 'paid' && decision !== 'rejected') {
      return res.status(400).json({ code: 'INVALID_DECISION', message: 'وضعیت باید paid یا rejected باشد.' });
    }
    const result = reviewPayoutRequest(payoutId, admin.id, decision, {
      tracking_code: req.body?.tracking_code,
      admin_note: req.body?.admin_note,
    });
    if (!result.ok) {
      const httpStatus = result.code === 'PAYOUT_NOT_FOUND' ? 404 : result.code === 'PAYOUT_ALREADY_REVIEWED' ? 409 : 400;
      return res.status(httpStatus).json({ code: result.code, message: result.error });
    }
    return res.json({ message: decision === 'paid' ? 'تسویه حساب تایید و پرداخت ثبت شد.' : 'درخواست تسویه رد شد.', payout: result.payout });
  });

  // آزادسازی فوری موجودی در انتظار (تست ادمین / مدیر پروژه)
  router.post('/admin/wallets/:userId/release-pending', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const admin = (req as any).user as User;
    const userId = Number(req.params.userId);
    if (!Number.isInteger(userId) || userId < 1) {
      return res.status(400).json({ code: 'INVALID_USER_ID', message: 'شناسه کاربر نامعتبر است.' });
    }
    const wallet = releasePendingCommissionsForWallet(userId, admin.id);
    return res.json({ message: 'موجودی در انتظار آزاد شد.', wallet });
  });

  router.post('/admin/wallets/sale/:saleId/release-pending', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const admin = (req as any).user as User;
    const saleId = Number(req.params.saleId);
    if (!Number.isInteger(saleId) || saleId < 1) {
      return res.status(400).json({ code: 'INVALID_SALE_ID', message: 'شناسه فروش نامعتبر است.' });
    }
    const result = releasePendingForSale(saleId, admin.id);
    if (!('available_balance' in result)) {
      return res.status(404).json({ code: 'PENDING_NOT_FOUND', message: result.error });
    }
    return res.json({ message: 'پورسانت این فروش آزاد شد.', wallet: result });
  });

  /**
   * دوباره‌سازی انتساب خرید پرداخت‌شده به نماینده (ادمین).
   * attributePaidOrderToAgent ایدیپوتنت است: اگر قبلاً ثبت شده، دوباره رکورد/پورسانت نمی‌سازد.
   * برای جبران خریدهایی که پیش از رفع باگ انتساب، رد شده‌اند.
   */
  router.post('/admin/orders/:id/re-attribute', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const orderId = Number(req.params.id);
    if (!Number.isInteger(orderId) || orderId < 1) {
      return res.status(400).json({ code: 'INVALID_ORDER_ID', message: 'شناسه سفارش نامعتبر است.' });
    }
    const order = db.orders.find((o) => o.id === orderId);
    if (!order) {
      return res.status(404).json({ code: 'ORDER_NOT_FOUND', message: 'سفارش یافت نشد.' });
    }
    const result = attributePaidOrderToAgent(orderId);
    if (result.created) {
      return res.json({ message: 'انتساب خرید به نماینده ثبت و پورسانت صادر شد.', sale: result.sale });
    }
    const reasonMessages: Record<string, string> = {
      already_attributed: 'این سفارش قبلاً به نماینده منتسب شده است.',
      order_not_paid: 'سفارش پرداخت‌شده نیست.',
      order_not_found: 'سفارش یافت نشد.',
      buyer_not_found: 'خریدار سفارش یافت نشد.',
      no_agent_referral: 'خریدار با کد معرف نماینده‌ای ثبت‌نام نکرده است.',
      agent_not_found: 'نماینده‌ی معرف یافت نشد.',
      agent_role_invalid: 'نماینده‌ی معرف سطح نمایندگی ندارد.',
      invalid_amount: 'مبلغ سفارش نامعتبر است.',
      customer_attributed_to_other_agent: 'این مشتری قبلاً برای نماینده‌ی دیگری ثبت شده است.',
      internal_error: 'خطای داخلی رخ داد.',
    };
    return res.status(409).json({ code: 'NOT_CREATED', reason: result.reason, message: reasonMessages[result.reason || 'internal_error'] || result.reason });
  });

  // ============================================================================
  // 6. ODOO API BRIDGE SETTINGS & WEBHOOK
  // ============================================================================
  router.get('/admin/affiliate/odoo', authMiddleware, adminMiddleware, (_req: Request, res: Response) => {
    return res.json({
      settings: {
        min_verified_customers_for_manager: db.affiliateSettings.min_verified_customers_for_manager,
        odoo_sync_enabled: db.affiliateSettings.odoo_sync_enabled,
        odoo_base_url: db.affiliateSettings.odoo_base_url,
        odoo_db: db.affiliateSettings.odoo_db,
        odoo_api_token_set: Boolean(db.affiliateSettings.odoo_api_token),
        odoo_webhook_secret_set: Boolean(db.affiliateSettings.odoo_webhook_secret),
        commission: getCommissionSettings(),
      },
      status: getOdooAdapterStatus(),
    });
  });

  router.patch('/admin/affiliate/odoo', authMiddleware, adminMiddleware, (req: Request, res: Response) => {
    const body = req.body || {};
    if (typeof body.min_verified_customers_for_manager === 'number' && body.min_verified_customers_for_manager >= 1) {
      db.affiliateSettings.min_verified_customers_for_manager = Math.floor(body.min_verified_customers_for_manager);
    }
    if (typeof body.odoo_sync_enabled === 'boolean') {
      db.affiliateSettings.odoo_sync_enabled = body.odoo_sync_enabled;
    }
    if (typeof body.odoo_base_url === 'string') {
      db.affiliateSettings.odoo_base_url = body.odoo_base_url.trim().replace(/\/+$/, '');
    }
    if (typeof body.odoo_db === 'string') {
      db.affiliateSettings.odoo_db = body.odoo_db.trim();
    }
    if (typeof body.odoo_api_token === 'string' && body.odoo_api_token.trim()) {
      db.affiliateSettings.odoo_api_token = body.odoo_api_token.trim();
    }
    if (typeof body.odoo_webhook_secret === 'string' && body.odoo_webhook_secret.trim()) {
      db.affiliateSettings.odoo_webhook_secret = body.odoo_webhook_secret.trim();
    }
    // پیوست نرخ پورسانت (بند ۳ هر دو قرارداد) — فقط ادمین
    const percent = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100 ? Math.round(v * 100) / 100 : null;
    if (body.commission && typeof body.commission === 'object') {
      const agentRate = percent(body.commission.agent_commission_rate);
      const managerRate = percent(body.commission.manager_commission_rate);
      const teamRate = percent(body.commission.team_incentive_rate);
      if (teamRate !== null) db.affiliateCommissionSettings.team_incentive_rate = teamRate;
      if (agentRate !== null) db.affiliateCommissionSettings.agent_commission_rate = agentRate;
      if (managerRate !== null) db.affiliateCommissionSettings.manager_commission_rate = managerRate;
    }
    db.saveToFile();
    return res.json({
      message: 'تنظیمات ماژول نمایندگی و پل ارتباطی Odoo ذخیره شد.',
      status: getOdooAdapterStatus(),
      commission: getCommissionSettings(),
    });
  });

  router.post('/admin/affiliate/odoo/test', authMiddleware, adminMiddleware, async (_req: Request, res: Response) => {
    const status = await testOdooConnection();
    return res.json(status);
  });

  router.post('/affiliate/odoo/webhook', (req: Request, res: Response) => {
    if (!isOdooSyncActive()) {
      return res.status(503).json({
        code: 'ODOO_SYNC_DISABLED',
        message: 'اتصال به Odoo در حال حاضر غیرفعال است (حالت MVP مستقل).',
      });
    }
    const sig = req.headers['x-odoo-signature'] as string | undefined;
    const raw = JSON.stringify(req.body || {});
    if (!verifyOdooWebhookSignature(raw, sig)) {
      return res.status(401).json({ code: 'INVALID_SIGNATURE', message: 'امضای وب‌هوک نامعتبر است.' });
    }
    const { referral_code, customer_name, customer_phone, product_name, invoice_amount, invoice_number, external_odoo_id } =
      req.body || {};
    const resolvedCode = resolveReferralCode(referral_code);
    if (!resolvedCode.ok) {
      const inactive = resolvedCode.reason === 'inactive';
      return res.status(inactive ? 400 : 404).json({
        code: inactive ? 'REFERRAL_CODE_INACTIVE' : 'AGENT_NOT_FOUND',
        message: resolvedCode.message || 'نماینده با این کد معرف یافت نشد.',
      });
    }
    const agent = resolvedCode.user;
    if (resolvedCode.kind === 'affiliate') {
      return res.status(400).json({ code: 'REFERRAL_CODE_NOT_AGENT', message: 'این کد معرف همکاری در فروش است، نه کد معرف نمایندگی.' });
    }
    const agentRole = getEffectiveAffiliateRole(agent);
    if (agentRole !== 'agent' && agentRole !== 'manager' && agent.role !== 'admin') {
      return res.status(400).json({ code: 'AGENT_ROLE_REQUIRED', message: 'کد واردشده متعلق به یک نماینده یا مدیر فروش نیست.' });
    }
    const result = createReferralSale({
      agent_id: agent.id,
      customer_name,
      customer_phone,
      product_name,
      invoice_amount: Number(invoice_amount || 0),
      invoice_ref: invoice_number || null,
      created_by: agent.id,
      source: 'odoo',
      auto_verify: true,
      external_odoo_id: external_odoo_id ? String(external_odoo_id) : null,
    });
    if (!result.ok) {
      return res.status(result.status).json({ code: result.code, message: result.error });
    }
    return res.status(201).json({ ok: true, referral: result.sale });
  });

  return router;
}
