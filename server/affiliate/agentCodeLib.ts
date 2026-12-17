import crypto from 'crypto';

export const AGENT_REFERRAL_CODE_MIN_LENGTH = 4;
export const AGENT_REFERRAL_CODE_MAX_LENGTH = 8;
const ATTEMPTS_PER_LENGTH = 100;

/**
 * تولید کد معرف نمایندگی تصادفی و امن (فقط رقم، بدون صفر ابتدایی).
 * ابتدا طول ۴ رقم امتحان می‌شود؛ اگر فضای کدهای ۴ رقمی پر/بسیار شلوغ باشد
 * به‌صورت خودکار طول بیشتر (۵ تا ۸ رقم) انتخاب می‌شود تا کد همیشه یکتا بماند.
 */
export function generateRandomAgentReferralCode(
  isTaken: (code: string) => boolean,
  randomInt: (min: number, max: number) => number = crypto.randomInt
): string | null {
  for (let len = AGENT_REFERRAL_CODE_MIN_LENGTH; len <= AGENT_REFERRAL_CODE_MAX_LENGTH; len++) {
    const min = 10 ** (len - 1);
    const max = 10 ** len;
    for (let attempt = 0; attempt < ATTEMPTS_PER_LENGTH; attempt++) {
      const code = String(randomInt(min, max));
      if (!isTaken(code)) return code;
    }
  }
  return null;
}
