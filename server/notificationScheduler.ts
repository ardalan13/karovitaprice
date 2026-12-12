import { db } from './db';
import {
  notifySubscriptionExpiring,
  notifySubscriptionExpired,
  notifyUsageThreshold,
} from './notificationService';

/**
 * زمان‌بند هشدارهای زمانی مرکز اعلان.
 * هر ۱۵ دقیقه وضعیت اشتراک‌ها را بررسی می‌کند و پیام‌های لازم را یک‌بار می‌سازد.
 * تکرار پیام‌ها با کلید یکتایی (dedupe) در لایه دیتابیس مسدود می‌شود.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_INTERVAL_MS = 15 * 60 * 1000;

export function runNotificationChecks(): { expiry: number; usage: number } {
  let expiry = 0;
  let usage = 0;
  const now = Date.now();

  const subscriptions = (db.subscriptions || []).filter(
    s => !s.deleted_at && (s.status === 'active' || s.status === 'expired')
  );

  for (const sub of subscriptions) {
    try {
      // ۱) هشدارهای زمانی: انقضای دوره آزمایشی و اشتراک اصلی
      if (sub.expires_at) {
        const expiresAt = new Date(sub.expires_at).getTime();
        if (Number.isFinite(expiresAt)) {
          const daysLeft = Math.ceil((expiresAt - now) / DAY_MS);
          if (daysLeft <= 0) {
            if (notifySubscriptionExpired(sub)) expiry++;
          } else {
            const isTrial = sub.source === 'trial';
            const thresholds = isTrial ? [3, 1] : [7, 3, 1];
            if (thresholds.includes(daysLeft)) {
              if (notifySubscriptionExpiring(sub, daysLeft)) expiry++;
            }
          }
        }
      }

      // ۲) سهمیه مصرف: ۸۰٪، ۹۰٪ و اتمام سهمیه
      const limit = Number(sub.usage_limit || 0);
      const used = Number(sub.usage_used || 0);
      if (limit > 0) {
        const percent = (used / limit) * 100;
        if (percent >= 100) {
          if (notifyUsageThreshold(sub, percent, 'exhausted')) usage++;
        } else if (percent >= 90) {
          if (notifyUsageThreshold(sub, percent, 'critical')) usage++;
        } else if (percent >= 80) {
          if (notifyUsageThreshold(sub, percent, 'high')) usage++;
        }
      }
    } catch (err) {
      console.error('[NotificationScheduler] check failed for subscription', sub?.id, err);
    }
  }

  return { expiry, usage };
}

let timer: NodeJS.Timeout | null = null;

export function startNotificationScheduler(intervalMs: number = DEFAULT_INTERVAL_MS): void {
  if (timer) return;

  const run = () => {
    try {
      const result = runNotificationChecks();
      if (result.expiry || result.usage) {
        console.log(`[NotificationScheduler] expiry=${result.expiry} usage=${result.usage}`);
      }
    } catch (err) {
      console.error('[NotificationScheduler] run failed:', err);
    }
  };

  run();
  timer = setInterval(run, Math.max(60_000, intervalMs));
  if (typeof timer.unref === 'function') timer.unref();
  console.log('[NotificationScheduler] started (interval 15m)');
}