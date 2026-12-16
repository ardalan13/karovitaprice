import { db, User } from '../db';
import { sanitizeUserForAffiliate } from './authService';

const CODE_LENGTH = 6;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function getUsedReferralCodes(): Set<string> {
  const used = new Set<string>();
  for (const u of db.users) {
    if (u.referral_code) used.add(u.referral_code.toUpperCase());
  }
  return used;
}

export function generateUniqueAgentReferralCode(): string {
  const used = getUsedReferralCodes();
  for (let attempt = 0; attempt < 500; attempt++) {
    let code = 'KV';
    for (let i = 0; i < CODE_LENGTH - 2; i++) {
      code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    }
    if (!used.has(code)) return code;
  }
  return 'KV' + Date.now().toString(36).toUpperCase().slice(-6);
}

/**
 * در زمان تایید نمایندگی (agent) کد معرف یکتا تولید و ثبت می‌شود
 */
export function ensureAgentReferralCode(user: User): string {
  if (user.referral_code && user.referral_code.trim()) {
    return user.referral_code.trim().toUpperCase();
  }
  const code = generateUniqueAgentReferralCode();
  user.referral_code = code;
  user.updated_at = new Date().toISOString();
  db.saveToFile();
  return code;
}

/**
 * اتصال یک نماینده سطح ۱ به مدیر فروش سطح ۲ (سلسله‌مراتب)
 */
export function assignParentManager(
  agentId: number,
  managerId: number | null
): { ok: true; agent: ReturnType<typeof sanitizeUserForAffiliate> } | { ok: false; status: number; code: string; error: string } {
  const agent = db.getUserById(agentId);
  if (!agent) {
    return { ok: false, status: 404, code: 'AGENT_NOT_FOUND', error: 'نماینده مورد نظر یافت نشد.' };
  }
  if (managerId === null) {
    agent.parent_manager_id = null;
    agent.updated_at = new Date().toISOString();
    db.saveToFile();
    return { ok: true, agent: sanitizeUserForAffiliate(agent) };
  }
  if (agentId === managerId) {
    return { ok: false, status: 400, code: 'SELF_PARENT_FORBIDDEN', error: 'کاربر نمی‌تواند مدیر خودش باشد.' };
  }
  const manager = db.getUserById(managerId);
  if (!manager || (manager.affiliate_role !== 'manager' && manager.role !== 'admin')) {
    return { ok: false, status: 400, code: 'INVALID_MANAGER', error: 'کاربر انتخاب‌شده دارای سطح مدیر فروش نیست.' };
  }
  agent.parent_manager_id = managerId;
  agent.updated_at = new Date().toISOString();
  db.saveToFile();
  return { ok: true, agent: sanitizeUserForAffiliate(agent) };
}

/**
 * دریافت لیست نمایندگان زیرمجموعه یک مدیر فروش
 */
export function getManagerTeam(managerId: number) {
  const agents = db.users.filter(
    u => !u.deleted_at && u.parent_manager_id === managerId && (u.affiliate_role === 'agent' || u.affiliate_role === 'manager')
  );
  return agents.map(agent => {
    const sales = db.affiliateSales.filter(s => s.agent_id === agent.id);
    const verifiedSales = sales.filter(s => s.status === 'verified');
    const verifiedPhones = new Set(verifiedSales.map(s => s.customer_mobile));
    const totalAmount = verifiedSales.reduce((sum, s) => sum + (Number(s.invoice_amount) || 0), 0);
    const managerCommission = db.walletTransactions
      .filter(t => t.type === 'MANAGER_COMMISSION' && t.user_id === managerId && t.source_agent_id === agent.id)
      .reduce((sum, t) => sum + (Number(t.amount) || 0), 0);
    return {
      ...sanitizeUserForAffiliate(agent),
      total_referrals: sales.length,
      verified_customers_count: verifiedPhones.size,
      verified_sales_amount: totalAmount,
      manager_commission_earned: managerCommission,
    };
  });
}
