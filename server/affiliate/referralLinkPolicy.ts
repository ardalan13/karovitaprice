export type ReferralLinkRole = 'user' | 'pending_agent' | 'agent' | 'manager' | 'admin';

export interface ReferralLinkReferrer {
  id: number;
  effective_role: ReferralLinkRole;
}

export interface ReferralLinkTarget {
  id: number;
  effective_role: ReferralLinkRole;
  referredBy?: number | null;
  agent_referred_by?: number | null;
  parent_manager_id?: number | null;
}

export type ReferralRelation = 'team_member' | 'direct_customer' | 'collaboration';

export type ReferralLinkPlan =
  | {
      ok: true;
      relation: ReferralRelation;
      updates: {
        agent_referred_by?: number | null;
        referredBy?: number;
        parent_manager_id?: number;
      };
      message: string;
    }
  | {
      ok: false;
      code: string;
      message: string;
    };

/**
 * تصمیم خالص نقش‌محور برای ثبت کد معرف:
 * - کد مدیر فروش + کاربر عادی/در انتظار → مشتری مستقیم مدیر (agent_referred_by)
 * - کد مدیر فروش + نماینده → عضو تیم مدیر (parent_manager_id) بدون بازنویسی تعارض
 * - کد نماینده + کاربر عادی/در انتظار → مشتری مستقیم نماینده (agent_referred_by)
 * - کد همکاری + کاربر → referredBy (رفتار قبلی)
 */
export function planReferralLink(
  referrer: ReferralLinkReferrer,
  target: ReferralLinkTarget
): ReferralLinkPlan {
  if (referrer.id === target.id) {
    return { ok: false, code: 'SELF_REFERRAL', message: 'امکان استفاده از کد معرف خودتان وجود ندارد.' };
  }

  const isManager = referrer.effective_role === 'manager' || referrer.effective_role === 'admin';
  const isAgent = referrer.effective_role === 'agent';
  const targetIsAgent = target.effective_role === 'agent';

  if (isManager) {
    if (targetIsAgent) {
      const currentManagerId = Number(target.parent_manager_id || 0);
      if (currentManagerId && currentManagerId === Number(referrer.id)) {
        return { ok: false, code: 'ALREADY_TEAM_MEMBER', message: 'شما قبلاً عضو تیم این مدیر فروش هستید.' };
      }
      if (currentManagerId && currentManagerId !== Number(referrer.id)) {
        return {
          ok: false,
          code: 'ALREADY_OTHER_MANAGER_TEAM',
          message: 'شما هم‌اکنون زیرمجموعه مدیر فروش دیگری هستید؛ تغییر مدیر تنها از طریق مدیریت امکان‌پذیر است.',
        };
      }
      const updates: { parent_manager_id: number; agent_referred_by?: number | null } = {
        parent_manager_id: referrer.id,
      };
      if (Number(target.agent_referred_by || 0) === Number(referrer.id)) {
        updates.agent_referred_by = null;
      }
      return {
        ok: true,
        relation: 'team_member',
        updates,
        message: 'کد مدیر فروش ثبت شد و شما به تیم این مدیر فروش متصل شدید.',
      };
    }
    if (target.effective_role === 'manager' || target.effective_role === 'admin') {
      return {
        ok: false,
        code: 'MANAGER_CODE_NOT_FOR_MANAGER',
        message: 'کد مدیر فروش برای حساب‌های مدیر فروش قابل استفاده نیست.',
      };
    }
    if (target.referredBy || target.agent_referred_by) {
      return { ok: false, code: 'ALREADY_REFERRED', message: 'برای این کاربر قبلاً کد معرف ثبت شده است.' };
    }
    return {
      ok: true,
      relation: 'direct_customer',
      updates: { agent_referred_by: referrer.id },
      message: 'کد معرف مدیر فروش ثبت شد؛ شما مشتری مستقیم این مدیر فروش هستید.',
    };
  }

  if (isAgent) {
    if (targetIsAgent || target.effective_role === 'manager' || target.effective_role === 'admin') {
      return {
        ok: false,
        code: 'AGENT_CODE_FOR_CUSTOMER_ONLY',
        message: 'کد معرف نمایندگی فقط برای مشتریان عادی قابل استفاده است.',
      };
    }
    if (target.referredBy || target.agent_referred_by) {
      return { ok: false, code: 'ALREADY_REFERRED', message: 'برای این کاربر قبلاً کد معرف ثبت شده است.' };
    }
    return {
      ok: true,
      relation: 'direct_customer',
      updates: { agent_referred_by: referrer.id },
      message: 'کد معرف نمایندگی با موفقیت ثبت شد.',
    };
  }

  if (target.referredBy || target.agent_referred_by) {
    return { ok: false, code: 'ALREADY_REFERRED', message: 'برای این کاربر قبلاً کد معرف ثبت شده است.' };
  }
  return {
    ok: true,
    relation: 'collaboration',
    updates: { referredBy: referrer.id },
    message: 'کد معرف همکاری در فروش با موفقیت ثبت شد.',
  };
}
