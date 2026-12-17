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

export interface WalletSummary {
  available_balance: number;
  pending_balance: number;
  locked_balance: number;
  total_earned: number;
  total_withdrawn: number;
  commission: ReturnType<typeof getCommissionSettings>;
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
  return {
    available_balance: wallet.available_balance,
    pending_balance: wallet.pending_balance,
    locked_balance: wallet.locked_balance,
    total_earned: wallet.total_earned,
    total_withdrawn: wallet.total_withdrawn,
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
