import React, { useState, useEffect, useCallback } from 'react';
import {
  Copy,
  Check,
  Users,
  Link as LinkIcon,
  UserPlus,
  ShoppingBag,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Gift,
  Clock,
} from 'lucide-react';
import { api } from '../../services/api';
import { AgentRequestForm } from './AgentRequestForm';
import { ManagerUpgradeCard } from './ManagerUpgradeCard';

const formatDate = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fa-IR');
  } catch {
    return '—';
  }
};

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

/**
 * پنل کاربری «همکاری و کسب درآمد»
 * فاز اول: فقط کد معرف و لینک اختصاصی + فهرست کاربرانی که با این کد ثبت‌نام کرده‌اند.
 * (بدون پورسانت، بدون قرارداد و بدون فرآیند تاییدیه)
 */
export function UserPartnerView() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(null);
  const [codeInput, setCodeInput] = useState('');
  const [applyState, setApplyState] = useState({ type: '', message: '' });
  const [applying, setApplying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('/partner/me');
      setData(res);
      setError('');
    } catch (err) {
      setError(err?.message || 'دریافت اطلاعات همکاری انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    try {
      const notice = localStorage.getItem('karovita_referral_notice');
      if (notice) {
        let parsed = { type: 'success', message: notice };
        if (notice.startsWith('{')) {
          try {
            const obj = JSON.parse(notice);
            if (obj?.message) parsed = { type: obj.type === 'error' ? 'error' : 'success', message: obj.message };
          } catch {
            /* legacy plain-text notice */
          }
        }
        setApplyState(parsed);
        localStorage.removeItem('karovita_referral_notice');
      }
    } catch {
      /* ignore */
    }
    load();
  }, [load]);

  const copy = async (value, key) => {
    if (!value) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error('clipboard unavailable');
      }
      setCopied(key);
      setTimeout(() => setCopied(null), 2000);
    } catch {
      setApplyState({ type: 'error', message: 'کپی خودکار ممکن نشد؛ متن را دستی انتخاب و کپی کنید.' });
    }
  };

  const submitReferral = async (e) => {
    e.preventDefault();
    const code = String(codeInput || '').trim();
    if (!code) {
      setApplyState({ type: 'error', message: 'کد معرف را وارد کنید.' });
      return;
    }
    setApplying(true);
    setApplyState({ type: '', message: '' });
    try {
      const res = await api('/partner/apply-referral', {
        method: 'POST',
        body: { referral_code: code },
      });
      setApplyState({ type: 'success', message: res?.message || 'کد معرف با موفقیت ثبت شد.' });
      setCodeInput('');
      load();
    } catch (err) {
      setApplyState({ type: 'error', message: err?.message || 'ثبت کد معرف انجام نشد.' });
    } finally {
      setApplying(false);
    }
  };

  const referralCode = data?.referral_code || '';
  const referralLink = data?.referral_link || '';
  const referralCodeActive = data ? data.referral_code_active !== false : true;
  const referralCodeDisabled = Boolean(data) && !referralCodeActive;
  const referredUsers = Array.isArray(data?.referred_users) ? data.referred_users : [];
  const affSummary = data?.affiliate_summary || {};
  const affRole = affSummary.effective_role || affSummary.affiliate_role || 'user';
  const affOpenAgentReq = affSummary.open_requests?.agent_request || null;
  const affOpenManagerReq = affSummary.open_requests?.manager_upgrade || null;
  const affRejectedAgentReq = affSummary.rejected_requests?.agent_request || null;
  const affRejectedManagerReq = affSummary.rejected_requests?.manager_upgrade || null;
  const affProgress = affSummary.progress || {};

  return (
    <div className="page-head" style={{ display: 'block' }}>
      <div style={{ marginBottom: '18px' }}>
        <h1 style={{ marginBottom: '6px' }}>همکاری و کسب درآمد</h1>
        <p style={{ margin: 0 }}>
          {referralCodeDisabled
            ? 'سوابق کاربرانی که پیش‌تر با کد همکاری در فروش شما ثبت‌نام کرده‌اند در فهرست زیر محفوظ است.'
            : 'کد معرف اختصاصی خود را برای دوستان و همکارانتان بفرستید؛ هر کسی با این کد ثبت‌نام کند، در فهرست زیر ثبت می‌شود.'}
        </p>
      </div>

      {error && (
        <div className="alert error" style={{ marginBottom: '14px' }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}

      {applyState.message && (
        <div className={`alert ${applyState.type === 'error' ? 'error' : 'success'}`} style={{ marginBottom: '14px' }}>
          {applyState.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />} {applyState.message}
        </div>
      )}

      {referralCodeDisabled && (
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            gap: '10px',
            marginBottom: '14px',
            padding: '12px 14px',
            borderRadius: '10px',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            background: 'rgba(245, 158, 11, 0.1)',
            color: '#92400e',
            lineHeight: 1.8,
          }}
        >
          <AlertCircle size={18} style={{ flexShrink: 0, marginTop: '3px' }} />
          <div>
            <b>کد همکاری در فروش شما غیرفعال شده است.</b>
            <div style={{ fontSize: '0.88rem', marginTop: '2px' }}>
              برای معرفی مشتریان جدید از کد معرف نمایندگی خود در پنل نمایندگی استفاده کنید. سوابق معرفی‌های قبلی شما
              همچنان در همین صفحه محفوظ است.
            </div>
          </div>
        </div>
      )}

      <div className="panel" style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '14px' }}>
          <Gift size={18} />
          <b>{referralCodeDisabled ? 'کد معرف همکاری در فروش (غیرفعال)' : 'کد معرف شما'}</b>
        </div>

        {loading && !data ? (
          <p style={{ margin: 0 }}>در حال دریافت…</p>
        ) : (
          <div style={{ display: 'grid', gap: '14px' }}>
            <div>
              <div style={{ fontSize: '0.85rem', opacity: 0.75, marginBottom: '6px' }}>
                کد معرف {referralCodeDisabled && <span style={{ color: '#b45309', opacity: 1 }}>— غیرفعال</span>}
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                <code
                  style={{
                    padding: '8px 14px',
                    borderRadius: '8px',
                    background: referralCodeDisabled ? 'rgba(148, 163, 184, 0.16)' : 'rgba(59, 130, 246, 0.12)',
                    color: referralCodeDisabled ? '#64748b' : undefined,
                    textDecoration: referralCodeDisabled ? 'line-through' : 'none',
                    fontWeight: 700,
                    letterSpacing: '1px',
                    direction: 'ltr',
                  }}
                >
                  {referralCode || '—'}
                </code>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => copy(referralCode, 'code')}
                  disabled={!referralCode || referralCodeDisabled}
                  title={referralCodeDisabled ? 'این کد همکاری در فروش غیرفعال است' : undefined}
                >
                  {copied === 'code' ? <Check size={15} /> : <Copy size={15} />} کپی کد
                </button>
              </div>
            </div>

            <div>
              <div style={{ fontSize: '0.85rem', opacity: 0.75, marginBottom: '6px' }}>
                <LinkIcon size={13} /> لینک ثبت‌نام با کد شما
              </div>
              {referralCodeDisabled ? (
                <div style={{ fontSize: '0.88rem', color: '#64748b' }}>
                  لینک ثبت‌نام این کد غیرفعال شده است. لینک معرف نمایندگی خود را از پنل نمایندگی کپی و ارسال کنید.
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <input
                    className="form-input"
                    style={{ direction: 'ltr', flex: '1 1 280px', minWidth: '220px' }}
                    value={referralLink || ''}
                    readOnly
                    onFocus={(e) => e.target.select()}
                  />
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => copy(referralLink, 'link')}
                    disabled={!referralLink}
                  >
                    {copied === 'link' ? <Check size={15} /> : <Copy size={15} />} کپی لینک
                  </button>
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="stats admin-stats" style={{ marginBottom: '16px' }}>
        <div className="stat">
          <Users size={18} />
          <div>
            <span>ثبت‌نام‌شده با کد شما</span>
            <b>{faNum(data?.referred_count || 0)}</b>
          </div>
        </div>
        <div className="stat">
          <ShoppingBag size={18} />
          <div>
            <span>خرید کرده‌اند</span>
            <b>{faNum(data?.purchased_count || 0)}</b>
          </div>
        </div>
      </div>

      <div className="panel" style={{ marginBottom: '16px' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Users size={18} />
            <b>کاربران معرفی‌شده</b>
          </div>
          <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
            <RefreshCw size={15} /> بروزرسانی
          </button>
        </div>

        {referredUsers.length === 0 ? (
          <p style={{ margin: '14px 0 0' }}>
            هنوز کسی با کد شما ثبت‌نام نکرده است. لینک خود را ارسال کنید تا فهرست اینجا پر شود.
          </p>
        ) : (
          <div style={{ overflowX: 'auto', marginTop: '12px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ textAlign: 'right', opacity: 0.75 }}>
                  <th style={{ padding: '8px' }}>نام</th>
                  <th style={{ padding: '8px' }}>موبایل</th>
                  <th style={{ padding: '8px' }}>وضعیت خرید</th>
                  <th style={{ padding: '8px' }}>تاریخ ثبت‌نام</th>
                </tr>
              </thead>
              <tbody>
                {referredUsers.map((u) => (
                  <tr key={u.id} style={{ borderTop: '1px solid rgba(148, 163, 184, 0.25)' }}>
                    <td style={{ padding: '8px' }}>
                      {[u.first_name, u.last_name].filter(Boolean).join(' ') || `کاربر #${u.id}`}
                    </td>
                    <td style={{ padding: '8px', direction: 'ltr', textAlign: 'right' }}>{u.mobile_masked || '—'}</td>
                    <td style={{ padding: '8px' }}>
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '3px 10px',
                          borderRadius: '999px',
                          fontSize: '0.78rem',
                          fontWeight: 600,
                          background: u.purchased ? 'rgba(16, 185, 129, 0.14)' : 'rgba(245, 158, 11, 0.14)',
                          color: u.purchased ? '#059669' : '#d97706',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        {u.purchased ? `خرید کرده (${faNum(u.paid_orders_count)} سفارش)` : 'بدون خرید'}
                      </span>
                    </td>
                    <td style={{ padding: '8px' }}>{formatDate(u.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {!loading && data && !data.referred_by && (
        <div className="panel">
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '10px' }}>
            <UserPlus size={18} />
            <b>ثبت کد معرف</b>
          </div>
          <p style={{ marginTop: 0 }}>
            اگر شما هم با کد معرف کسی ثبت‌نام کرده‌اید، آن را اینجا وارد کنید. این کار فقط یک‌بار امکان‌پذیر است.
          </p>
          <form onSubmit={submitReferral} style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <input
              className="form-input"
              style={{ direction: 'ltr', flex: '1 1 220px' }}
              placeholder="مثلاً A1B2C3"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            />
            <button className="btn-primary" type="submit" disabled={applying}>
              {applying ? 'در حال ثبت…' : 'ثبت کد معرف'}
            </button>
          </form>
        </div>
      )}
      {affRole === 'user' && (
        <AgentRequestForm
          openRequest={affOpenAgentReq}
          rejectedRequest={affRejectedAgentReq}
          purchaseCount={affProgress.confirmed_purchases_count || 0}
          requiredPurchases={affProgress.required_for_agent ?? 0}
          eligible={affProgress.eligible_for_agent_request}
          onSubmitted={load}
        />
      )}

      {affRole === 'pending_agent' && (
        <div className="panel" style={{ borderColor: '#fcd34d', background: '#fffbeb', marginTop: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Clock size={18} color="#92400e" />
            <b style={{ color: '#92400e' }}>درخواست نمایندگی شما در حال بررسی است</b>
          </div>
          <p style={{ margin: '10px 0 0', color: '#78350f' }}>
            پس از بررسی و تایید مدیریت، سطح نماینده و کد معرف اختصاصی شما فعال می‌شود.
          </p>
        </div>
      )}

      {affRole === 'agent' && (
        <div style={{ marginTop: 16 }}>
          <ManagerUpgradeCard progress={affProgress} openRequest={affOpenManagerReq} rejectedRequest={affRejectedManagerReq} onSubmitted={load} />
        </div>
      )}
    </div>
  );
}

export default UserPartnerView;
