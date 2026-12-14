import React, { useState, useEffect, useCallback } from 'react';
import {
  Copy,
  Check,
  UserPlus,
  ShoppingBag,
  CheckCircle2,
  RefreshCw,
  Star,
  Crown,
  Users,
  Lock,
  Clock,
  AlertCircle,
  XCircle,
  Upload,
} from 'lucide-react';
import { api } from '../../services/api';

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

const faMoney = (n) => `${faNum(n)} تومان`;

const ROLE_BADGES = {
  user: { label: 'مخاطب عادی', bg: '#e2e8f0', color: '#475569' },
  pending_agent: { label: 'درخواست نمایندگی در حال بررسی', bg: '#fef3c7', color: '#92400e' },
  agent: { label: 'سطح ۱: نماینده رسمی کارویتا', bg: '#dcfce7', color: '#166534' },
  manager: { label: 'سطح ۲: مدیر فروش کارویتا', bg: '#e0e7ff', color: '#3730a3' },
};

const STATUS_BADGES = {
  pending: { label: 'در انتظار تایید', bg: '#fef9c3', color: '#854d0e', icon: Clock },
  verified: { label: 'خرید واقعی تایید شد', bg: '#dcfce7', color: '#166534', icon: CheckCircle2 },
  rejected: { label: 'رد شده', bg: '#fee2e2', color: '#991b1b', icon: XCircle },
};

const emptyForm = {
  customer_name: '',
  customer_phone: '',
  product_name: '',
  invoice_amount: '',
  invoice_ref: '',
  receipt_url: '',
  notes: '',
};

/**
 * پنل نمایندگی و فروش کارویتا (Affiliate & Reseller MVP)
 * سه سطح کاربر: user (درخواست نمایندگی) / agent (سطح ۱) / manager (سطح ۲)
 */
export function AffiliatePanelView() {
  const [dash, setDash] = useState(null);
  const [referrals, setReferrals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState({ type: '', text: '' });

  // agent request form
  const [reqForm, setReqForm] = useState({ full_name: '', city: '', activity_field: '', description: '' });
  const [submittingReq, setSubmittingReq] = useState(false);
  const [showReqForm, setShowReqForm] = useState(false);

  // new sale form
  const [saleForm, setSaleForm] = useState(emptyForm);
  const [submittingSale, setSubmittingSale] = useState(false);
  const [showSaleForm, setShowSaleForm] = useState(false);

  // manager upgrade
  const [upgrading, setUpgrading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [d, r] = await Promise.all([api('/me/dashboard'), api('/referrals/my')]);
      setDash(d);
      setReferrals(r.referrals || []);
      setError('');
    } catch (err) {
      setError(err?.message || 'دریافت اطلاعات پنل نمایندگی انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const flash = (type, text) => {
    setMsg({ type, text });
    if (text) setTimeout(() => setMsg({ type: '', text: '' }), 6000);
  };

  const submitAgentRequest = async (e) => {
    e.preventDefault();
    setSubmittingReq(true);
    try {
      const res = await api('/requests/agent', { method: 'POST', body: reqForm });
      flash('success', res.message || 'درخواست نمایندگی ثبت شد.');
      setShowReqForm(false);
      setReqForm({ full_name: '', city: '', activity_field: '', description: '' });
      await load();
    } catch (err) {
      flash('error', err?.message || 'ثبت درخواست انجام نشد.');
    } finally {
      setSubmittingReq(false);
    }
  };

  const submitSale = async (e) => {
    e.preventDefault();
    setSubmittingSale(true);
    try {
      const res = await api('/referrals', {
        method: 'POST',
        body: {
          ...saleForm,
          invoice_amount: Number(saleForm.invoice_amount || 0),
        },
      });
      flash('success', res.message || 'مشتری و خرید ثبت شد.');
      setShowSaleForm(false);
      setSaleForm(emptyForm);
      await load();
    } catch (err) {
      flash('error', err?.message || 'ثبت مشتری انجام نشد.');
    } finally {
      setSubmittingSale(false);
    }
  };

  const requestManagerUpgrade = async () => {
    setUpgrading(true);
    try {
      const res = await api('/requests/manager', { method: 'POST', body: {} });
      flash('success', res.message || 'درخواست ارتقا ثبت شد.');
      await load();
    } catch (err) {
      flash('error', err?.message || 'ثبت درخواست ارتقا انجام نشد.');
    } finally {
      setUpgrading(false);
    }
  };

  const copyToClipboard = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    flash('success', 'کپی شد.');
    setTimeout(() => setMsg({ type: '', text: '' }), 1500);
  };

  if (loading) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: '#64748b' }}>
        <RefreshCw size={22} className="spin-animate" style={{ animation: 'spin 1s linear infinite' }} />
        <div style={{ marginTop: '10px' }}>در حال بارگذاری پنل نمایندگی…</div>
      </div>
    );
  }

  if (error && !dash) {
    return (
      <div style={{ padding: '40px', textAlign: 'center', color: '#991b1b' }}>
        <AlertCircle size={22} />
        <div style={{ marginTop: '10px' }}>{error}</div>
        <button onClick={load} style={btnPrimary}>تلاش مجدد</button>
      </div>
    );
  }

  const user = dash?.user || {};
  const role = user.effective_role || 'user';
  const progress = dash?.progress || {};
  const badge = ROLE_BADGES[role] || ROLE_BADGES.user;
  const isAgent = role === 'agent' || role === 'manager' || role === 'admin';
  const isManager = role === 'manager' || role === 'admin';
  const openManagerReq = dash?.open_requests?.manager_upgrade;
  const openAgentReq = dash?.open_requests?.agent_request;
  const verifiedCount = progress.verified_customers_count || 0;
  const required = progress.required_for_manager || 3;
  const pct = Math.min(100, Math.round((verifiedCount / required) * 100));
  const upgradeEligible = Boolean(progress.eligible_for_manager_upgrade);

  const referralOrigin = typeof window !== 'undefined' ? window.location.origin : '';

  return (
    <div style={{ padding: '20px', maxWidth: 920, margin: '0 auto' }}>
      {/* هدر و بج نقش */}
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          {role === 'manager' ? <Crown size={26} color="#b45309" /> : <Users size={26} color="#0284c7" />}
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>پنل نمایندگی و فروش کارویتا</div>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>خوش آمدید، {user.full_name || 'کاربر عزیز'}</div>
          </div>
          <span style={{ ...badgeStyle, background: badge.bg, color: badge.color }}>{badge.label}</span>
        </div>

        {isAgent && user.referral_code && (
          <div style={{ ...highlightBox, marginTop: 14 }}>
            <div style={{ fontSize: 12.5, color: '#475569', marginBottom: 6 }}>کد معرف اختصاصی شما:</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <code style={{ ...codeStyle, fontSize: 16 }}>{user.referral_code}</code>
              <button style={btnGhost} onClick={() => copyToClipboard(user.referral_code, 'code')}>
                <Copy size={14} /> کپی کد
              </button>
              <button
                style={btnGhost}
                onClick={() =>
                  copyToClipboard(`${referralOrigin}/?ref=${user.referral_code}`, 'link')
                }
              >
                <Copy size={14} /> کپی لینک دعوت
              </button>
            </div>
          </div>
        )}
      </div>

      {msg.text && (
        <div
          style={{
            ...alertBox,
            background: msg.type === 'success' ? '#f0fdf4' : '#fef2f2',
            color: msg.type === 'success' ? '#166534' : '#991b1b',
            border: `1px solid ${msg.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
          }}
        >
          {msg.text}
        </div>
      )}

      {/* حالت user: درخواست نمایندگی */}
      {role === 'user' && (
        <div style={{ ...card, marginBottom: 16 }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
            <UserPlus size={22} color="#0284c7" />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>درخواست دریافت نمایندگی کارویتا</div>
              <div style={{ fontSize: 13.5, color: '#64748b', lineHeight: 1.9 }}>
                با تایید مدیریت، به شبکه نمایندگان رسمی کارویتا بپیوندید؛ مشتریان خود را معرفی کنید و با تایید هر خرید،
                مسیر ارتقا تا سطح مدیر فروش را طی کنید.
              </div>
              {openAgentReq ? (
                <div style={{ ...highlightBox, marginTop: 12, borderColor: '#fcd34d', background: '#fffbeb' }}>
                  <Clock size={15} color="#92400e" style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                  درخواست شما در حال بررسی توسط مدیریت است (ثبت‌شده در {formatDate(openAgentReq.created_at)}).
                </div>
              ) : (
                !showReqForm && (
                  <button style={{ ...btnPrimary, marginTop: 12 }} onClick={() => setShowReqForm(true)}>
                    ارسال درخواست نمایندگی
                  </button>
                )
              )}
            </div>
          </div>

          {showReqForm && !openAgentReq && (
            <form onSubmit={submitAgentRequest} style={{ marginTop: 16 }}>
              <FormRow label="نام و نام خانوادگی" required>
                <input
                  style={inputStyle}
                  value={reqForm.full_name}
                  onChange={(e) => setReqForm({ ...reqForm, full_name: e.target.value })}
                  placeholder="مثلاً: علی رضایی"
                  required
                />
              </FormRow>
              <FormRow label="شهر" required>
                <input
                  style={inputStyle}
                  value={reqForm.city}
                  onChange={(e) => setReqForm({ ...reqForm, city: e.target.value })}
                  placeholder="مثلاً: بابل"
                  required
                />
              </FormRow>
              <FormRow label="حوزه فعالیت" required>
                <input
                  style={inputStyle}
                  value={reqForm.activity_field}
                  onChange={(e) => setReqForm({ ...reqForm, activity_field: e.target.value })}
                  placeholder="مثلاً: فروش نرم‌افزار و خدمات IT"
                  required
                />
              </FormRow>
              <FormRow label="توضیحات (اختیاری)">
                <textarea
                  style={{ ...inputStyle, minHeight: 70 }}
                  value={reqForm.description}
                  onChange={(e) => setReqForm({ ...reqForm, description: e.target.value })}
                  placeholder="توضیح کوتاه درباره سابقه یا شبکه فروش خود"
                />
              </FormRow>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" style={btnPrimary} disabled={submittingReq}>
                  {submittingReq ? 'در حال ارسال…' : 'ثبت درخواست'}
                </button>
                <button type="button" style={btnGhost} onClick={() => setShowReqForm(false)}>انصراف</button>
              </div>
            </form>
          )}
        </div>
      )}

      {/* حالت pending_agent */}
      {role === 'pending_agent' && (
        <div style={{ ...card, marginBottom: 16, borderColor: '#fcd34d', background: '#fffbeb' }}>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <Clock size={22} color="#92400e" />
            <div>
              <div style={{ fontWeight: 700, color: '#92400e' }}>درخواست نمایندگی شما در حال بررسی است</div>
              <div style={{ fontSize: 13.5, color: '#78350f', marginTop: 4 }}>
                پس از بررسی و تایید مدیریت، سطح نماینده و کد معرف اختصاصی شما فعال می‌شود.
              </div>
            </div>
          </div>
        </div>
      )}

      {/* حالت agent / manager / admin */}
      {isAgent && (
        <>
          {/* کارت پیشرفت ارتقا (فقط برای agent) */}
          {role === 'agent' && (
            <div style={{ ...card, marginBottom: 16 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
                <Star size={20} color="#b45309" />
                <div style={{ fontWeight: 700, color: '#1e293b' }}>مسیر ارتقا به مدیر فروش</div>
              </div>
              <div style={{ fontSize: 13.5, color: '#475569', marginBottom: 8 }}>
                {verifiedCount} از {required} مشتری با خرید واقعی تاییدشده
              </div>
              <div style={progressTrack}>
                <div
                  style={{
                    ...progressFill,
                    width: `${pct}%`,
                    background: upgradeEligible ? '#16a34a' : '#0284c7',
                  }}
                />
              </div>
              {openManagerReq ? (
                <div style={{ ...highlightBox, marginTop: 12, borderColor: '#fcd34d', background: '#fffbeb' }}>
                  <Clock size={15} color="#92400e" style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                  درخواست ارتقای شما در انتظار تایید مدیریت است.
                </div>
              ) : (
                <button
                  style={{ ...(upgradeEligible ? btnSuccess : btnDisabled), marginTop: 12, width: '100%' }}
                  disabled={!upgradeEligible || upgrading}
                  onClick={requestManagerUpgrade}
                  title={upgradeEligible ? '' : `برای فعال شدن این دکمه به ${required} مشتری تاییدشده نیاز دارید`}
                >
                  <Lock size={15} style={{ verticalAlign: 'middle', marginLeft: 6 }} />
                  {upgradeEligible ? 'ارسال درخواست ارتقا به مدیر فروش' : `قفل: ${verifiedCount} از ${required} مشتری تاییدشده`}
                </button>
              )}
            </div>
          )}

          {/* نمای کلی شبکه (فقط manager) */}
          {isManager && (
            <div style={{ ...card, marginBottom: 16, borderColor: '#c7d2fe' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
                <Crown size={20} color="#b45309" />
                <div style={{ fontWeight: 700, color: '#1e293b' }}>سطح ۲: مدیر فروش کارویتا</div>
              </div>
              <div style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.9 }}>
                شما به سطح مدیریت شبکه فروش ارتقا یافته‌اید. فهرست نمایندگان زیرمجموعه و نمای کلی عملکرد تیم از طریق
                مدیریت اکانت در پنل مدیریت در دسترس است.
              </div>
            </div>
          )}

          {/* فرم ثبت مشتری */}
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
              <ShoppingBag size={20} color="#0284c7" />
              <div style={{ fontWeight: 700, color: '#1e293b' }}>ثبت مشتری و خرید جدید</div>
            </div>
            {!showSaleForm ? (
              <button style={btnPrimary} onClick={() => setShowSaleForm(true)}>
                <UserPlus size={15} style={{ verticalAlign: 'middle', marginLeft: 6 }} />
                ثبت مشتری / فروش جدید
              </button>
            ) : (
              <form onSubmit={submitSale}>
                <FormRow label="نام مشتری" required>
                  <input
                    style={inputStyle}
                    value={saleForm.customer_name}
                    onChange={(e) => setSaleForm({ ...saleForm, customer_name: e.target.value })}
                    required
                  />
                </FormRow>
                <FormRow label="شماره موبایل مشتری" required>
                  <input
                    style={inputStyle}
                    value={saleForm.customer_phone}
                    onChange={(e) => setSaleForm({ ...saleForm, customer_phone: e.target.value })}
                    placeholder="09XXXXXXXXX"
                    required
                  />
                </FormRow>
                <FormRow label="محصول / سرویس خریداری‌شده" required>
                  <input
                    style={inputStyle}
                    value={saleForm.product_name}
                    onChange={(e) => setSaleForm({ ...saleForm, product_name: e.target.value })}
                    placeholder="مثلاً: پکیج پرواز کارویتا"
                    required
                  />
                </FormRow>
                <FormRow label="مبلغ فاکتور (تومان)">
                  <input
                    style={inputStyle}
                    type="number"
                    min="0"
                    value={saleForm.invoice_amount}
                    onChange={(e) => setSaleForm({ ...saleForm, invoice_amount: e.target.value })}
                  />
                </FormRow>
                <FormRow label="شماره فاکتور / کد پیگیری">
                  <input
                    style={inputStyle}
                    value={saleForm.invoice_ref}
                    onChange={(e) => setSaleForm({ ...saleForm, invoice_ref: e.target.value })}
                  />
                </FormRow>
                <FormRow label="لینک تصویر رسید (اختیاری)">
                  <input
                    style={inputStyle}
                    value={saleForm.receipt_url}
                    onChange={(e) => setSaleForm({ ...saleForm, receipt_url: e.target.value })}
                    placeholder="https://"
                  />
                </FormRow>
                <FormRow label="توضیحات (اختیاری)">
                  <textarea
                    style={{ ...inputStyle, minHeight: 60 }}
                    value={saleForm.notes}
                    onChange={(e) => setSaleForm({ ...saleForm, notes: e.target.value })}
                  />
                </FormRow>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button type="submit" style={btnPrimary} disabled={submittingSale}>
                    {submittingSale ? 'در حال ثبت…' : 'ثبت مشتری'}
                  </button>
                  <button type="button" style={btnGhost} onClick={() => setShowSaleForm(false)}>انصراف</button>
                </div>
              </form>
            )}
          </div>

          {/* تاریخچه معرفی‌ها */}
          <div style={{ ...card, marginBottom: 16 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <ShoppingBag size={20} color="#0284c7" />
                <div style={{ fontWeight: 700, color: '#1e293b' }}>تاریخچه معرفی‌ها</div>
              </div>
              <button style={btnGhost} onClick={load}>
                <RefreshCw size={14} /> بروزرسانی
              </button>
            </div>
            {referrals.length === 0 ? (
              <div style={{ padding: '18px 0', color: '#64748b', fontSize: 13.5, textAlign: 'center' }}>
                هنوز مشتری‌ای ثبت نکرده‌اید.
              </div>
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={tableStyle}>
                  <thead>
                    <tr>
                      <th style={th}>مشتری</th>
                      <th style={th}>موبایل</th>
                      <th style={th}>محصول</th>
                      <th style={th}>مبلغ</th>
                      <th style={th}>فاکتور</th>
                      <th style={th}>تاریخ</th>
                      <th style={th}>وضعیت</th>
                    </tr>
                  </thead>
                  <tbody>
                    {referrals.map((r) => {
                      const st = STATUS_BADGES[r.verification_status] || STATUS_BADGES.pending;
                      const StIcon = st.icon;
                      return (
                        <tr key={r.id}>
                          <td style={td}>{r.customer_name}</td>
                          <td style={td} dir="ltr">{r.customer_phone}</td>
                          <td style={td}>{r.product_name}</td>
                          <td style={td}>{faMoney(r.sale_amount)}</td>
                          <td style={td}>{r.invoice_ref || '—'}</td>
                          <td style={td}>{formatDate(r.created_at)}</td>
                          <td style={td}>
                            <span style={{ ...badgeStyle, background: st.bg, color: st.color }}>
                              <StIcon size={13} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                              {st.label}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function FormRow({ label, required, children }) {
  return (
    <div style={{ marginBottom: 10 }}>
      <label style={{ display: 'block', fontSize: 13, color: '#334155', marginBottom: 4 }}>
        {label}
        {required && <span style={{ color: '#dc2626' }}> *</span>}
      </label>
      {children}
    </div>
  );
}

const card = {
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: 14,
  padding: '18px 20px',
  boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
};

const badgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '5px 12px',
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const highlightBox = {
  border: '1px solid #bae6fd',
  background: '#f0f9ff',
  borderRadius: 10,
  padding: '10px 14px',
  fontSize: 13.5,
  color: '#0c4a6e',
};

const codeStyle = {
  background: '#0f172a',
  color: '#fbbf24',
  borderRadius: 8,
  padding: '6px 14px',
  fontWeight: 700,
  letterSpacing: 1,
  fontFamily: 'monospace',
};

const alertBox = {
  borderRadius: 10,
  padding: '10px 14px',
  fontSize: 13.5,
  marginBottom: 14,
};

const progressTrack = {
  width: '100%',
  height: 10,
  borderRadius: 999,
  background: '#e2e8f0',
  overflow: 'hidden',
};

const progressFill = {
  height: '100%',
  borderRadius: 999,
  transition: 'width 0.4s ease',
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 13,
};

const th = {
  textAlign: 'right',
  padding: '8px 10px',
  background: '#f8fafc',
  color: '#475569',
  fontWeight: 700,
  borderBottom: '1px solid #e2e8f0',
  whiteSpace: 'nowrap',
};

const td = {
  padding: '8px 10px',
  borderBottom: '1px solid #f1f5f9',
  color: '#334155',
  whiteSpace: 'nowrap',
};

const btnPrimary = {
  background: '#0284c7',
  color: '#ffffff',
  border: 'none',
  borderRadius: 10,
  padding: '9px 18px',
  fontSize: 13.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const btnSuccess = {
  ...btnPrimary,
  background: '#16a34a',
};

const btnDisabled = {
  ...btnPrimary,
  background: '#94a3b8',
  cursor: 'not-allowed',
};

const btnGhost = {
  background: 'transparent',
  color: '#334155',
  border: '1px solid #e2e8f0',
  borderRadius: 10,
  padding: '7px 14px',
  fontSize: 13,
  cursor: 'pointer',
};

const inputStyle = {
  width: '100%',
  border: '1px solid #e2e8f0',
  borderRadius: 10,
  padding: '9px 12px',
  fontSize: 13.5,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
};
