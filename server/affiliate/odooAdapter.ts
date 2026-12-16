import crypto from 'crypto';
import { db, AffiliateSettings, User } from '../db';

// ============================================================================
// ODOO API ADAPTER (Bridge Layer for Affiliate & Reseller Panel)
// در نسخه 1.0 (MVP) سیستم به‌صورت مستقل (Standalone / Manual) کار می‌کند.
// این ماژول رابط استاندارد اتصال به Odoo را فراهم می‌کند تا در صورت نیاز
// صرفاً با فعال‌سازی تنظیمات (odoo_sync_enabled = true) به API اودو متصل شود.
// ============================================================================

export interface OdooAdapterStatus {
  mode: 'standalone' | 'odoo_api';
  enabled: boolean;
  configured: boolean;
  base_url: string | null;
  db: string | null;
  reachable?: boolean;
  message: string;
}

export interface OdooSaleVerificationResult {
  checked: boolean;
  verified: boolean;
  external_odoo_id?: string | null;
  invoice_amount?: number | null;
  customer_name?: string | null;
  message: string;
}

export interface OdooExternalSaleItem {
  external_odoo_id: string;
  agent_referral_code?: string | null;
  agent_mobile?: string | null;
  customer_name: string;
  customer_mobile: string;
  product_name: string;
  invoice_amount: number;
  invoice_number?: string | null;
  paid_at?: string | null;
}

function getOdooConfig(): AffiliateSettings {
  return db.affiliateSettings;
}

export function isOdooSyncActive(): boolean {
  const cfg = getOdooConfig();
  return Boolean(cfg.odoo_sync_enabled && cfg.odoo_base_url && cfg.odoo_base_url.trim().length > 0);
}

export function getOdooAdapterStatus(): OdooAdapterStatus {
  const cfg = getOdooConfig();
  const configured = Boolean(cfg.odoo_base_url && cfg.odoo_base_url.trim().length > 0);
  if (!cfg.odoo_sync_enabled) {
    return {
      mode: 'standalone',
      enabled: false,
      configured,
      base_url: cfg.odoo_base_url || null,
      db: cfg.odoo_db || null,
      message: 'سیستم در حالت مستقل (ثبت دستی MVP) فعال است و اتصالی به Odoo ندارد.',
    };
  }
  return {
    mode: 'odoo_api',
    enabled: true,
    configured,
    base_url: cfg.odoo_base_url || null,
    db: cfg.odoo_db || null,
    message: configured
      ? 'پل ارتباطی Odoo API آماده و فعال است.'
      : 'اتصال Odoo فعال شده اما آدرس سرور Odoo تنظیم نشده است.',
  };
}

async function callOdooEndpoint<T = any>(
  endpointPath: string,
  method: 'GET' | 'POST' = 'GET',
  body?: Record<string, any>
): Promise<{ ok: boolean; status: number; data?: T; error?: string }> {
  const cfg = getOdooConfig();
  if (!isOdooSyncActive()) {
    return { ok: false, status: 503, error: 'ODOO_SYNC_DISABLED' };
  }

  const baseUrl = cfg.odoo_base_url.replace(/\/+$/, '');
  const url = `${baseUrl}${endpointPath.startsWith('/') ? '' : '/'}${endpointPath}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (cfg.odoo_api_token) {
      headers['Authorization'] = `Bearer ${cfg.odoo_api_token}`;
    }
    if (cfg.odoo_db) {
      headers['X-Odoo-DB'] = cfg.odoo_db;
    }

    const res = await fetch(url, {
      method,
      headers,
      body: body && method === 'POST' ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let parsed: any = null;
    try {
      parsed = text ? JSON.parse(text) : null;
    } catch {
      parsed = { raw: text };
    }
    if (!res.ok) {
      return { ok: false, status: res.status, data: parsed, error: parsed?.error || `HTTP_${res.status}` };
    }
    return { ok: true, status: res.status, data: parsed };
  } catch (err: any) {
    return {
      ok: false,
      status: 0,
      error: err?.name === 'AbortError' ? 'ODOO_TIMEOUT' : (err?.message || 'ODOO_NETWORK_ERROR'),
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function testOdooConnection(): Promise<OdooAdapterStatus> {
  const baseStatus = getOdooAdapterStatus();
  if (!isOdooSyncActive()) {
    return { ...baseStatus, reachable: false };
  }
  const res = await callOdooEndpoint('/web/health', 'GET');
  return {
    ...baseStatus,
    reachable: res.ok,
    message: res.ok
      ? 'اتصال به سرور Odoo با موفقیت برقرار شد.'
      : `خطا در ارتباط با Odoo: ${res.error || 'نامشخص'}`,
  };
}

/**
 * استعلام اختیاری فاکتور از Odoo (در حالت MVP غیرفعال و بدون خطا برمی‌گردد)
 */
export async function verifyInvoiceWithOdoo(invoiceNumber: string): Promise<OdooSaleVerificationResult> {
  if (!isOdooSyncActive()) {
    return {
      checked: false,
      verified: false,
      message: 'اتصال به Odoo غیرفعال است؛ تاییدیه به‌صورت دستی توسط ادمین انجام می‌شود.',
    };
  }
  const clean = String(invoiceNumber || '').trim();
  if (!clean) {
    return { checked: false, verified: false, message: 'شماره فاکتور وارد نشده است.' };
  }
  const res = await callOdooEndpoint('/api/karovita/affiliate/verify-invoice', 'POST', {
    invoice_number: clean,
  });
  if (!res.ok || !res.data) {
    return {
      checked: true,
      verified: false,
      message: `عدم موفقیت در استعلام فاکتور از Odoo (${res.error || 'خطای ارتباط'})`,
    };
  }
  return {
    checked: true,
    verified: Boolean(res.data.verified),
    external_odoo_id: res.data.external_odoo_id || null,
    invoice_amount: typeof res.data.invoice_amount === 'number' ? res.data.invoice_amount : null,
    customer_name: res.data.customer_name || null,
    message: res.data.message || (res.data.verified ? 'فاکتور در Odoo تایید شد.' : 'فاکتور در Odoo تایید نشد.'),
  };
}

/**
 * همگام‌سازی اختیاری پروفایل نماینده/مدیر فروش به Odoo هنگام تایید نقش
 */
export async function pushAgentToOdoo(user: User): Promise<{ synced: boolean; reason?: string }> {
  if (!isOdooSyncActive()) {
    return { synced: false, reason: 'ODOO_SYNC_DISABLED' };
  }
  const res = await callOdooEndpoint('/api/karovita/affiliate/sync-agent', 'POST', {
    user_id: user.id,
    mobile: user.mobile,
    full_name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.name || user.mobile,
    affiliate_role: user.affiliate_role || 'user',
    referral_code: user.referral_code || null,
    agent_referral_code: user.agent_referral_code || null,
    parent_manager_id: user.parent_manager_id || null,
  });
  return res.ok ? { synced: true } : { synced: false, reason: res.error };
}

/**
 * اعتبارسنجی امضای وب‌هوک ورودی از Odoo (برای فاز اتصال مستقیم)
 */
export function verifyOdooWebhookSignature(rawBody: string, signatureHeader?: string | null): boolean {
  const secret = getOdooConfig().odoo_webhook_secret;
  if (!secret || !signatureHeader) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const provided = String(signatureHeader).replace(/^sha256=/i, '').trim();
  if (expected.length !== provided.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(provided));
}
