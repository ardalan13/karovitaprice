import bcrypt from 'bcryptjs';
import { db, User, AffiliateRole } from '../db';
import { isCollaborationReferralCodeDisabled } from './referralCodePolicy';

export type EffectiveAffiliateRole = 'user' | 'pending_agent' | 'agent' | 'manager' | 'admin';

export function normalizeIranMobile(input?: string | null): string {
  const digits = String(input || '').replace(/\D/g, '');
  if (digits.startsWith('98') && digits.length === 12) return '0' + digits.slice(2);
  if (digits.startsWith('9') && digits.length === 10) return '0' + digits;
  return digits;
}

export function normalizeDigits(input?: string | null): string {
  return String(input || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
}

export function normalizeNationalCode(input?: string | null): string {
  return normalizeDigits(input);
}

export function isValidIranianNationalCode(code: string): boolean {
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;
  const sum = code
    .slice(0, 9)
    .split('')
    .reduce((acc, digit, idx) => acc + Number(digit) * (10 - idx), 0);
  const remainder = sum % 11;
  const checkDigit = Number(code[9]);
  return remainder < 2 ? checkDigit === remainder : checkDigit === 11 - remainder;
}

export function getEffectiveAffiliateRole(user?: User | null): EffectiveAffiliateRole {
  if (!user) return 'user';
  if (user.role === 'admin') return 'admin';
  return (user.affiliate_role || 'user') as EffectiveAffiliateRole;
}

export function isAffiliateAdmin(user?: User | null): boolean {
  return Boolean(user && user.role === 'admin');
}

export function isAgentOrManager(user?: User | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.affiliate_role === 'agent' || user.affiliate_role === 'manager';
}

export function isManager(user?: User | null): boolean {
  if (!user) return false;
  if (user.role === 'admin') return true;
  return user.affiliate_role === 'manager';
}

/** غیرفعال‌سازی کد همکاری در فروش پس از نماینده/مدیر شدن (کد حفظ می‌شود) */
export function disableCollaborationReferralCode(user: User, at = new Date().toISOString()): boolean {
  let changed = false;
  if (!user.referral_code_disabled) {
    user.referral_code_disabled = true;
    changed = true;
  }
  if (!user.referral_code_disabled_at) {
    user.referral_code_disabled_at = at;
    changed = true;
  }
  if (changed) user.updated_at = at;
  return changed;
}

export { isCollaborationReferralCodeDisabled } from './referralCodePolicy';

export interface RegisterAffiliateUserInput {
  full_name: string;
  phone: string;
  email?: string | null;
  password: string;
}

export async function registerAffiliateUser(
  input: RegisterAffiliateUserInput
): Promise<{ ok: true; user: User } | { ok: false; status: number; code: string; error: string }> {
  const fullName = String(input.full_name || '').trim();
  const phone = normalizeIranMobile(input.phone);
  const email = input.email ? String(input.email).trim().toLowerCase() : null;
  const password = String(input.password || '');

  if (fullName.length < 2) {
    return { ok: false, status: 400, code: 'INVALID_FULL_NAME', error: 'نام و نام خانوادگی معتبر وارد کنید.' };
  }
  if (!/^09\d{9}$/.test(phone)) {
    return { ok: false, status: 400, code: 'INVALID_PHONE', error: 'شماره موبایل معتبر (09XXXXXXXXX) وارد کنید.' };
  }
  if (password.length < 6) {
    return { ok: false, status: 400, code: 'WEAK_PASSWORD', error: 'رمز عبور باید حداقل ۶ کاراکتر باشد.' };
  }

  const existing = db.getUserByMobile(phone);
  if (existing) {
    return { ok: false, status: 409, code: 'PHONE_ALREADY_EXISTS', error: 'این شماره موبایل قبلاً ثبت‌نام شده است.' };
  }

  const parts = fullName.split(/\s+/);
  const firstName = parts[0] || fullName;
  const lastName = parts.slice(1).join(' ') || null;
  const passwordHash = await bcrypt.hash(password, 10);

  const user = db.createUser(phone, 'user');
  user.name = fullName;
  user.first_name = firstName;
  user.last_name = lastName;
  user.email = email;
  user.status = 'active';
  user.is_active = true;
  user.mobile_verified_at = new Date().toISOString();
  user.affiliate_role = 'user';
  user.parent_manager_id = null;
  user.password_hash = passwordHash;
  user.updated_at = new Date().toISOString();
  db.saveToFile();

  return { ok: true, user };
}

export async function loginAffiliateUser(
  phoneInput: string,
  password: string
): Promise<{ ok: true; user: User } | { ok: false; status: number; code: string; error: string }> {
  const phone = normalizeIranMobile(phoneInput);
  if (!/^09\d{9}$/.test(phone) || !password) {
    return { ok: false, status: 400, code: 'INVALID_CREDENTIALS', error: 'شماره موبایل یا رمز عبور نامعتبر است.' };
  }

  const user = db.getUserByMobile(phone);
  if (!user || user.deleted_at || user.status === 'inactive' || user.is_active === false) {
    return { ok: false, status: 401, code: 'AUTH_FAILED', error: 'شماره موبایل یا رمز عبور نادرست است.' };
  }

  if (!user.password_hash) {
    return {
      ok: false,
      status: 401,
      code: 'PASSWORD_NOT_SET',
      error: 'برای این حساب رمز عبور ثبت نشده است؛ از ورود با کد یکبارمصرف (OTP) استفاده کنید.',
    };
  }

  const valid = await bcrypt.compare(password, user.password_hash);
  if (!valid) {
    return { ok: false, status: 401, code: 'AUTH_FAILED', error: 'شماره موبایل یا رمز عبور نادرست است.' };
  }

  return { ok: true, user };
}

export function sanitizeUserForAffiliate(user: User) {
  return {
    id: user.id,
    full_name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || user.mobile,
    first_name: user.first_name,
    last_name: user.last_name,
    phone: user.mobile,
    email: user.email,
    national_code: user.national_code || null,
    has_national_id_card: Boolean(user.national_id_card_path),
    role: user.role,
    affiliate_role: (user.affiliate_role || 'user') as AffiliateRole,
    effective_role: getEffectiveAffiliateRole(user),
    referral_code: user.referral_code || null,
    referral_code_active: !isCollaborationReferralCodeDisabled(user),
    referral_code_disabled_at: user.referral_code_disabled_at || null,
    agent_referral_code: user.agent_referral_code || null,
    sales_manager_code:
      user.affiliate_role === 'manager'
        ? (user.agent_referral_code || user.sales_manager_code || null)
        : (user.sales_manager_code || null),
    parent_manager_id: user.parent_manager_id || null,
    affiliate_city: user.affiliate_city || null,
    affiliate_activity: user.affiliate_activity || null,
    affiliate_approved_at: user.affiliate_approved_at || null,
    created_at: user.created_at,
  };
}
