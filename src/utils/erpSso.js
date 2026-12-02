import { api } from '../services/api';

/**
 * ورود خودکار بدون نیاز به وارد کردن پسورد به پنل ERP شخصی کاربر
 * ابتدا یک تب باز می‌کند تا مرورگر مسدود نکند، سپس نشست Odoo را می‌گیرد و ریدایرکت می‌کند.
 */
export async function launchErpSso({ onNeedsCredentials, onError } = {}) {
  const win = typeof window !== 'undefined' ? window.open('about:blank', '_blank') : null;
  if (win) {
    try {
      win.document.title = 'در حال اتصال به پنل ERP...';
      win.document.body.innerHTML =
        '<div style="font-family:tahoma,sans-serif;direction:rtl;display:flex;align-items:center;justify-content:center;height:100vh;color:#0f172a;font-size:15px;">در حال ورود خودکار به پنل ERP اختصاصی شما…</div>';
    } catch {
      // ignore cross-origin/document write errors
    }
  }

  try {
    const res = await api('/erp/sso-login');
    const targetUrl = res?.url;
    if (!targetUrl) {
      throw new Error('آدرس پنل ERP دریافت نشد.');
    }
    if (win && !win.closed) {
      win.location.href = targetUrl;
    } else if (typeof window !== 'undefined') {
      window.location.href = targetUrl;
    }
    return { ok: true, url: targetUrl };
  } catch (err) {
    if (win && !win.closed) {
      try {
        win.close();
      } catch {
        // ignore
      }
    }
    if (err?.status === 409 && err?.data?.code === 'NEEDS_CREDENTIALS') {
      if (typeof onNeedsCredentials === 'function') {
        onNeedsCredentials(err.data);
      }
      return { ok: false, needsCredentials: true };
    }
    const msg = err?.message || 'ورود خودکار به پنل ERP ناموفق بود.';
    if (typeof onError === 'function') {
      onError(msg);
    } else if (typeof window !== 'undefined') {
      window.alert(msg);
    }
    return { ok: false, error: msg };
  }
}
