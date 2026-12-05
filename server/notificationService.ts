import {
  db,
  NotificationItem,
  NotificationInput,
  Order,
  Subscription,
  Partner,
  Commission,
} from './db';

/**
 * لایه‌ی پیام‌سازی مرکز اعلان‌های درون‌برنامه‌ای.
 * تمام پیام‌های سیستمی از این توابع ساخته می‌شوند تا متن، اولویت و لینک مقصد یکدست بماند.
 */

const faNum = (n: number | string | null | undefined): string => {
  const value = Number(n || 0);
  if (!Number.isFinite(value)) return String(n || '');
  try {
    return value.toLocaleString('fa-IR');
  } catch {
    return String(value);
  }
};

const faDate = (iso?: string | null): string => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' });
  } catch {
    return String(iso).slice(0, 10);
  }
};

// ---------------------------------------------------------------
// توابع پایه
// ---------------------------------------------------------------
export function emitUserNotification(
  userId: number,
  data: Omit<NotificationInput, 'user_id'>
): NotificationItem | null {
  if (!Number.isFinite(Number(userId))) return null;
  return db.createNotification({ ...data, user_id: Number(userId) });
}

/** انتشار یک پیام سراسری (مثل آپدیت محصول) برای همه کاربران فعال */
export function publishReleaseUpdate(options: {
  title: string;
  body?: string;
  link?: string;
  version?: string;
  dedupeKey?: string;
}): number {
  const activeUsers = (db.users || []).filter(u => u.status !== 'inactive' && !u.deleted_at);
  if (activeUsers.length === 0) return 0;
  return db.broadcastNotification(
    activeUsers.map(u => u.id),
    {
      type: 'release_update',
      title: options.title,
      body: options.body || null,
      link: options.link || '/dashboard',
      priority: 'normal',
      meta: options.version ? { version: options.version } : null,
      dedupe_key: options.dedupeKey || `release_update:${options.version || Date.now()}`,
    }
  );
}

// ---------------------------------------------------------------
// پیام‌های پرداخت
// ---------------------------------------------------------------
export function notifyPaymentPending(order: Order): NotificationItem | null {
  const amount = order.final_amount || order.amount;
  return emitUserNotification(order.user_id, {
    type: 'payment_pending',
    title: 'پیش‌فاکتور در انتظار پرداخت',
    body: `پیش‌فاکتور ${order.order_number} به مبلغ ${faNum(amount)} تومان در انتظار پرداخت است.`,
    link: '/payments',
    priority: 'high',
    meta: { order_id: order.id, order_number: order.order_number, amount },
    dedupe_key: `payment_pending:${order.id}`,
  });
}

export function notifyPaymentResult(order: Order, ok: boolean, reason?: string): NotificationItem | null {
  const amount = order.final_amount || order.amount;
  if (ok) {
    return emitUserNotification(order.user_id, {
      type: 'payment_success',
      title: 'پرداخت با موفقیت انجام شد',
      body: `پرداخت ${faNum(amount)} تومان برای سفارش ${order.order_number} تایید شد.`,
      link: '/subscriptions',
      priority: 'normal',
      meta: { order_id: order.id, order_number: order.order_number, amount },
      dedupe_key: `payment_success:${order.id}`,
    });
  }
  return emitUserNotification(order.user_id, {
    type: 'payment_failed',
    title: 'پرداخت ناموفق بود',
    body: reason
      ? `پرداخت سفارش ${order.order_number} انجام نشد. علت: ${reason}`
      : `پرداخت سفارش ${order.order_number} انجام نشد. می‌توانید دوباره تلاش کنید.`,
    link: '/payments',
    priority: 'high',
    meta: { order_id: order.id, order_number: order.order_number, amount },
    dedupe_key: `payment_failed:${order.id}`,
  });
}

// ---------------------------------------------------------------
// پیام‌های نمایندگی
// ---------------------------------------------------------------
export function notifyPartnerDecision(partner: Partner, approved: boolean, reason?: string): NotificationItem | null {
  const userId = partner.user_id;
  if (approved) {
    return emitUserNotification(userId, {
      type: 'partner_approved',
      title: 'درخواست نمایندگی شما تایید شد',
      body: `نمایندگی شما با کد معرف ${partner.referral_code} فعال شد. از پنل نمایندگی می‌توانید لینک خود را ببینید و درآمدتان را پیگیری کنید.`,
      link: '/partner',
      priority: 'high',
      meta: { partner_id: partner.id, referral_code: partner.referral_code },
      dedupe_key: `partner_approved:${partner.id}`,
    });
  }
  return emitUserNotification(userId, {
    type: 'partner_rejected',
    title: 'درخواست نمایندگی شما تایید نشد',
    body: reason
      ? `بررسی درخواست نمایندگی انجام شد. علت: ${reason}`
      : 'بررسی درخواست نمایندگی شما انجام شد و در حال حاضر تایید نشد.',
    link: '/partner',
    priority: 'high',
    meta: { partner_id: partner.id, reason: reason || null },
    dedupe_key: `partner_rejected:${partner.id}`,
  });
}

export function notifyCommissionEarned(commission: Commission): NotificationItem | null {
  return emitUserNotification(commission.partner_user_id, {
    type: 'commission_earned',
    title: 'درآمد جدید از طریق نمایندگی',
    body: `مبلغ ${faNum(commission.commission_amount)} تومان پورسانت از یک سفارش به ارزش ${faNum(commission.order_amount)} تومان ثبت شد.`,
    link: '/partner',
    priority: 'normal',
    meta: {
      commission_id: commission.id,
      order_id: commission.order_id,
      amount: commission.commission_amount,
    },
    dedupe_key: `commission_earned:${commission.id}`,
  });
}

export function notifyPayoutPaid(partnerUserId: number, payoutId: number, amount: number): NotificationItem | null {
  return emitUserNotification(partnerUserId, {
    type: 'payout_paid',
    title: 'تسویه پورسانت انجام شد',
    body: `مبلغ ${faNum(amount)} تومان به حساب شما واریز شد.`,
    link: '/partner',
    priority: 'normal',
    meta: { payout_id: payoutId, amount },
    dedupe_key: `payout_paid:${payoutId}`,
  });
}

// ---------------------------------------------------------------
// پیام‌های اشتراک، دوره آزمایشی و سهمیه مصرف
// ---------------------------------------------------------------
export function notifyTrialStarted(sub: Subscription): NotificationItem | null {
  const days = Math.max(
    1,
    Math.round((new Date(sub.expires_at).getTime() - Date.now()) / (24 * 60 * 60 * 1000))
  );
  return emitUserNotification(sub.user_id, {
    type: 'trial_started',
    title: 'دوره آزمایشی ۵ روزه فعال شد',
    body: `دوره رایگان شما تا ${faDate(sub.expires_at)} فعال است و ${faNum(days)} روز اعتبار دارد.`,
    link: '/subscriptions',
    priority: 'normal',
    meta: { subscription_id: sub.id, expires_at: sub.expires_at },
    dedupe_key: `trial_started:${sub.id}`,
  });
}

export function notifyUsageThreshold(
  sub: Subscription,
  percent: number,
  kind: 'high' | 'critical' | 'exhausted'
): NotificationItem | null {
  const titles: Record<string, string> = {
    high: 'مصرف شما از ۸۰ درصد عبور کرد',
    critical: 'مصرف شما از ۹۰ درصد عبور کرد',
    exhausted: 'سهمیه اشتراک شما به پایان رسید',
  };
  return emitUserNotification(sub.user_id, {
    type: 'usage_threshold',
    title: titles[kind],
    body:
      kind === 'exhausted'
        ? 'سهمیه مصرف اشتراک شما تکمیل شد. برای ادامه کار، اشتراک خود را ارتقا دهید.'
        : `شما ${faNum(Math.round(percent))} درصد از سهمیه اشتراک خود را مصرف کرده‌اید.`,
    link: '/subscriptions',
    priority: kind === 'exhausted' ? 'critical' : 'high',
    meta: { subscription_id: sub.id, percent: Math.round(percent), kind },
    dedupe_key: `usage_${kind}:${sub.id}`,
  });
}

export function notifySubscriptionExpiring(sub: Subscription, daysLeft: number): NotificationItem | null {
  const isTrial = sub.source === 'trial';
  const days = Math.max(0, Math.round(daysLeft));
  return emitUserNotification(sub.user_id, {
    type: isTrial ? 'trial_expiring' : 'subscription_expiring',
    title: isTrial
      ? `${faNum(days)} روز تا پایان دوره آزمایشی رایگان`
      : `${faNum(days)} روز تا پایان اشتراک شما`,
    body: isTrial
      ? `دوره آزمایشی شما ${faDate(sub.expires_at)} به پایان می‌رسد. برای حفظ دسترسی، اشتراک اصلی را فعال کنید تا کارتان قطع نشود.`
      : `اشتراک شما ${faDate(sub.expires_at)} به پایان می‌رسد. برای جلوگیری از قطع دسترسی، اشتراک را تمدید کنید.`,
    link: '/subscriptions',
    priority: days <= 1 ? 'critical' : 'high',
    meta: { subscription_id: sub.id, expires_at: sub.expires_at, days_left: days },
    dedupe_key: isTrial
      ? `trial_expiring_${days}:${sub.id}`
      : `subscription_expiring_${days}:${sub.id}`,
  });
}

export function notifySubscriptionExpired(sub: Subscription): NotificationItem | null {
  const isTrial = sub.source === 'trial';
  return emitUserNotification(sub.user_id, {
    type: isTrial ? 'trial_expired' : 'subscription_expired',
    title: isTrial ? 'دوره آزمایشی رایگان به پایان رسید' : 'اشتراک شما به پایان رسید',
    body: isTrial
      ? 'دوره آزمایشی شما تمام شد. برای ادامه استفاده از کارویتا، اشتراک اصلی را فعال کنید.'
      : 'اشتراک شما منقضی شد. با تمدید اشتراک، دسترسی خود را دوباره فعال کنید.',
    link: '/subscriptions',
    priority: 'critical',
    meta: { subscription_id: sub.id, expires_at: sub.expires_at },
    dedupe_key: `subscription_expired:${sub.id}`,
  });
}

// ---------------------------------------------------------------
// پیام‌های ERP و پشتیبانی
// ---------------------------------------------------------------
export function notifyErpReady(userId: number, options?: { domain?: string | null }): NotificationItem | null {
  return emitUserNotification(userId, {
    type: 'erp_ready',
    title: 'دسترسی‌های ERP شما آماده شد',
    body: options?.domain
      ? `نام کاربری و رمز عبور ERP شما در پنل کاربری قابل مشاهده است. دامنه شما: ${options.domain}`
      : 'نام کاربری و رمز عبور ERP شما در پنل کاربری قابل مشاهده است.',
    link: '/dashboard',
    priority: 'high',
    dedupe_key: `erp_ready:${userId}`,
  });
}

export function notifyTicketReply(
  ticket: { id: number; user_id: number; subject?: string | null },
  agentName?: string
): NotificationItem | null {
  return emitUserNotification(ticket.user_id, {
    type: 'ticket_reply',
    title: 'پاسخ جدید به تیکت پشتیبانی شما',
    body: agentName
      ? `${agentName} به تیکت «${ticket.subject || ''}» پاسخ داد. برای مشاهده پاسخ وارد شوید.`
      : `به تیکت «${ticket.subject || ''}» پاسخ جدید ثبت شد.`,
    link: '/tickets',
    priority: 'high',
    meta: { ticket_id: ticket.id },
    dedupe_key: `ticket_reply:${ticket.id}:${Date.now()}`,
  });
}
