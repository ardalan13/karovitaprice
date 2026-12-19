import React, { useCallback, useEffect, useState } from 'react';
import {
  X,
  RefreshCw,
  AlertCircle,
  User,
  Building2,
  ShoppingBag,
  CreditCard,
  Wallet,
  Clock,
  CheckCircle2,
  XCircle,
  FileText,
  Gift,
  Package,
  BadgeCheck,
  MapPin,
} from 'lucide-react';
import { api } from '../../services/api';
import './CustomerDetailsModal.css';

const formatDate = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fa-IR');
  } catch {
    return '—';
  }
};

const formatDateTime = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' });
  } catch {
    return formatDate(d);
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

const ORDER_STATUS = {
  paid: { label: 'پرداخت شده', bg: '#dcfce7', color: '#166534', icon: CheckCircle2 },
  pending: { label: 'در انتظار پرداخت', bg: '#fef9c3', color: '#854d0e', icon: Clock },
  failed: { label: 'ناموفق', bg: '#fee2e2', color: '#991b1b', icon: XCircle },
  cancelled: { label: 'لغو شده', bg: '#f1f5f9', color: '#64748b', icon: XCircle },
};

const SUB_STATUS = {
  active: { label: 'فعال', bg: '#dcfce7', color: '#166534' },
  expired: { label: 'منقضی شده', bg: '#f1f5f9', color: '#64748b' },
  cancelled: { label: 'لغو شده', bg: '#fee2e2', color: '#991b1b' },
};

const SUB_SOURCE = {
  trial: 'دوره آزمایشی رایگان',
  purchase: 'خرید اشتراک',
  admin: 'اعطاشده توسط مدیریت',
};

const SALE_STATUS = {
  pending_verification: { label: 'در انتظار تایید', bg: '#fef9c3', color: '#854d0e', icon: Clock },
  pending: { label: 'در انتظار تایید', bg: '#fef9c3', color: '#854d0e', icon: Clock },
  verified: { label: 'تایید شده', bg: '#dcfce7', color: '#166534', icon: CheckCircle2 },
  rejected: { label: 'رد شده', bg: '#fee2e2', color: '#991b1b', icon: XCircle },
};

const COMMISSION_STATUS = {
  pending: { label: 'در انتظار تسویه', bg: '#fef3c7', color: '#92400e' },
  settled: { label: 'تسویه شده', bg: '#dcfce7', color: '#166534' },
  reversed: { label: 'برگشت خورده', bg: '#fee2e2', color: '#991b1b' },
};

const ROLE_LABELS = {
  user: 'مخاطب عادی',
  pending_agent: 'درخواست نمایندگی در حال بررسی',
  agent: 'نماینده رسمی',
  manager: 'مدیر فروش',
};

const Field = ({ label, value, ltr = false }) => (
  <div className="customer-details__field">
    <span className="customer-details__field-label">{label}</span>
    <span className={`customer-details__field-value${ltr ? ' customer-details__field-value--ltr' : ''}`}>
      {value === null || value === undefined || value === '' ? '—' : value}
    </span>
  </div>
);

const StatusBadge = ({ map, value, fallback = '—' }) => {
  const st = map[value];
  if (!st) return <span className="customer-details__muted">{value || fallback}</span>;
  const Icon = st.icon;
  return (
    <span className="customer-details__badge" style={{ background: st.bg, color: st.color }}>
      {Icon && <Icon size={12} />}
      {st.label}
    </span>
  );
};

const CommissionCell = ({ amount, status }) => {
  if (!status && !amount) return <span className="customer-details__muted">—</span>;
  const st = status ? COMMISSION_STATUS[status] : null;
  return (
    <div className="customer-details__commission">
      {amount > 0 && <b>{faMoney(amount)}</b>}
      {st ? (
        <span className="customer-details__badge" style={{ background: st.bg, color: st.color }}>
          {st.label}
        </span>
      ) : (
        !amount && <span className="customer-details__muted">—</span>
      )}
    </div>
  );
};

export function CustomerDetailsModal({ agentId, customerKey, customerName, onClose }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [details, setDetails] = useState(null);

  const load = useCallback(async () => {
    if (!agentId || !customerKey) return;
    setLoading(true);
    setError('');
    try {
      const res = await api(
        `/partner/customer-details?agent_id=${encodeURIComponent(agentId)}&key=${encodeURIComponent(customerKey)}`
      );
      setDetails(res?.details || res || null);
    } catch (err) {
      setError(err?.message || 'دریافت اطلاعات مشتری انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, [agentId, customerKey]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [onClose]);

  const profile = details?.profile || null;
  const company = details?.company || null;
  const orders = Array.isArray(details?.orders) ? details.orders : [];
  const subscriptions = Array.isArray(details?.subscriptions) ? details.subscriptions : [];
  const manualSales = Array.isArray(details?.manual_sales) ? details.manual_sales : [];
  const summary = details?.summary || {};

  return (
    <div className="affiliate-panel__overlay" onClick={onClose}>
      <div
        className="customer-details__modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="customer-details-title"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="customer-details__header">
          <div className="customer-details__header-main">
            <div className="affiliate-panel__modal-icon">
              <User size={20} />
            </div>
            <div className="customer-details__header-text">
              <h3 id="customer-details-title">{profile?.full_name || customerName || 'اطلاعات مشتری'}</h3>
              <p>
                {profile?.mobile ? <span dir="ltr">{profile.mobile}</span> : 'مشتری بدون شماره موبایل'}
                {profile?.is_platform_user ? ' • کاربر ثبت‌نام‌شده در پلتفرم' : ' • مشتری دستی بدون حساب کاربری'}
              </p>
            </div>
          </div>
          <div className="customer-details__header-actions">
            <button
              type="button"
              className="customer-details__icon-btn"
              onClick={load}
              disabled={loading}
              aria-label="بروزرسانی اطلاعات مشتری"
              title="بروزرسانی"
            >
              <RefreshCw size={17} className={loading ? 'customer-details__spin' : ''} />
            </button>
            <button
              type="button"
              className="affiliate-panel__modal-close"
              onClick={onClose}
              aria-label="بستن"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <div className="customer-details__body">
          {loading && !details ? (
            <div className="customer-details__state">
              <RefreshCw size={22} className="customer-details__spin" />
              <span>در حال دریافت اطلاعات کامل مشتری…</span>
            </div>
          ) : error && !details ? (
            <div className="customer-details__state customer-details__state--error">
              <AlertCircle size={22} />
              <span>{error}</span>
              <button type="button" className="affiliate-panel__button affiliate-panel__button--primary" onClick={load}>
                تلاش مجدد
              </button>
            </div>
          ) : (
            <>
              {error && (
                <div className="customer-details__notice customer-details__notice--error">
                  <AlertCircle size={15} /> {error}
                </div>
              )}

              <section className="customer-details__section">
                <div className="customer-details__section-title">
                  <User size={16} /> اطلاعات پروفایل
                </div>
                <div className="customer-details__grid">
                  <Field label="نام و نام خانوادگی" value={profile?.full_name} />
                  <Field label="شماره موبایل" value={profile?.mobile} ltr />
                  <Field label="ایمیل" value={profile?.email} ltr />
                  <Field label="کد ملی" value={profile?.national_code || profile?.national_code_masked} ltr />
                  <Field label="عنوان شغلی" value={profile?.job_title} />
                  <Field
                    label="نوع کاربر / نقش"
                    value={
                      profile?.is_platform_user
                        ? `کاربر پلتفرم${profile?.affiliate_role ? ` — ${ROLE_LABELS[profile.affiliate_role] || profile.affiliate_role}` : ''}`
                        : 'مشتری دستی (بدون حساب کاربری)'
                    }
                  />
                  <Field
                    label="وضعیت حساب"
                    value={
                      profile?.is_platform_user
                        ? profile?.is_active === false
                          ? 'غیرفعال'
                          : 'فعال'
                        : 'ثبت دستی'
                    }
                  />
                  <Field label="تاریخ عضویت / ثبت" value={formatDate(profile?.registered_at)} />
                  <Field label="تایید شماره موبایل" value={formatDate(profile?.mobile_verified_at)} />
                  <Field label="کارت ملی بارگذاری‌شده" value={profile?.has_national_id_card ? 'بله' : 'خیر'} />
                  <Field label="سابقه استفاده از دوره آزمایشی" value={profile?.has_used_trial ? 'بله' : 'خیر'} />
                </div>
              </section>

              <section className="customer-details__section">
                <div className="customer-details__section-title">
                  <Building2 size={16} /> اطلاعات شرکت
                </div>
                {!company ? (
                  <div className="customer-details__empty">اطلاعات شرکت برای این مشتری ثبت نشده است.</div>
                ) : (
                  <div className="customer-details__grid">
                    <Field label="نام شرکت" value={company.name} />
                    <Field label="صنعت" value={company.industry} />
                    <Field label="تعداد کارکنان" value={company.employee_count != null ? faNum(company.employee_count) : null} />
                    <Field label="شناسه ملی" value={company.national_id} ltr />
                    <Field label="کد اقتصادی" value={company.economic_code} ltr />
                    <Field label="شماره ثبت" value={company.registration_number} ltr />
                    <Field label="کد پستی" value={company.postal_code} ltr />
                    <Field label="استان / شهر" value={[company.province, company.city].filter(Boolean).join(' / ')} />
                    <Field label="تلفن شرکت" value={company.phone} ltr />
                    <Field label="زیردامنه" value={company.subdomain} ltr />
                    <Field label="وضعیت استقرار ERP" value={company.erp_status} />
                    <Field label="وضعیت شرکت" value={company.status || (company.is_active === false ? 'غیرفعال' : company.is_active ? 'فعال' : null)} />
                    <Field label="تاریخ ثبت شرکت" value={formatDate(company.created_at)} />
                    <div className="customer-details__field customer-details__field--wide">
                      <span className="customer-details__field-label">
                        <MapPin size={12} /> آدرس
                      </span>
                      <span className="customer-details__field-value">{company.address || '—'}</span>
                    </div>
                  </div>
                )}
              </section>

              <section className="customer-details__section">
                <div className="customer-details__section-title">
                  <Wallet size={16} /> خلاصه وضعیت
                </div>
                <div className="customer-details__stats">
                  <div className="customer-details__stat">
                    <span>سفارش‌ها</span>
                    <b>{faNum(summary.orders_count || 0)}</b>
                  </div>
                  <div className="customer-details__stat">
                    <span>سفارش‌های پرداخت‌شده</span>
                    <b>{faNum(summary.paid_orders_count || 0)}</b>
                  </div>
                  <div className="customer-details__stat">
                    <span>جمع پرداختی سفارش‌ها</span>
                    <b>{faMoney(summary.paid_orders_total || 0)}</b>
                  </div>
                  <div className="customer-details__stat">
                    <span>اشتراک‌ها</span>
                    <b>{faNum(summary.subscriptions_count || 0)}</b>
                  </div>
                  <div className="customer-details__stat">
                    <span>دوره‌های آزمایشی ۵ روزه</span>
                    <b>{faNum(summary.trial_subscriptions_count || 0)}</b>
                  </div>
                  <div className="customer-details__stat">
                    <span>فروش‌های دستی</span>
                    <b>{faNum(summary.manual_sales_count || 0)}</b>
                  </div>
                  <div className="customer-details__stat">
                    <span>پورسانت قابل مشاهده شما</span>
                    <b>{faMoney(summary.commission_total || 0)}</b>
                  </div>
                  <div className="customer-details__stat">
                    <span>پورسانت در انتظار تسویه</span>
                    <b>{faMoney(summary.commission_pending || 0)}</b>
                  </div>
                </div>
              </section>

              <section className="customer-details__section">
                <div className="customer-details__section-title">
                  <CreditCard size={16} /> اشتراک‌ها (شامل دوره آزمایشی ۵ روزه رایگان)
                </div>
                {subscriptions.length === 0 ? (
                  <div className="customer-details__empty">اشتراکی برای این مشتری ثبت نشده است.</div>
                ) : (
                  <div className="customer-details__table-wrap">
                    <table className="customer-details__table">
                      <thead>
                        <tr>
                          <th>عنوان / پلن</th>
                          <th>نوع</th>
                          <th>وضعیت</th>
                          <th>مبلغ</th>
                          <th>شروع</th>
                          <th>پایان</th>
                          <th>ماژول‌ها</th>
                          <th>پورسانت شما</th>
                        </tr>
                      </thead>
                      <tbody>
                        {subscriptions.map((s) => (
                          <tr key={`${s.id}-${s.source}-${s.created_at || ''}`}>
                            <td>
                              <div className="customer-details__cell-title">{s.title}</div>
                              <div className="customer-details__cell-sub">
                                {s.is_free_trial && (
                                  <span className="customer-details__tag customer-details__tag--trial">
                                    <Gift size={11} /> ۵ روز رایگان
                                  </span>
                                )}
                                {s.archived_after_purchase && (
                                  <span className="customer-details__tag customer-details__tag--archived">
                                    پایان‌یافته پس از خرید اشتراک
                                  </span>
                                )}
                                {s.is_estimated_history && (
                                  <span className="customer-details__tag customer-details__tag--info">
                                    سابقه استفاده (تاریخ دقیق ثبت نشده)
                                  </span>
                                )}
                                {s.order_number && <span>سفارش: {s.order_number}</span>}
                              </div>
                            </td>
                            <td>{s.is_free_trial ? 'دوره آزمایشی رایگان' : SUB_SOURCE[s.source] || s.source}</td>
                            <td>
                              <StatusBadge map={SUB_STATUS} value={s.status} />
                            </td>
                            <td className="customer-details__amount" dir="ltr">
                              {s.is_free_trial ? 'رایگان' : faMoney(s.amount)}
                            </td>
                            <td>{formatDate(s.starts_at)}</td>
                            <td>{formatDate(s.expires_at)}</td>
                            <td>
                              {s.modules?.length ? (
                                <div className="customer-details__chips">
                                  {s.modules.map((m) => (
                                    <span key={m} className="customer-details__chip">
                                      <Package size={11} /> {m}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="customer-details__muted">—</span>
                              )}
                            </td>
                            <td>
                              <CommissionCell amount={s.commission_amount} status={s.commission_status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="customer-details__section">
                <div className="customer-details__section-title">
                  <ShoppingBag size={16} /> سفارش‌ها (همه وضعیت‌ها)
                </div>
                {orders.length === 0 ? (
                  <div className="customer-details__empty">سفارشی برای این مشتری ثبت نشده است.</div>
                ) : (
                  <div className="customer-details__table-wrap">
                    <table className="customer-details__table">
                      <thead>
                        <tr>
                          <th>عنوان / پلن</th>
                          <th>شماره سفارش</th>
                          <th>مبلغ</th>
                          <th>وضعیت</th>
                          <th>ماژول‌ها</th>
                          <th>اشتراک مرتبط</th>
                          <th>تاریخ</th>
                          <th>پورسانت شما</th>
                        </tr>
                      </thead>
                      <tbody>
                        {orders.map((o) => (
                          <tr key={o.id}>
                            <td>
                              <div className="customer-details__cell-title">{o.title}</div>
                              <div className="customer-details__cell-sub">
                                {o.is_free_trial && (
                                  <span className="customer-details__tag customer-details__tag--trial">
                                    <Gift size={11} /> دوره ۵ روزه رایگان
                                  </span>
                                )}
                                {o.order_type && <span>نوع: {o.order_type}</span>}
                              </div>
                            </td>
                            <td dir="ltr">{o.order_number || '—'}</td>
                            <td className="customer-details__amount" dir="ltr">
                              {faMoney(o.final_amount ?? o.amount)}
                            </td>
                            <td>
                              <StatusBadge map={ORDER_STATUS} value={o.status} />
                            </td>
                            <td>
                              {o.modules?.length ? (
                                <div className="customer-details__chips">
                                  {o.modules.map((m) => (
                                    <span key={m} className="customer-details__chip">
                                      <Package size={11} /> {m}
                                    </span>
                                  ))}
                                </div>
                              ) : (
                                <span className="customer-details__muted">—</span>
                              )}
                            </td>
                            <td>
                              {o.subscription ? (
                                <div className="customer-details__cell-sub">
                                  <span>{o.subscription.title || 'اشتراک'}</span>
                                  <StatusBadge map={SUB_STATUS} value={o.subscription.status} />
                                  {o.subscription.is_free_trial && (
                                    <span className="customer-details__tag customer-details__tag--trial">۵ روز رایگان</span>
                                  )}
                                </div>
                              ) : (
                                <span className="customer-details__muted">—</span>
                              )}
                            </td>
                            <td>{formatDate(o.created_at)}</td>
                            <td>
                              <CommissionCell amount={o.commission_amount} status={o.commission_status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              <section className="customer-details__section">
                <div className="customer-details__section-title">
                  <FileText size={16} /> فروش‌های دستی ثبت‌شده
                </div>
                {manualSales.length === 0 ? (
                  <div className="customer-details__empty">فروش دستی برای این مشتری ثبت نشده است.</div>
                ) : (
                  <div className="customer-details__table-wrap">
                    <table className="customer-details__table">
                      <thead>
                        <tr>
                          <th>محصول / سرویس</th>
                          <th>مبلغ</th>
                          <th>وضعیت</th>
                          <th>شماره فاکتور</th>
                          <th>تاریخ ثبت</th>
                          <th>تاریخ تایید</th>
                          <th>پورسانت شما</th>
                        </tr>
                      </thead>
                      <tbody>
                        {manualSales.map((s) => (
                          <tr key={s.id}>
                            <td>
                              <div className="customer-details__cell-title">{s.product_name}</div>
                              {s.rejection_reason && (
                                <div className="customer-details__cell-sub customer-details__cell-sub--error">
                                  دلیل رد: {s.rejection_reason}
                                </div>
                              )}
                              {s.notes && <div className="customer-details__cell-sub">{s.notes}</div>}
                            </td>
                            <td className="customer-details__amount" dir="ltr">
                              {faMoney(s.amount)}
                            </td>
                            <td>
                              <StatusBadge map={SALE_STATUS} value={s.status} />
                            </td>
                            <td dir="ltr">{s.invoice_number || '—'}</td>
                            <td>{formatDate(s.created_at)}</td>
                            <td>{formatDate(s.verified_at)}</td>
                            <td>
                              <CommissionCell amount={s.commission_amount} status={s.commission_status} />
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>

              {details?.summary && (
                <div className="customer-details__footer-note">
                  <BadgeCheck size={14} /> آخرین بروزرسانی اطلاعات: {formatDateTime(details.generated_at || new Date())}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default CustomerDetailsModal;
