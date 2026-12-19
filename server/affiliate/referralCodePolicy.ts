export interface CollaborationCodePolicyUser {
  affiliate_role?: string | null;
  referral_code_disabled?: boolean;
  referral_code_disabled_at?: string | null;
}

/**
 * کد معرف همکاری در فروش کاربر پس از تبدیل‌شدن به نماینده یا مدیر فروش
 * غیرفعال است (کد حذف نمی‌شود تا سوابق قبلی سالم بمانند).
 */
export function isCollaborationReferralCodeDisabled(user?: CollaborationCodePolicyUser | null): boolean {
  if (!user) return false;
  if (user.referral_code_disabled || user.referral_code_disabled_at) return true;
  return user.affiliate_role === 'agent' || user.affiliate_role === 'manager';
}
