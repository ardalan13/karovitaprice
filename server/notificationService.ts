import {
  db,
  NotificationItem,
  NotificationInput,
  Order,
  Subscription,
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
    link: '/dashboard',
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
      link: '/dashboard',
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
    link: '/dashboard',
    priority: 'high',
    meta: { order_id: order.id, order_number: order.order_number, amount },
    dedupe_key: `payment_failed:${order.id}`,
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
    link: '/dashboard',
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
    link: '/dashboard',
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
    link: '/dashboard',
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
    link: '/dashboard',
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
    link: '/dashboard',
    priority: 'high',
    meta: { ticket_id: ticket.id },
    dedupe_key: `ticket_reply:${ticket.id}:${Date.now()}`,
  });
}

// ---------------------------------------------------------------
// پیام‌های درخواست نمایندگی
// ---------------------------------------------------------------
export function notifyPartnerRequestApproved(options: {
  userId: number;
  applicationId: number;
  requestType: 'agent' | 'manager';
}): NotificationItem | null {
  const isManager = options.requestType === 'manager';
  return emitUserNotification(options.userId, {
    type: 'partner_approved',
    title: isManager ? 'ارتقا به مدیر فروش تایید شد' : 'درخواست نمایندگی شما تایید شد',
    body: isManager
      ? 'دسترسی مدیر فروش برای شما فعال شد. از پنل همکاری می‌توانید نمایندگان زیرمجموعه خود را مدیریت کنید.'
      : 'به شبکه نمایندگان رسمی کارویتا خوش آمدید. کد معرف شما در پنل همکاری فعال است و می‌توانید مشتریان خود را ثبت کنید.',
    link: '/dashboard?tab=affiliate',
    priority: 'high',
    meta: { application_id: options.applicationId },
    dedupe_key: `partner_approved:${options.applicationId}`,
  });
}

export function notifyPartnerRequestRejected(options: {
  userId: number;
  applicationId: number;
  requestType: 'agent' | 'manager';
  reason?: string | null;
}): NotificationItem | null {
  const isManager = options.requestType === 'manager';
  const reason = options.reason ? String(options.reason).trim() : '';
  return emitUserNotification(options.userId, {
    type: 'partner_rejected',
    title: isManager ? 'درخواست ارتقا به مدیر فروش رد شد' : 'درخواست نمایندگی شما رد شد',
    body: reason
      ? `دلیل: ${reason} می‌توانید مشکل را برطرف کنید و دوباره درخواست ثبت کنید.`
      : 'می‌توانید اطلاعات خود را بررسی و دوباره درخواست ثبت کنید.',
    link: '/dashboard?tab=affiliate',
    priority: 'high',
    meta: { application_id: options.applicationId, reason: reason || null },
    dedupe_key: `partner_rejected:${options.applicationId}`,
  });
}
