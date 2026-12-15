import React, { useEffect, useState } from 'react';
import { X, RefreshCw, AlertCircle, Building2, CreditCard, Users, ShoppingBag, FileText, Crown, IdCard } from 'lucide-react';
import { api } from '../../services/api';

const formatDate = (d) => {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fa-IR'); } catch { return '—'; }
};
const faNum = (n) => { try { return Number(n || 0).toLocaleString('fa-IR'); } catch { return String(n || 0); } };
const faMoney = (n) => `${faNum(n)} تومان`;
const dash = (v) => (v === null || v === undefined || v === '' ? '—' : v);

const ROLE_LABELS = { user: 'کاربر عادی', pending_agent: 'در انتظار تایید نمایندگی', agent: 'نماینده (سطح ۱)', manager: 'مدیر فروش (سطح ۲)', admin: 'مدیر سیستم', support: 'پشتیبانی' };
const SUB_STATUS = { active: 'فعال', expired: 'منقضی‌شده', cancelled: 'لغوشده' };
const ORDER_STATUS = { paid: 'پرداخت‌شده', pending: 'در انتظار پرداخت', failed: 'ناموفق', cancelled: 'لغوشده' };
const SALE_STATUS = { verified: 'تاییدشده', pending_verification: 'در انتظار تایید', rejected: 'ردشده' };

const wrap = { position: 'fixed', inset: 0, background: 'rgba(15,23,42,0.55)', zIndex: 80, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '18px 10px', overflowY: 'auto' };
const box = { background: '#fff', width: 'min(980px, 100%)', borderRadius: 16, padding: 18, boxShadow: '0 20px 50px rgba(15,23,42,0.25)' };
const section = { border: '1px solid #e2e8f0', borderRadius: 12, padding: '12px 14px', marginTop: 12, background: '#ffffff' };
const sectionTitle = { display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#1e293b', marginBottom: 10, fontSize: 14.5 };
const grid = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: '6px 18px', fontSize: 13, color: '#334155', lineHeight: 1.9 };
const chip = { display: 'inline-block', background: '#eff6ff', color: '#1d4ed8', border: '1px solid #bfdbfe', borderRadius: 999, padding: '2px 8px', fontSize: 12, margin: '2px 2px 2px 0' };
const tableStyle = { width: '100%', borderCollapse: 'collapse', fontSize: 12.5 };
const th = { textAlign: 'right', padding: '7px 8px', borderBottom: '1px solid #e2e8f0', color: '#475569', background: '#f8fafc', whiteSpace: 'nowrap' };
const td = { padding: '7px 8px', borderBottom: '1px solid #f1f5f9', verticalAlign: 'top' };
const btn = { display: 'inline-flex', alignItems: 'center', gap: 6, border: '1px solid #e2e8f0', background: '#fff', color: '#334155', borderRadius: 8, padding: '7px 12px', fontSize: 13, cursor: 'pointer' };

function Field({ label, children, ltr = false }) {
  return <div><b style={{ color: '#64748b', fontWeight: 600 }}>{label}:</b> <span dir={ltr ? 'ltr' : undefined}>{dash(children)}</span></div>;
}

function Modules({ modules }) {
  if (!modules?.length) return <span style={{ color: '#64748b', fontSize: 12.5 }}>ماژولی ثبت نشده است.</span>;
  return <div>{modules.map((m) => <span key={m.id} style={chip}>{m.title}{m.price ? ` — ${faMoney(m.price)}` : ''}</span>)}</div>;
}

function SubscriptionBlock({ subscription, emptyText }) {
  if (!subscription?.subscriptions?.length && !subscription?.orders?.length) {
    return <div style={{ fontSize: 13, color: '#64748b' }}>{emptyText || 'اشتراک یا خریدی برای این کاربر ثبت نشده است.'}</div>;
  }
  return (
    <div>
      {subscription.subscriptions?.length ? (
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead><tr><th style={th}>اشتراک</th><th style={th}>وضعیت</th><th style={th}>شروع</th><th style={th}>انقضا</th><th style={th}>دوره</th><th style={th}>ماژول‌ها</th></tr></thead>
            <tbody>
              {subscription.subscriptions.map((s) => (
                <tr key={s.id}>
                  <td style={td}>{s.title || s.package_name || 'اشتراک کارویتا'}<div style={{ color: '#64748b', fontSize: 11.5 }}>{s.order_number ? `سفارش ${s.order_number}` : ''} {s.package_name ? `| پلن: ${s.package_name}` : ''}</div></td>
                  <td style={td}>{SUB_STATUS[s.status] || dash(s.status)}</td>
                  <td style={td}>{formatDate(s.starts_at)}</td>
                  <td style={td}>{formatDate(s.expires_at)}</td>
                  <td style={td}>{s.billing_period === 'yearly' ? 'سالانه' : s.billing_period === 'monthly' ? 'ماهانه' : dash(s.billing_period)}</td>
                  <td style={td}><Modules modules={s.modules} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}

      {subscription.orders?.length ? (
        <div style={{ overflowX: 'auto', marginTop: subscription.subscriptions?.length ? 12 : 0 }}>
          <table style={tableStyle}>
            <thead><tr><th style={th}>سفارش</th><th style={th}>وضعیت</th><th style={th}>مبلغ</th><th style={th}>پلن / اشتراک</th><th style={th}>ماژول‌ها</th><th style={th}>تاریخ</th></tr></thead>
            <tbody>
              {subscription.orders.map((o) => (
                <tr key={o.id}>
                  <td style={td} dir="ltr">{o.order_number}</td>
                  <td style={td}>{ORDER_STATUS[o.status] || dash(o.status)}</td>
                  <td style={td}>{faMoney(o.amount)}</td>
                  <td style={td}>{o.subscription_title || o.package_name || '—'}{o.subscription_expires_at ? <div style={{ color: '#64748b', fontSize: 11.5 }}>انقضا: {formatDate(o.subscription_expires_at)}</div> : null}</td>
                  <td style={td}><Modules modules={o.modules} /></td>
                  <td style={td}>{formatDate(o.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 12.5, color: '#334155', marginTop: 8 }}>جمع سفارش‌های پرداخت‌شده: <b>{faMoney(subscription.paid_orders_total)}</b> | ماژول‌های یکتای خریداری‌شده: <b>{faNum(subscription.purchased_modules_count)}</b></div>
        </div>
      ) : null}
    </div>
  );
}

function PersonLine({ p }) {
  if (!p) return <span style={{ color: '#64748b', fontSize: 13 }}>ثبت نشده است.</span>;
  return (
    <span style={{ fontSize: 13, color: '#1e293b' }}>
      <b>{p.full_name || '—'}</b> | موبایل: <span dir="ltr">{p.phone || '—'}</span>
      {p.referral_code ? <> | کد معرف: <code dir="ltr">{p.referral_code}</code></> : null}
      {p.company?.name ? <> | شرکت: {p.company.name}</> : null}
    </span>
  );
}

export function AgentFullProfileModal({ userId, title, onClose }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [profile, setProfile] = useState(null);
  const [showCard, setShowCard] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      setLoading(true); setError(''); setShowCard(false);
      try {
        const res = await api(`/admin/affiliates/${userId}/full-profile`);
        if (!alive) return;
        setProfile(res.profile || null);
      } catch (err) {
        if (alive) setError(err?.message || 'دریافت پرونده کامل انجام نشد.');
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [userId]);

  const u = profile?.user || {};
  const company = profile?.company || null;
  const applications = profile?.applications || [];
  const latestApp = applications[0] || null;
  const refs = profile?.cooperation_referrals || [];
  const subs = profile?.direct_subordinates || [];
  const sales = profile?.affiliate_sales || [];
  const counts = profile?.counts || {};
  const nationalCode = latestApp?.national_code || u.national_code || '';
  const hasCard = Boolean(latestApp?.has_national_id_card || u.has_national_id_card);

  return (
    <div style={wrap} onClick={onClose}>
      <div style={box} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'flex-start', flexWrap: 'wrap' }}>
          <div>
            <div style={{ fontSize: 17, fontWeight: 800, color: '#1e293b' }}>پرونده کامل نماینده</div>
            <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>{title || u.full_name || 'نماینده'} — همه اطلاعات ثبتی، اشتراک، ریفرال همکاری و فروش نمایندگی در یک جا</div>
          </div>
          <button style={btn} onClick={onClose}><X size={15} /> بستن</button>
        </div>

        {loading ? (
          <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}><RefreshCw size={16} style={{ verticalAlign: 'middle', marginLeft: 6 }} /> در حال بارگذاری پرونده…</div>
        ) : error ? (
          <div style={{ marginTop: 14, background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca', borderRadius: 10, padding: '10px 12px', display: 'flex', gap: 8, alignItems: 'center' }}><AlertCircle size={16} /> {error}</div>
        ) : profile ? (
          <div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 8, marginTop: 14 }}>
              {[
                ['درخواست‌ها', counts.applications], ['ریفرال همکاری', counts.cooperation_referrals],
                ['خریدکرده از ریفرال', counts.cooperation_purchased], ['فروش نمایندگی', counts.affiliate_sales],
                ['مشتری تاییدشده', counts.distinct_verified_customers], ['اشتراک‌ها', counts.subscriptions],
                ['سفارش پرداخت‌شده', counts.paid_orders], ['ماژول خریداری‌شده', counts.purchased_modules],
              ].map(([label, value]) => (
                <div key={label} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '8px 10px', background: '#f8fafc' }}>
                  <div style={{ fontSize: 11.5, color: '#64748b' }}>{label}</div>
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b' }}>{faNum(value || 0)}</div>
                </div>
              ))}
            </div>

            <div style={section}>
              <div style={sectionTitle}><FileText size={17} color="#0284c7" /> مشخصات نماینده و فرم درخواست</div>
              <div style={grid}>
                <Field label="نام و نام خانوادگی">{u.full_name}</Field>
                <Field label="موبایل" ltr>{u.phone}</Field>
                <Field label="ایمیل" ltr>{u.email}</Field>
                <Field label="سمت شغلی">{u.job_title}</Field>
                <Field label="کد ملی (پروفایل)" ltr>{u.national_code}</Field>
                <Field label="وضعیت نمایندگی">{ROLE_LABELS[u.effective_role] || ROLE_LABELS[u.affiliate_role] || dash(u.effective_role || u.affiliate_role)}</Field>
                <Field label="کد معرف" ltr>{u.referral_code}</Field>
                <Field label="شهر نمایندگی">{latestApp?.city || u.affiliate_city}</Field>
                <Field label="حوزه فعالیت">{latestApp?.activity_field || u.affiliate_activity}</Field>
                <Field label="تاریخ عضویت">{formatDate(u.created_at)}</Field>
                <Field label="تاریخ تایید نمایندگی">{formatDate(u.affiliate_approved_at)}</Field>
                <Field label="معرف این کاربر">{u.referred_by ? `کاربر #${faNum(u.referred_by)}` : '—'}</Field>
              </div>
              <div style={{ fontSize: 13, color: '#334155', marginTop: 10, lineHeight: 1.9 }}>
                <IdCard size={15} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                کد ملی تایپیِ فرم: <span dir="ltr"><b>{nationalCode || '—'}</b></span>
                {' | '}عکس کارت ملی: <b>{hasCard ? 'ثبت شده' : 'ثبت نشده'}</b>
                {hasCard && latestApp ? (
                  <>
                    {' '}<button style={{ ...btn, padding: '4px 10px', fontSize: 12 }} onClick={() => setShowCard((v) => !v)}>{showCard ? 'پنهان‌کردن عکس' : 'مشاهده عکس کارت ملی'}</button>
                    {showCard ? <div style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: 10, marginTop: 8, background: '#f8fafc' }}><img src={`/api/admin/requests/${latestApp.id}/national-id-card`} alt="عکس کارت ملی نماینده" style={{ maxWidth: '100%', maxHeight: 420, borderRadius: 8, display: 'block' }} /></div> : null}
                  </>
                ) : null}
              </div>
              {profile.parent_manager ? <div style={{ fontSize: 13, marginTop: 8 }}><Crown size={15} style={{ verticalAlign: 'middle', marginLeft: 4 }} color="#7c3aed" /> مدیر فروش بالاتر: <PersonLine p={profile.parent_manager} /></div> : null}
              {applications.length ? (
                <div style={{ overflowX: 'auto', marginTop: 10 }}>
                  <table style={tableStyle}>
                    <thead><tr><th style={th}>فرم درخواست‌ها</th><th style={th}>وضعیت</th><th style={th}>کد ملی فرم</th><th style={th}>شهر / حوزه</th><th style={th}>تاریخ ثبت</th><th style={th}>تاریخ بررسی</th></tr></thead>
                    <tbody>
                      {applications.map((a) => (
                        <tr key={a.id}>
                          <td style={td}>{a.request_type === 'BECOME_AGENT' ? 'درخواست نمایندگی' : a.request_type === 'UPGRADE_TO_MANAGER' ? 'ارتقا به مدیر فروش' : dash(a.request_type || a.type)}<div style={{ color: '#64748b', fontSize: 11.5 }}>{a.description || ''}</div></td>
                          <td style={td}>{a.status === 'approved' ? 'تایید شده' : a.status === 'rejected' ? 'رد شده' : 'در انتظار بررسی'}</td>
                          <td style={td} dir="ltr">{a.national_code || '—'}</td>
                          <td style={td}>{dash(a.city)} | {dash(a.activity_field)}</td>
                          <td style={td}>{formatDate(a.created_at)}</td>
                          <td style={td}>{formatDate(a.reviewed_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 8 }}>فرم درخواستی برای این کاربر ثبت نشده است.</div>}
            </div>

            <div style={section}>
              <div style={sectionTitle}><Building2 size={17} color="#0284c7" /> شرکت نماینده</div>
              {company ? (
                <div style={grid}>
                  <Field label="نام شرکت">{company.name}</Field>
                  <Field label="صنعت">{company.industry}</Field>
                  <Field label="تعداد پرسنل">{company.employee_count !== null && company.employee_count !== undefined ? faNum(company.employee_count) : '—'}</Field>
                  <Field label="شناسه ملی شرکت" ltr>{company.national_id}</Field>
                  <Field label="شماره ثبت" ltr>{company.registration_number}</Field>
                  <Field label="کد اقتصادی" ltr>{company.economic_code}</Field>
                  <Field label="کد پستی" ltr>{company.postal_code}</Field>
                  <Field label="استان / شهر">{[company.province, company.city].filter(Boolean).join(' / ') || '—'}</Field>
                  <Field label="تلفن شرکت" ltr>{company.phone}</Field>
                  <Field label="زیردامنه" ltr>{company.subdomain}</Field>
                  <Field label="وضعیت ERP">{company.erp_status === 'active' ? 'فعال' : dash(company.erp_status)}</Field>
                  <Field label="آدرس شرکت">{company.address}</Field>
                </div>
              ) : <div style={{ fontSize: 13, color: '#64748b' }}>شرکت/پروفایل سازمانی برای نماینده ثبت نشده است.</div>}
            </div>

            <div style={section}>
              <div style={sectionTitle}><CreditCard size={17} color="#0284c7" /> اشتراک کارویتا و ماژول‌های خریداری‌شده نماینده</div>
              <SubscriptionBlock subscription={profile.subscription} emptyText="نماینده هنوز اشتراک یا سفارشی در سیستم ندارد." />
            </div>

            <div style={section}>
              <div style={sectionTitle}><Users size={17} color="#0284c7" /> زیرمجموعه‌های ریفرال همکاری ({faNum(refs.length)})</div>
              {refs.length ? refs.map((r) => (
                <div key={r.id} style={{ border: '1px solid #e2e8f0', borderRadius: 10, padding: '10px 12px', marginTop: 8, background: '#f8fafc' }}>
                  <PersonLine p={r} />
                  <div style={{ fontSize: 12.5, color: '#475569', marginTop: 4 }}>عضویت: {formatDate(r.created_at)} | اشتراک: {faNum(r.subscription_summary?.subscriptions_count || 0)} | خرید پرداخت‌شده: {faNum(r.subscription_summary?.paid_orders_count || 0)} ({faMoney(r.subscription_summary?.paid_orders_total || 0)}) | ماژول یکتا: {faNum(r.subscription_summary?.purchased_modules_count || 0)}</div>
                  <div style={{ marginTop: 8 }}><SubscriptionBlock subscription={{ subscriptions: r.subscriptions, orders: r.orders, paid_orders_total: r.subscription_summary?.paid_orders_total || 0, purchased_modules_count: r.subscription_summary?.purchased_modules_count || 0 }} emptyText="این کاربر هنوز خرید یا اشتراکی ندارد." /></div>
                </div>
              )) : <div style={{ fontSize: 13, color: '#64748b' }}>کاربری با کد معرف این نماینده ثبت نشده است.</div>}
            </div>

            <div style={section}>
              <div style={sectionTitle}><ShoppingBag size={17} color="#0284c7" /> سوابق فروش نمایندگی ثبت‌شده ({faNum(sales.length)})</div>
              {sales.length ? (
                <div style={{ overflowX: 'auto' }}>
                  <table style={tableStyle}>
                    <thead><tr><th style={th}>مشتری</th><th style={th}>موبایل</th><th style={th}>محصول</th><th style={th}>مبلغ</th><th style={th}>فاکتور</th><th style={th}>وضعیت</th><th style={th}>تاریخ</th></tr></thead>
                    <tbody>
                      {sales.map((s) => (
                        <tr key={s.id}>
                          <td style={td}>{s.customer_name}</td>
                          <td style={td} dir="ltr">{s.customer_phone || s.customer_mobile}</td>
                          <td style={td}>{s.product_name}</td>
                          <td style={td}>{faMoney(s.sale_amount ?? s.invoice_amount)}</td>
                          <td style={td} dir="ltr">{s.invoice_ref || s.invoice_number || '—'}</td>
                          <td style={td}>{SALE_STATUS[s.status] || dash(s.status)}</td>
                          <td style={td}>{formatDate(s.created_at)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : <div style={{ fontSize: 13, color: '#64748b' }}>فروشی توسط نماینده ثبت نشده است.</div>}
              {subs.length ? (
                <div style={{ marginTop: 12, fontSize: 13, color: '#334155' }}>
                  <b>نمایندگان مستقیم زیرمجموعه:</b> {subs.map((x) => x.full_name || `کاربر #${x.id}`).join('، ')}
                </div>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export default AgentFullProfileModal;
