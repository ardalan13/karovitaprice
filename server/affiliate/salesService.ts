import { db, AffiliateSaleRecord, AffiliateSaleSource } from '../db';
import { normalizeIranMobile } from './authService';
import { settleCommissionsForSale } from './walletService';

/** نماینده‌ی صاحب این رکورد فروش هنوز وجود دارد؟ (رکورد نماینده‌ی حذف‌شده تعارض حساب نمی‌شود) */
function saleOwnerStillExists(sale: AffiliateSaleRecord): boolean {
  const owner = db.getUserById(Number(sale.agent_id));
  return Boolean(owner && !owner.deleted_at);
}

export interface CreateReferralSaleInput {
  agent_id: number;
  customer_name: string;
  customer_phone: string;
  product_name: string;
  invoice_amount?: number | null;
  invoice_ref?: string | null;
  receipt_url?: string | null;
  notes?: string | null;
  created_by: number;
  source?: AffiliateSaleSource;
  auto_verify?: boolean;
  external_odoo_id?: string | null;
}

export function getDistinctVerifiedSalesForAgent(agentId: number): AffiliateSaleRecord[] {
  const verified = db.affiliateSales.filter(s => s.agent_id === agentId && s.status === 'verified');
  const seenPhones = new Set<string>();
  const distinct: AffiliateSaleRecord[] = [];
  for (const row of verified) {
    const phone = normalizeIranMobile(row.customer_mobile);
    if (!seenPhones.has(phone)) {
      seenPhones.add(phone);
      distinct.push(row);
    }
  }
  return distinct;
}

export function countDistinctVerifiedCustomers(agentId: number): number {
  return getDistinctVerifiedSalesForAgent(agentId).length;
}

/**
 * ثبت دستی مشتری و خرید جدید توسط نماینده (یا ادمین)
 * با گارد جلوگیری از ثبت تکراری یک شماره مشتری برای چند نماینده
 */
export function createReferralSale(
  input: CreateReferralSaleInput
): { ok: true; sale: AffiliateSaleRecord } | { ok: false; status: number; code: string; error: string } {
  const customerName = String(input.customer_name || '').trim();
  const customerPhone = normalizeIranMobile(input.customer_phone);
  const productName = String(input.product_name || '').trim();
  const invoiceAmount = Number(input.invoice_amount || 0);
  const invoiceRef = input.invoice_ref ? String(input.invoice_ref).trim() : null;
  const receiptUrl = input.receipt_url ? String(input.receipt_url).trim() : null;
  const notes = input.notes ? String(input.notes).trim() : null;

  if (customerName.length < 2) {
    return { ok: false, status: 400, code: 'INVALID_CUSTOMER_NAME', error: 'نام مشتری معرفی‌شده باید حداقل ۲ کاراکتر باشد.' };
  }
  if (!/^09\d{9}$/.test(customerPhone)) {
    return { ok: false, status: 400, code: 'INVALID_CUSTOMER_PHONE', error: 'شماره موبایل مشتری معتبر نیست (09XXXXXXXXX).' };
  }
  if (productName.length < 2) {
    return { ok: false, status: 400, code: 'INVALID_PRODUCT_NAME', error: 'نام محصول یا سرویس خریداری‌شده الزامی است.' };
  }
  if (Number.isNaN(invoiceAmount) || invoiceAmount < 0) {
    return { ok: false, status: 400, code: 'INVALID_AMOUNT', error: 'مبلغ فاکتور نامعتبر است.' };
  }

  const agent = db.getUserById(input.agent_id);
  if (!agent || agent.deleted_at) {
    return { ok: false, status: 404, code: 'AGENT_NOT_FOUND', error: 'نماینده مورد نظر یافت نشد.' };
  }

  // جلوگیری از ثبت تکراری یک مشتری برای چند نماینده (در رکوردهای در انتظار یا تاییدشده)
  // رکوردهای نماینده‌ی حذف‌شده تعارض حساب نمی‌شوند.
  const conflictOtherAgent = db.affiliateSales.find(
    s =>
      normalizeIranMobile(s.customer_mobile) === customerPhone &&
      s.status !== 'rejected' &&
      s.agent_id !== input.agent_id &&
      saleOwnerStillExists(s)
  );
  if (conflictOtherAgent) {
    return {
      ok: false,
      status: 409,
      code: 'CUSTOMER_ALREADY_ATTRIBUTED',
      error: 'این شماره موبایل مشتری قبلاً توسط نماینده دیگری ثبت شده است.',
    };
  }

  // جلوگیری از ثبت تکراری همان مشتری و شماره فاکتور برای یک نماینده
  if (invoiceRef) {
    const duplicateInvoice = db.affiliateSales.find(
      s =>
        s.agent_id === input.agent_id &&
        normalizeIranMobile(s.customer_mobile) === customerPhone &&
        s.invoice_number === invoiceRef &&
        s.status !== 'rejected'
    );
    if (duplicateInvoice) {
      return {
        ok: false,
        status: 409,
        code: 'DUPLICATE_INVOICE_REF',
        error: 'این مشتری با همین شماره فاکتور قبلاً ثبت شده است.',
      };
    }
  }

  const now = new Date().toISOString();
  const isVerified = Boolean(input.auto_verify);

  const sale: AffiliateSaleRecord = {
    id: db.allocateAffiliateSaleId(),
    agent_id: input.agent_id,
    customer_name: customerName,
    customer_mobile: customerPhone,
    product_name: productName,
    invoice_amount: invoiceAmount,
    invoice_number: invoiceRef,
    receipt_url: receiptUrl,
    notes,
    status: isVerified ? 'verified' : 'pending_verification',
    source: input.source || 'manual',
    external_odoo_id: input.external_odoo_id || null,
    verified_by: isVerified ? input.created_by : null,
    verified_at: isVerified ? now : null,
    rejection_reason: null,
    created_by: input.created_by,
    created_at: now,
    updated_at: now,
  };

  db.affiliateSales.push(sale);
  db.saveToFile();
  // خرید تاییدشده‌ای که مستقیماً ثبت می‌شود (ادمین/CSV/Odoo) هم باید پورسانت بگیرد
  if (isVerified) {
    settleCommissionsForSale(sale);
  }
  return { ok: true, sale };
}

export function listMyReferrals(agentId: number) {
  return db.affiliateSales
    .filter(s => s.agent_id === agentId)
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .map(s => ({
      ...s,
      verification_status: s.status === 'pending_verification' ? 'pending' : s.status,
      customer_phone: s.customer_mobile,
      sale_amount: s.invoice_amount,
      invoice_ref: s.invoice_number || null,
    }));
}

export interface ParsedCsvSaleRow {
  agent_identifier: string; // mobile or referral_code
  customer_name: string;
  customer_phone: string;
  product_name: string;
  invoice_amount: number;
  invoice_ref?: string | null;
  notes?: string | null;
}

export function parseCsvSalesText(csvText: string): ParsedCsvSaleRow[] {
  const lines = String(csvText || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const rows: ParsedCsvSaleRow[] = [];
  for (let i = 0; i < lines.length; i++) {
    const cols = lines[i].split(',').map(c => c.trim().replace(/^"|"$/g, ''));
    // Skip header row if detected
    if (i === 0 && /agent|mobile|phone|customer|نام|موبایل/i.test(cols[0] + cols[1])) {
      continue;
    }
    if (cols.length < 4) continue;
    rows.push({
      agent_identifier: cols[0] || '',
      customer_name: cols[1] || '',
      customer_phone: cols[2] || '',
      product_name: cols[3] || '',
      invoice_amount: Number(cols[4] || 0) || 0,
      invoice_ref: cols[5] || null,
      notes: cols[6] || null,
    });
  }
  return rows;
}
