import { db, AffiliateSaleRecord, Order, User } from '../db';
import { getEffectiveAffiliateRole, normalizeIranMobile } from './authService';
import { settleCommissionsForSale } from './walletService';

export type OnlineAttributionResult = {
  created: boolean;
  reason?: string;
  sale?: AffiliateSaleRecord;
};

function displayName(user: User): string {
  return (
    [user.first_name, user.last_name].filter(Boolean).join(' ').trim() ||
    user.name ||
    user.mobile
  );
}

/**
 * آیا نماینده‌ای که این رکورد فروش برایش ثبت شده هنوز وجود دارد؟
 * پس از حذف کامل یک کاربر/نماینده، رکوردهای فروش (و کیف پول) او باقی می‌مانند؛
 * این رکوردهای «یتیم» نباید مانع انتساب خریدهای همان مشتری به نماینده جدید شوند.
 */
function saleOwnerStillExists(sale: AffiliateSaleRecord): boolean {
  const owner = db.getUserById(Number(sale.agent_id));
  return Boolean(owner && !owner.deleted_at);
}

function productNameForOrder(order: Order): string {
  const subscription = (db.subscriptions || []).find((s) => Number(s.order_id) === Number(order.id));
  if (subscription?.title) return subscription.title;

  const pkg = order.package_id ? db.getPackageById(Number(order.package_id)) : undefined;
  if (pkg?.name) return pkg.name;

  if (order.description) return order.description;

  const moduleIds = Array.isArray(order.module_ids) ? order.module_ids : [];
  if (moduleIds.length > 0) {
    const titles = moduleIds
      .map((id) => (db.erpModules || []).find((m) => m.id === id)?.title)
      .filter(Boolean) as string[];
    if (titles.length > 0) return `اشتراک سازمانی کارویتا (${titles.length} ماژول)`;
    return `اشتراک سازمانی کارویتا (${moduleIds.length} ماژول)`;
  }

  return 'خرید اشتراک کارویتا';
}

/**
 * وقتی سفارشی «پرداخت‌شده» می‌شود، یک رکورد فروش تاییدشده برای صاحب فروش ساخته
 * می‌شود تا پورسانت، کیف پول و مسیر ارتقای نماینده به‌درستی فعال شوند.
 *
 * - نقش خریدار لحظه‌ی خرید تعیین‌کننده است: خریدار نماینده/مدیر باشد فروش مال خودش
 *   است؛ خریدار کاربر عادی باشد فروش مال نماینده‌ای است که کدش را زده است.
 * - idempotent بر اساس order_id (کال‌بک درگاه/تغییر وضعیت ادمین چندباره امن است)
 * - هرگز برای پرداخت خطا ایجاد نمی‌کند
 */
export function attributePaidOrderToAgent(orderId: number): OnlineAttributionResult {
  try {
    const order = db.orders.find((o) => o.id === Number(orderId));
    if (!order) return { created: false, reason: 'order_not_found' };
    if (order.status !== 'paid') return { created: false, reason: 'order_not_paid' };

    const buyer = db.getUserById(Number(order.user_id));
    if (!buyer || buyer.deleted_at) return { created: false, reason: 'buyer_not_found' };

    // نقش خریدار در همان لحظه بررسی می‌شود:
    // - خریدار نماینده یا مدیر فروش است → فروش به خودِ او تعلق می‌گیرد
    //   (فقط پورسانت نمایندگی به کیف پول خودش؛ سهم مدیر بالاسری جداگانه تسویه می‌شود)
    // - خریدار کاربر عادی است → فروش به نماینده‌ای تعلق می‌گیرد که کدش را زده است
    const buyerRole = getEffectiveAffiliateRole(buyer);
    const buyerIsAffiliate = buyerRole === 'agent' || buyerRole === 'manager';
    const agentId = buyerIsAffiliate ? buyer.id : Number(buyer.agent_referred_by || 0);
    if (!agentId) return { created: false, reason: 'no_agent_referral' };

    const agent = db.getUserById(agentId);
    if (!agent || agent.deleted_at) return { created: false, reason: 'agent_not_found' };

    const role = getEffectiveAffiliateRole(agent);
    if (role !== 'agent' && role !== 'manager' && agent.role !== 'admin') {
      return { created: false, reason: 'agent_role_invalid' };
    }

    const amount = Math.floor(Number(order.final_amount ?? order.amount ?? 0));
    if (!Number.isFinite(amount) || amount <= 0) {
      return { created: false, reason: 'invalid_amount' };
    }

    // idempotency: هر سفارش حداکثر یک فروش خودکار
    const existing = db.affiliateSales.find((s) => Number(s.order_id) === Number(order.id));
    if (existing) return { created: false, reason: 'already_attributed', sale: existing };

    // حفظ قاعده «هر مشتری فقط برای یک نماینده» (در صورت وجود رکورد متعارض معتبر)
    // رکوردهای نماینده‌ی حذف‌شده تعارض حساب نمی‌شوند تا مشتری پس از حذف آن نماینده قفل نماند.
    // برای خرید خودِ نماینده/مدیر اعمال نمی‌شود؛ چون نقش او عوض شده و فروش مال خودش است.
    const buyerMobile = normalizeIranMobile(buyer.mobile);
    const conflicting = buyerIsAffiliate
      ? undefined
      : db.affiliateSales.find(
      (s) =>
        normalizeIranMobile(s.customer_mobile) === buyerMobile &&
        s.status !== 'rejected' &&
        s.agent_id !== agent.id &&
        saleOwnerStillExists(s)
    );
    if (conflicting) {
      console.warn(
        `[Agent Attribution] Order ${order.id}: customer ${buyer.id} already attributed to agent ${conflicting.agent_id}; skipped agent ${agent.id}`
      );
      return { created: false, reason: 'customer_attributed_to_other_agent' };
    }

    const now = new Date().toISOString();
    const sale: AffiliateSaleRecord = {
      id: db.allocateAffiliateSaleId(),
      agent_id: agent.id,
      customer_name: displayName(buyer),
      customer_mobile: buyerMobile,
      product_name: productNameForOrder(order),
      invoice_amount: amount,
      invoice_number: order.order_number || null,
      order_id: order.id,
      receipt_url: null,
      notes: 'ثبت خودکار از پرداخت آنلاین سفارش',
      status: 'verified',
      source: 'online',
      external_odoo_id: null,
      verified_by: null,
      verified_at: now,
      rejection_reason: null,
      created_by: agent.id,
      created_at: now,
      updated_at: now,
    };

    db.affiliateSales.push(sale);
    settleCommissionsForSale(sale);
    db.saveToFile();
    return { created: true, sale };
  } catch (err: any) {
    console.warn('[Agent Attribution] Failed:', err?.message || err);
    return { created: false, reason: 'internal_error' };
  }
}
