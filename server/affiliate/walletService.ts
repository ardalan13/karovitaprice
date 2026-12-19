import { db, WalletRecord, WalletTransaction, PayoutRequestRecord } from '../db';
import { getCommissionSettings, COMMISSION_HOLD_DAYS } from './contractService';
import { emitUserNotification } from '../notificationService';

/* ============================================================
   سرویس کیف پول و موتور پورسانت نمایندگی (MVP)
   - ذخیره‌سازی در db.json (بدون SQL).
   - «اتمیک» = همه اعتبارسنجی‌ها قبل از هر تغییر، سپس یک بلوک تغییر + یک saveToFile.
   - هیچ‌کدام از توابع برای رویدادهای خارجی throw نمی‌کنند تا تایید فروش هرگز
     به‌خاطر خطای پورسانت شکست نخورد.
   - تولد ۱۴ روزه طبق قرارداد (COMMISSION_HOLD_DAYS): پورسانت ابتدا به
     pending_balance می‌رود و در لحظه‌ی بلوغ (در هر مشاهده/برداشت) به
     available_balance منتقل می‌شود (بلوغ تنبل بدون کرون).
   - آزادسازی فوری فقط برای ادمین/مدیر پروژه به‌منظور تست.
============================================================ */

export type CommissionCategory = 'direct' | 'team';

export interface WalletSummary {
  available_balance: number;
  pending_balance: number;
  locked_balance: number;
  total_earned: number;
  total_withdrawn: number;
  direct_commission_total: number;
  team_commission_total: number;
  direct_reversal_total: number;
  team_reversal_total: number;
  commission: ReturnType<typeof getCommissionSettings>;
}

/**
 * تفکیک نوع پورسانت مستقیم (نمایندگی) از تیمی (مدیر فروش).
 * برای تراکنش‌های قدیمی که commission_category ندارند از نوع/منبع تراکنش استنتاج می‌شود.
 */
export function commissionCategoryForTransaction(
  t: Pick<WalletTransaction, 'type' | 'source_agent_id' | 'commission_category'>,
): CommissionCategory | null {
  if (t.commission_category === 'direct' || t.commission_category === 'team') return t.commission_category;
  if (t.type === 'DIRECT_COMMISSION') return 'direct';
  if (t.type === 'MANAGER_COMMISSION') return 'team';
  if (t.type === 'COMMISSION_REVERSAL') return t.source_agent_id ? 'team' : 'direct';
  return null;
}

export function walletTransactionTypeLabel(
  t: Pick<WalletTransaction, 'type' | 'source_agent_id' | 'commission_category'>,
): string {
  const category = commissionCategoryForTransaction(t);
  switch (t.type) {
    case 'DIRECT_COMMISSION':
      return 'پورسانت فروش مستقیم نمایندگی';
    case 'MANAGER_COMMISSION':
      return 'پورسانت تیمی مدیر فروش';
    case 'COMMISSION_REVERSAL':
      return category === 'team'
        ? 'برگشت پورسانت تیمی مدیر فروش'
        : category === 'direct'
          ? 'برگشت پورسانت مستقیم نمایندگی'
          : 'برگشت پورسانت';
    case 'WITHDRAWAL_LOCK':
      return 'بلوکه‌شده برای تسویه';
    case 'WITHDRAWAL_COMPLETED':
      return 'تسویه پرداخت‌شده';
    case 'WITHDRAWAL_REFUND':
      return 'بازگشت وجه درخواست تسویه';
    case 'MANUAL_ADJUSTMENT':
      return 'تنظیم دستی';
    default:
      return t.type;
  }
}

function nowIso(): string {
  return new Date().toISOString();
}

function toman(amount: number): string {
  return String(Math.floor(amount));
}

function holdMs(): number {
  return Number(COMMISSION_HOLD_DAYS ?? 14) * 24 * 60 * 60 * 1000;
}

function getOrCreateWallet(userId: number): WalletRecord {
  const existing = db.wallets.find((w) => w.user_id === userId);
  if (existing) return existing;
  const iso = nowIso();
  const wallet: WalletRecord = {
    id: db.allocateWalletId(),
    user_id: userId,
    available_balance: 0,
    pending_balance: 0,
    locked_balance: 0,
    total_earned: 0,
    total_withdrawn: 0,
    created_at: iso,
    updated_at: iso,
  };
  db.wallets.push(wallet);
  return wallet;
}

/** بلوغ تنبل: پورسانت‌های در انتظار که زمان آزادسازی‌شان رسیده به موجودی قابل‌برداشت منتقل می‌شوند. */
function maturePendingCommissions(): void {
  const now = Date.now();
  let changed = false;
  for (const wallet of db.wallets) {
    const dueTx = db.walletTransactions.filter(
      (t) => t.wallet_id === wallet.id && t.available_at && new Date(t.available_at).getTime() <= now,
    );
    if (dueTx.length === 0) continue;
    const sum = dueTx.reduce((acc, t) => acc + Math.max(0, Number(t.amount)), 0);
    if (sum === 0) continue;
    wallet.available_balance += sum;
    wallet.pending_balance = Math.max(0, wallet.pending_balance - sum);
    wallet.updated_at = nowIso();
    for (const t of dueTx) t.available_at = null;
    changed = true;
  }
  if (changed) db.saveToFile();
}

/* ---------- مشاهده ---------- */

export function getWalletSummary(userId: number): WalletSummary {
  maturePendingCommissions();
  const wallet = getOrCreateWallet(userId);
  const settings = getCommissionSettings();
  let directCommissionTotal = 0;
  let teamCommissionTotal = 0;
  let directReversalTotal = 0;
  let teamReversalTotal = 0;
  for (const t of db.walletTransactions) {
    if (t.wallet_id !== wallet.id && t.user_id !== userId) continue;
    const category = commissionCategoryForTransaction(t);
    if (t.type === 'DIRECT_COMMISSION' && category === 'direct') directCommissionTotal += Number(t.amount) || 0;
    else if (t.type === 'MANAGER_COMMISSION' && category === 'team') teamCommissionTotal += Number(t.amount) || 0;
    else if (t.type === 'COMMISSION_REVERSAL') {
      if (category === 'team') teamReversalTotal += Math.abs(Number(t.amount) || 0);
      else if (category === 'direct') directReversalTotal += Math.abs(Number(t.amount) || 0);
    }
  }
  return {
    available_balance: wallet.available_balance,
    pending_balance: wallet.pending_balance,
    locked_balance: wallet.locked_balance,
    total_earned: wallet.total_earned,
    total_withdrawn: wallet.total_withdrawn,
    direct_commission_total: directCommissionTotal,
    team_commission_total: teamCommissionTotal,
    direct_reversal_total: directReversalTotal,
    team_reversal_total: teamReversalTotal,
    commission: settings,
  };
}

export function listWalletTransactions(userId: number, limit = 100) {
  maturePendingCommissions();
  return db.walletTransactions
    .filter((t) => t.user_id === userId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, limit)
    .map((t) => {
      const sale = t.sale_id ? db.affiliateSales.find((s) => s.id === t.sale_id) : undefined;
      const sourceAgent = t.source_agent_id ? db.users.find((u) => u.id === t.source_agent_id) : undefined;
      const sourceAgentName = sourceAgent ? [sourceAgent.first_name, sourceAgent.last_name].filter(Boolean).join(' ') || sourceAgent.mobile : null;
      return {
        id: t.id,
        type: t.type,
        type_label: walletTransactionTypeLabel(t),
        commission_category: commissionCategoryForTransaction(t),
        amount: t.amount,
        percentage_applied: t.percentage_applied,
        base_amount: t.base_amount,
        description: t.description,
        created_at: t.created_at,
        available_at: t.available_at,
        customer_name: sale?.customer_name ?? null,
        source_agent_name: sourceAgentName,
      };
    });
}

/* ---------- محاسبه خودکار پورسانت ---------- */

/**
 * هنگام تایید خرید (verified) فراخوانی می‌شود. ایدی‌پوتنت: اگر برای این فروش
 * و این نوع تراکنش قبلاً ثبت شده باشد، دوباره واریز نمی‌کند.
 */
export function settleCommissionsForSale(
  sale: { id: number; agent_id: number; customer_name?: string | null; invoice_amount: number; status: string },
): { ok: boolean; directTxId?: number; managerTxId?: number } {
  try {
    if (!sale || sale.status !== 'verified') return { ok: false };
    const amount = Number(sale.invoice_amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false };

    const settings = getCommissionSettings();
    const agent = db.users.find((u) => u.id === sale.agent_id);
    // سهم مدیریت فقط از فروش یک «زیرمجموعه فعال» (نماینده) صادر می‌شود؛ هرگز از فروش
    // خودِ مدیر یا نماینده‌ی غیرفعال. اگر نماینده مدیر فعال نداشته باشد، این سهم نزد
    // کارویتا می‌ماند و هیچ تراکنشی برای کسی ثبت نمی‌شود.
    const agentIsActiveSubAgent =
      !!agent &&
      !agent.deleted_at &&
      agent.affiliate_role === 'agent' &&
      agent.is_active !== false &&
      agent.status !== 'inactive';
    const manager =
      agent && agentIsActiveSubAgent && agent.parent_manager_id && Number(agent.parent_manager_id) !== Number(agent.id)
        ? db.users.find(
            (u) =>
              Number(u.id) === Number(agent.parent_manager_id) &&
              !u.deleted_at &&
              u.is_active !== false &&
              u.status !== 'inactive' &&
              (u.affiliate_role === 'manager' || u.role === 'admin'),
          )
        : undefined;
    const teamRate = manager ? settings.team_incentive_rate : 0;
    const agentBasisPoints = Math.round((settings.agent_commission_rate + teamRate) * 100);
    const managerBasisPoints = Math.round(settings.manager_commission_rate * 100);

    // — سهم نماینده مستقیم (فروش ثبت‌شده روی agent_id)
    const alreadyDirect = db.walletTransactions.some(
      (t) => t.sale_id === sale.id && t.user_id === sale.agent_id && t.type === 'DIRECT_COMMISSION',
    );
    let directTxId: number | undefined;
    if (!alreadyDirect) {
      const directAmount = Math.floor((amount * agentBasisPoints) / 10000);
      if (directAmount > 0) {
        const wallet = getOrCreateWallet(sale.agent_id);
        const iso = nowIso();
        wallet.pending_balance += directAmount;
        wallet.total_earned += directAmount;
        wallet.updated_at = iso;
        const tx: WalletTransaction = {
          id: db.allocateWalletTxId(),
          wallet_id: wallet.id,
          user_id: sale.agent_id,
          sale_id: sale.id,
          source_agent_id: null,
          type: 'DIRECT_COMMISSION',
          commission_category: 'direct',
          base_amount: amount,
          percentage_applied: agentBasisPoints / 100,
          amount: directAmount,
          description: `پورسانت فروش مستقیم مشتری ${sale.customer_name || ''}`.trim(),
          available_at: new Date(Date.now() + holdMs()).toISOString(),
          created_at: iso,
        };
        db.walletTransactions.push(tx);
        directTxId = tx.id;
        notifyCommissionEarned(sale.agent_id, tx.id, directAmount, 'فروش');
      }
    }

    // — سهم مدیر فروش بالاسری (parent_manager_id)
    let managerTxId: number | undefined;
    if (agent && agent.parent_manager_id && manager) {
      if (managerBasisPoints > 0) {
        const alreadyManager = db.walletTransactions.some(
          (t) => t.sale_id === sale.id && t.type === 'MANAGER_COMMISSION',
        );
        if (!alreadyManager) {
          const managerAmount = Math.floor((amount * managerBasisPoints) / 10000);
          if (managerAmount > 0) {
            const mWallet = getOrCreateWallet(agent.parent_manager_id);
            const iso = nowIso();
            mWallet.pending_balance += managerAmount;
            mWallet.total_earned += managerAmount;
            mWallet.updated_at = iso;
            const agentName = [agent.first_name, agent.last_name].filter(Boolean).join(' ') || agent.mobile;
            const tx: WalletTransaction = {
              id: db.allocateWalletTxId(),
              wallet_id: mWallet.id,
              user_id: agent.parent_manager_id,
              sale_id: sale.id,
              source_agent_id: sale.agent_id,
              type: 'MANAGER_COMMISSION',
              commission_category: 'team',
              base_amount: amount,
              percentage_applied: managerBasisPoints / 100,
              amount: managerAmount,
              description: `پورسانت مدیریت از فروش نماینده ${agentName}`,
              available_at: new Date(Date.now() + holdMs()).toISOString(),
              created_at: iso,
            };
            db.walletTransactions.push(tx);
            managerTxId = tx.id;
            notifyCommissionEarned(agent.parent_manager_id, tx.id, managerAmount, 'مدیریت شبکه');
          }
        }
      }
    }

    db.saveToFile();
    return { ok: true, directTxId, managerTxId };
  } catch {
    return { ok: false };
  }
}

function notifyCommissionEarned(userId: number, txId: number, amount: number, kind: string): void {
  try {
    emitUserNotification(userId, {
      type: 'commission_earned',
      title: kind === 'مدیریت شبکه' ? 'پورسانت مدیریت شبکه ثبت شد' : 'پورسانت فروش ثبت شد',
      body: `مبلغ ${toman(amount)} تومان به کیف پول شما اضافه شد و طبق قرارداد ۱۴ روز در وضعیت انتظار می‌ماند.`,
      link: '/dashboard?tab=wallet',
      priority: 'normal',
      meta: { tx_id: txId },
      dedupe_key: `commission_earned:${txId}`,
    });
  } catch {
    // ignore
  }
}

/**
 * برگشت پورسانت وقتی فروشِ تاییدشده مجدداً رد شد (verified -> rejected).
 * مطابق بند «د» قرارداد؛ از pending و در صورت کسری از available کسر می‌شود.
 */
export function reverseCommissionsForSale(sale: { id: number; agent_id: number; customer_name?: string | null; invoice_amount: number; status: string }): { ok: boolean } {
  try {
    if (!sale || sale.status !== 'rejected') return { ok: false };
    const amount = Number(sale.invoice_amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return { ok: false };

    const iso = nowIso();
    for (const type of ['DIRECT_COMMISSION', 'MANAGER_COMMISSION'] as const) {
      const tx = db.walletTransactions.find((t) => t.sale_id === sale.id && t.type === type);
      if (!tx) continue;
      const wallet = db.wallets.find((w) => w.id === tx.wallet_id);
      if (wallet) {
        const balance = tx.available_at ? 'pending_balance' : 'available_balance';
        wallet[balance] = Math.max(0, wallet[balance] - Math.abs(tx.amount));
        wallet.total_earned = Math.max(0, wallet.total_earned - Math.abs(tx.amount));
        wallet.updated_at = iso;
      }
      db.walletTransactions.push({
        id: db.allocateWalletTxId(),
        wallet_id: tx.wallet_id,
        user_id: tx.user_id,
        sale_id: sale.id,
        source_agent_id: tx.source_agent_id,
        type: 'COMMISSION_REVERSAL',
        commission_category: commissionCategoryForTransaction(tx),
        base_amount: amount,
        percentage_applied: tx.percentage_applied,
        amount: -Math.abs(tx.amount),
        description: type === 'MANAGER_COMMISSION'
          ? `برگشت پورسانت مدیریت از فروش ${sale.customer_name || ''}`.trim()
          : `برگشت پورسانت فروش مشتری ${sale.customer_name || ''}`.trim(),
        available_at: null,
        created_at: iso,
      });
      db.walletTransactions = db.walletTransactions.filter((t) => t.id !== tx.id);
    }

    db.saveToFile();
    return { ok: true };
  } catch {
    return { ok: false };
  }
}

/**
 * آزادسازی فوری موجودی در انتظار — فقط ادمین/مدیر پروژه (برای تست، بدون ۱۴ روز صبر).
 */
export function releasePendingCommissionsForWallet(userId: number, adminId: number): WalletSummary {
  const wallet = db.wallets.find((w) => w.user_id === userId);
  if (!wallet) return getWalletSummary(userId);
  const sum = wallet.pending_balance;
  if (sum > 0) {
    const iso = nowIso();
    wallet.available_balance += sum;
    wallet.pending_balance = 0;
    wallet.updated_at = iso;
    for (const t of db.walletTransactions.filter((x) => x.wallet_id === wallet.id && x.available_at)) {
      t.available_at = null;
      t.released_by = adminId;
      t.released_at = iso;
    }
    db.walletTransactions.push({
      id: db.allocateWalletTxId(),
      wallet_id: wallet.id,
      user_id: userId,
      sale_id: null,
      source_agent_id: null,
      type: 'MANUAL_ADJUSTMENT',
      base_amount: null,
      percentage_applied: null,
      amount: sum,
      description: 'آزادسازی فوری موجودی در انتظار (تست ادمین / مدیریت پروژه)',
      available_at: null,
      released_by: adminId,
      released_at: iso,
      created_at: iso,
    });
    db.saveToFile();
    try {
      emitUserNotification(userId, {
        type: 'commission_earned',
        title: 'موجودی در انتظار آزاد شد',
        body: `مبلغ ${toman(sum)} تومان از پورسانت‌های در انتظار به موجودی قابل برداشت شما منتقل شد.`,
        link: '/dashboard?tab=wallet',
        priority: 'normal',
        dedupe_key: `wallet_release:${userId}:${Date.now()}`,
      });
    } catch {
      // ignore
    }
  }
  return getWalletSummary(userId);
}

/** آزادسازی فوری بر اساس شناسه فروش (برای تست تکتک فروش توسط ادمین) */
export function releasePendingForSale(saleId: number, adminId: number): WalletSummary | { ok: false; error: string } {
  const tx = db.walletTransactions.find((t) => t.sale_id === saleId && t.type !== 'MANUAL_ADJUSTMENT' && t.available_at);
  if (!tx) return { ok: false, error: 'فروش یا پورسانت در انتظار مرتبطی یافت نشد.' };
  return releasePendingCommissionsForWallet(tx.user_id, adminId);
}

/* ---------- تسویه حساب ---------- */

export function listAdminPayouts(status?: 'pending' | 'paid' | 'rejected') {
  const rows = db.payoutRequests
    .filter((p) => (status ? p.status === status : true))
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  return rows.map((p) => {
    const u = db.users.find((x) => x.id === p.user_id);
    return {
      id: p.id,
      user_id: p.user_id,
      user_name: u ? [u.first_name, u.last_name].filter(Boolean).join(' ') || u.mobile : null,
      user_mobile: u?.mobile ?? null,
      wallet_id: p.wallet_id,
      amount: p.amount,
      iban: p.iban,
      card_number: p.card_number,
      account_holder_name: p.account_holder_name,
      status: p.status,
      tracking_code: p.tracking_code,
      admin_note: p.admin_note,
      reviewed_by: p.reviewed_by,
      reviewed_at: p.reviewed_at,
      created_at: p.created_at,
    };
  });
}

export function listMyPayouts(userId: number) {
  return db.payoutRequests
    .filter((p) => p.user_id === userId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
}

export function getLastPayoutDestination(userId: number) {
  const p = db.payoutRequests
    .filter((x) => x.user_id === userId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())[0];
  if (!p) return null;
  return { iban: p.iban, card_number: p.card_number, account_holder_name: p.account_holder_name };
}

export function createPayoutRequest(
  userId: number,
  input: { amount: number; iban: string; card_number?: string | null; account_holder_name: string },
): { ok: boolean; code?: string; error?: string; payout?: PayoutRequestRecord } {
  try {
    getWalletSummary(userId); // بلوغ pending قبل از برداشت
    const wallet = db.wallets.find((w) => w.user_id === userId);
    if (!wallet) return { ok: false, code: 'WALLET_NOT_FOUND', error: 'کیف پول یافت نشد.' };

    const settings = getCommissionSettings();
    const minAmount = Number(settings.min_withdrawal_amount ?? 100000);
    const amount = Math.floor(Number(input.amount) || 0);

    if (!Number.isInteger(amount) || amount <= 0 || amount < minAmount) {
      return { ok: false, code: 'BELOW_MIN_WITHDRAWAL', error: `حداقل مبلغ برداشت ${toman(minAmount)} تومان است.` };
    }
    if (amount > wallet.available_balance) {
      return { ok: false, code: 'INSUFFICIENT_BALANCE', error: 'مبلغ درخواست بیشتر از موجودی قابل برداشت است.' };
    }
    if (db.payoutRequests.some((p) => p.user_id === userId && p.status === 'pending')) {
      return { ok: false, code: 'PENDING_PAYOUT_EXISTS', error: 'شما قبلاً یک درخواست تسویه در انتظار دارید.' };
    }
    const iban = String(input.iban || '').replace(/[\s-]/g, '').replace(/[۰-۹]/g, (c) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(c)));
    if (!/^IR\d{24}$/.test(iban)) {
      return { ok: false, code: 'INVALID_IBAN', error: 'شماره شبا معتبر نیست (IR + ۲۴ رقم).' };
    }
    const holder = String(input.account_holder_name || '').trim();
    if (!holder) {
      return { ok: false, code: 'INVALID_HOLDER', error: 'نام صاحب حساب الزامی است.' };
    }

    const iso = nowIso();
    wallet.available_balance -= amount;
    wallet.locked_balance += amount;
    wallet.updated_at = iso;

    const payout: PayoutRequestRecord = {
      id: db.allocatePayoutId(),
      user_id: userId,
      wallet_id: wallet.id,
      amount,
      iban,
      card_number: input.card_number ? String(input.card_number).replace(/\s/g, '') : null,
      account_holder_name: holder,
      status: 'pending',
      tracking_code: null,
      admin_note: null,
      reviewed_by: null,
      reviewed_at: null,
      created_at: iso,
    };
    db.payoutRequests.push(payout);

    db.walletTransactions.push({
      id: db.allocateWalletTxId(),
      wallet_id: wallet.id,
      user_id: userId,
      sale_id: null,
      source_agent_id: null,
      type: 'WITHDRAWAL_LOCK',
      base_amount: null,
      percentage_applied: null,
      amount: -amount,
      description: `درخواست تسویه حساب ${toman(amount)} تومان`,
      available_at: null,
      created_at: iso,
    });
    db.saveToFile();

    try {
      emitUserNotification(userId, {
        type: 'payout_paid',
        title: 'درخواست تسویه ثبت شد',
        body: `درخواست برداشت ${toman(amount)} تومان ثبت شد و در انتظار تایید مدیریت است.`,
        link: '/dashboard?tab=wallet',
        priority: 'normal',
        meta: { payout_id: payout.id },
        dedupe_key: `payout_created:${payout.id}`,
      });
    } catch {
      // ignore
    }

    return { ok: true, payout };
  } catch {
    return { ok: false, code: 'SERVER_ERROR', error: 'خطای سیستمی در ثبت درخواست تسویه.' };
  }
}

export function reviewPayoutRequest(
  payoutId: number,
  adminId: number,
  decision: 'paid' | 'rejected',
  input: { tracking_code?: string | null; admin_note?: string | null },
): { ok: boolean; code?: string; error?: string; payout?: PayoutRequestRecord } {
  try {
    const payout = db.payoutRequests.find((p) => p.id === payoutId);
    if (!payout) return { ok: false, code: 'PAYOUT_NOT_FOUND', error: 'درخواست تسویه یافت نشد.' };
    if (payout.status !== 'pending') {
      return { ok: false, code: 'PAYOUT_ALREADY_REVIEWED', error: 'این درخواست قبلاً بررسی شده است.' };
    }
    const wallet = db.wallets.find((w) => w.id === payout.wallet_id);
    if (!wallet) return { ok: false, code: 'WALLET_NOT_FOUND', error: 'کیف پول مرتبط یافت نشد.' };
    const iso = nowIso();

    if (decision === 'paid') {
      const tracking = String(input.tracking_code || '').trim();
      if (!tracking) return { ok: false, code: 'TRACKING_REQUIRED', error: 'کد رهگیری بانکی برای تایید پرداخت الزامی است.' };

      payout.status = 'paid';
      payout.tracking_code = tracking;
      payout.admin_note = input.admin_note ?? null;
      payout.reviewed_by = adminId;
      payout.reviewed_at = iso;

      wallet.locked_balance -= payout.amount;
      wallet.total_withdrawn += payout.amount;
      wallet.updated_at = iso;

      db.walletTransactions.push({
        id: db.allocateWalletTxId(),
        wallet_id: wallet.id,
        user_id: payout.user_id,
        sale_id: null,
        source_agent_id: null,
        type: 'WITHDRAWAL_COMPLETED',
        base_amount: null,
        percentage_applied: null,
        amount: -payout.amount,
        description: `تسویه حساب با کد رهگیری ${tracking}`,
        available_at: null,
        created_at: iso,
      });
      db.saveToFile();
      try {
        emitUserNotification(payout.user_id, {
          type: 'payout_paid',
          title: 'تسویه حساب انجام شد',
          body: `مبلغ ${toman(payout.amount)} تومان با کد رهگیری ${tracking} واریز شد.`,
          link: '/dashboard?tab=wallet',
          priority: 'high',
          meta: { payout_id: payout.id, tracking_code: tracking },
          dedupe_key: `payout_paid:${payout.id}`,
        });
      } catch {
        // ignore
      }
      return { ok: true, payout };
    }

    const adminNote = String(input.admin_note || '').trim();
    if (!adminNote) return { ok: false, code: 'REJECTION_NOTE_REQUIRED', error: 'دلیل رد درخواست الزامی است.' };

    payout.status = 'rejected';
    payout.tracking_code = null;
    payout.admin_note = adminNote;
    payout.reviewed_by = adminId;
    payout.reviewed_at = iso;

    wallet.locked_balance -= payout.amount;
    wallet.available_balance += payout.amount;
    wallet.updated_at = iso;

    db.walletTransactions.push({
      id: db.allocateWalletTxId(),
      wallet_id: wallet.id,
      user_id: payout.user_id,
      sale_id: null,
      source_agent_id: null,
      type: 'WITHDRAWAL_REFUND',
      base_amount: null,
      percentage_applied: null,
      amount: payout.amount,
      description: `برگشت مبلغ برداشت ${toman(payout.amount)} تومان. دلیل: ${adminNote}`,
      available_at: null,
      created_at: iso,
    });
    db.saveToFile();
    try {
      emitUserNotification(payout.user_id, {
        type: 'system',
        title: 'درخواست تسویه رد شد',
        body: `درخواست برداشت ${toman(payout.amount)} تومان رد شد. دلیل: ${adminNote}`,
        link: '/dashboard?tab=wallet',
        priority: 'normal',
        meta: { payout_id: payout.id, reason: adminNote },
        dedupe_key: `payout_rejected:${payout.id}`,
      });
    } catch {
      // ignore
    }
    return { ok: true, payout };
  } catch {
    return { ok: false, code: 'SERVER_ERROR', error: 'خطای سیستمی در بررسی درخواست تسویه.' };
  }
}


export interface AdminFinanceReportSummary {
  users_count: number;
  direct_commission_total: number;
  team_commission_total: number;
  direct_reversal_total: number;
  team_reversal_total: number;
  total_earned: number;
  total_withdrawn: number;
  available_balance: number;
  pending_balance: number;
  locked_balance: number;
  pending_payouts_amount: number;
  pending_payouts_count: number;
  paid_payouts_amount: number;
  paid_payouts_count: number;
}

export interface AdminFinanceReportRow {
  user_id: number;
  full_name: string;
  mobile: string | null;
  role: string;
  effective_role: string;
  sales_manager_code: string | null;
  direct_commission_total: number;
  team_commission_total: number;
  direct_reversal_total: number;
  team_reversal_total: number;
  total_earned: number;
  total_withdrawn: number;
  available_balance: number;
  pending_balance: number;
  locked_balance: number;
  pending_payouts_amount: number;
  pending_payouts_count: number;
  paid_payouts_amount: number;
  paid_payouts_count: number;
}

/** گزارش مالی/تسویه ادمین: تفکیک پورسانت مستقیم نمایندگی از پورسانت تیمی مدیر فروش */
export function getAdminFinanceReport(): {
  generated_at: string;
  summary: AdminFinanceReportSummary;
  rows: AdminFinanceReportRow[];
} {
  maturePendingCommissions();
  const walletByUser = new Map(db.wallets.map((w) => [Number(w.user_id), w]));
  const txByUser = new Map<number, WalletTransaction[]>();
  for (const t of db.walletTransactions) {
    const uid = Number(t.user_id);
    const list = txByUser.get(uid) || [];
    list.push(t);
    txByUser.set(uid, list);
  }
  const payoutsByUser = new Map<number, PayoutRequestRecord[]>();
  for (const p of db.payoutRequests) {
    const uid = Number(p.user_id);
    const list = payoutsByUser.get(uid) || [];
    list.push(p);
    payoutsByUser.set(uid, list);
  }

  const targetUsers = db.users.filter((u) => {
    if (u.deleted_at) return false;
    if (u.affiliate_role === 'agent' || u.affiliate_role === 'manager') return true;
    if (walletByUser.has(u.id) || txByUser.has(u.id) || payoutsByUser.has(u.id)) return true;
    return false;
  });

  const rows: AdminFinanceReportRow[] = targetUsers.map((u) => {
    const wallet = walletByUser.get(u.id);
    const txs = txByUser.get(u.id) || [];
    const payouts = payoutsByUser.get(u.id) || [];
    let directCommissionTotal = 0;
    let teamCommissionTotal = 0;
    let directReversalTotal = 0;
    let teamReversalTotal = 0;
    for (const t of txs) {
      const category = commissionCategoryForTransaction(t);
      if (t.type === 'DIRECT_COMMISSION' && category === 'direct') directCommissionTotal += Number(t.amount) || 0;
      else if (t.type === 'MANAGER_COMMISSION' && category === 'team') teamCommissionTotal += Number(t.amount) || 0;
      else if (t.type === 'COMMISSION_REVERSAL') {
        if (category === 'team') teamReversalTotal += Math.abs(Number(t.amount) || 0);
        else if (category === 'direct') directReversalTotal += Math.abs(Number(t.amount) || 0);
      }
    }
    const pendingPayouts = payouts.filter((p) => p.status === 'pending');
    const paidPayouts = payouts.filter((p) => p.status === 'paid');
    return {
      user_id: u.id,
      full_name: [u.first_name, u.last_name].filter(Boolean).join(' ') || u.name || u.mobile,
      mobile: u.mobile || null,
      role: u.role || 'user',
      effective_role: u.role === 'admin' ? 'admin' : (u.affiliate_role || 'user'),
      sales_manager_code:
        u.affiliate_role === 'manager'
          ? (u.agent_referral_code || u.sales_manager_code || null)
          : (u.sales_manager_code || null),
      direct_commission_total: directCommissionTotal,
      team_commission_total: teamCommissionTotal,
      direct_reversal_total: directReversalTotal,
      team_reversal_total: teamReversalTotal,
      total_earned: Number(wallet?.total_earned || 0),
      total_withdrawn: Number(wallet?.total_withdrawn || 0),
      available_balance: Number(wallet?.available_balance || 0),
      pending_balance: Number(wallet?.pending_balance || 0),
      locked_balance: Number(wallet?.locked_balance || 0),
      pending_payouts_amount: pendingPayouts.reduce((sum, p) => sum + Number(p.amount || 0), 0),
      pending_payouts_count: pendingPayouts.length,
      paid_payouts_amount: paidPayouts.reduce((sum, p) => sum + Number(p.amount || 0), 0),
      paid_payouts_count: paidPayouts.length,
    };
  }).sort((a, b) =>
    (b.direct_commission_total + b.team_commission_total) - (a.direct_commission_total + a.team_commission_total)
  );

  const summary = rows.reduce<AdminFinanceReportSummary>((acc, row) => ({
    users_count: acc.users_count + 1,
    direct_commission_total: acc.direct_commission_total + row.direct_commission_total,
    team_commission_total: acc.team_commission_total + row.team_commission_total,
    direct_reversal_total: acc.direct_reversal_total + row.direct_reversal_total,
    team_reversal_total: acc.team_reversal_total + row.team_reversal_total,
    total_earned: acc.total_earned + row.total_earned,
    total_withdrawn: acc.total_withdrawn + row.total_withdrawn,
    available_balance: acc.available_balance + row.available_balance,
    pending_balance: acc.pending_balance + row.pending_balance,
    locked_balance: acc.locked_balance + row.locked_balance,
    pending_payouts_amount: acc.pending_payouts_amount + row.pending_payouts_amount,
    pending_payouts_count: acc.pending_payouts_count + row.pending_payouts_count,
    paid_payouts_amount: acc.paid_payouts_amount + row.paid_payouts_amount,
    paid_payouts_count: acc.paid_payouts_count + row.paid_payouts_count,
  }), {
    users_count: 0,
    direct_commission_total: 0,
    team_commission_total: 0,
    direct_reversal_total: 0,
    team_reversal_total: 0,
    total_earned: 0,
    total_withdrawn: 0,
    available_balance: 0,
    pending_balance: 0,
    locked_balance: 0,
    pending_payouts_amount: 0,
    pending_payouts_count: 0,
    paid_payouts_amount: 0,
    paid_payouts_count: 0,
  });

  return { generated_at: nowIso(), summary, rows };
}
