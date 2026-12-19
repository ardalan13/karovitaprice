import React, { useEffect, useMemo, useState } from 'react';
import {
  X, User, Building2, BadgeCheck, Users, Search, Gift, AlertCircle, ChevronDown,
  ChevronUp, Package, ShoppingBag, RefreshCw,
} from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

const money = (n) => `${faNum(n)} تومان`;

const formatDate = (value) => {
  if (!value) return '—';
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString('fa-IR');
};

/** مقادیر هویتی/عددی (کد ملی، شناسه ملی، موبایل…) بدون جداکننده و به صورت رشته ساده */
const plain = (v) => (v === null || v === undefined || v === '' ? '—' : String(v));

const ORDER_STATUS = { paid: 'پرداخت‌شده', pending: 'در انتظار پرداخت', failed: 'ناموفق', cancelled: 'لغو شده' };
const SALE_STATUS = { verified: 'تاییدشده', pending: 'در انتظار بررسی', rejected: 'ردشده' };
const SUB_STATUS = { active: 'فعال', expired: 'منقضی', cancelled: 'لغو شده' };

const statusLabel = (status, map) => map[status] || status || '—';

const chip = (text, bg, fg) => (
  <span style={{ display: 'inline-block', background: bg, color: fg, borderRadius: 999, padding: '2px 10px', fontSize: 11.5, fontWeight: 700 }}>
    {text}
  </span>
);

const subStatusChip = (s) => {
  if (s.status === 'active') return chip('فعال', '#dcfce7', '#166534');
  if (s.status === 'expired') return chip('منقضی', '#fee2e2', '#991b1b');
  if (s.status === 'cancelled') return chip('لغو شده', '#f1f5f9', '#64748b');
  return chip(plain(s.status), '#f1f5f9', '#64748b');
};

const sectionTitle = (icon, text) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 800, color: '#1e293b', fontSize: 14, margin: '18px 0 10px' }}>
    {icon}
    <span>{text}</span>
  </div>
);

const infoRow = (label, value, hint) => (
  <div key={label} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, padding: '7px 0', borderBottom: '1px dashed #e2e8f0', fontSize: 13 }}>
    <span style={{ color: '#64748b', flexShrink: 0 }}>{label}</span>
    <span style={{ color: '#0f172a', fontWeight: 600, textAlign: 'left', wordBreak: 'break-word' }} title={hint || undefined}>{value}</span>
  </div>
);

const statCard = (label, value, color, bg) => (
  <div key={label} style={{ flex: '1 1 130px', minWidth: 130, background: bg, border: `1px solid ${color}22`, borderRadius: 12, padding: '10px 12px' }}>
    <div style={{ fontSize: 12, color: '#64748b', marginBottom: 4 }}>{label}</div>
    <div style={{ fontSize: 16, fontWeight: 800, color }}>{value}</div>
  </div>
);

const emptyBox = (text) => (
  <div style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#64748b', background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 10, padding: '14px 16px', fontSize: 13 }}>
    <Package size={16} />
    <span>{text}</span>
  </div>
);

function CustomerCard({ customer }) {
  const [open, setOpen] = useState(true);
  const subsCount = customer.subscriptions.length;
  const purchasesCount = customer.purchases.length;

  return (
    <div style={{ border: '1px solid #e2e8f0', borderRadius: 12, marginBottom: 10, overflow: 'hidden', background: '#fff' }}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        style={{
          width: '100%', display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
          background: '#f8fafc', border: 'none', cursor: 'pointer', textAlign: 'right', fontFamily: 'inherit',
        }}
      >
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontWeight: 800, color: '#1e293b', fontSize: 13.5 }}>{customer.name || 'مشتری بدون نام'}</span>
            <span dir="ltr" style={{ fontSize: 12.5, color: '#475569' }}>{plain(customer.mobile)}</span>
            {customer.is_platform_user ? chip('کاربر پلتفرم', '#e0f2fe', '#0369a1') : chip('مشتری دستی', '#fef3c7', '#92400e')}
          </div>
          <div style={{ fontSize: 12, color: '#64748b', marginTop: 3, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span>عضویت: {formatDate(customer.registered_at)}</span>
            <span>اشتراک‌ها: {faNum(subsCount)}</span>
            <span>خریدها: {faNum(purchasesCount)}</span>
            <span style={{ color: '#166534' }}>پرداخت‌شده: {money(customer.total_paid_amount)}</span>
          </div>
        </div>
        {open ? <ChevronUp size={16} color="#64748b" /> : <ChevronDown size={16} color="#64748b" />}
      </button>

      {open && (
        <div style={{ padding: '10px 14px 14px' }}>
          <div style={{ fontSize: 12.5, fontWeight: 800, color: '#334155', margin: '4px 0 8px' }}>اشتراک‌ها و دوره‌های خرید</div>
          {subsCount === 0 ? (
            emptyBox('این مشتری هنوز اشتراکی ندارد.')
          ) : (
            customer.subscriptions.map((s) => (
              <div key={`sub-${s.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', border: '1px solid #f1f5f9', borderRadius: 10, marginBottom: 6, fontSize: 12.5 }}>
                <Gift size={14} color={s.is_free ? '#b45309' : '#2563eb'} />
                <span style={{ fontWeight: 700, color: '#1e293b' }}>{s.title}</span>
                {s.is_free && chip('رایگان', '#fef3c7', '#92400e')}
                {subStatusChip(s)}
                <span style={{ color: '#64748b' }}>ثبت: {formatDate(s.created_at)}</span>
                <span style={{ color: '#64748b' }}>شروع: {formatDate(s.starts_at)}</span>
                <span style={{ color: '#64748b' }}>پایان: {formatDate(s.expires_at)}</span>
                <span style={{ color: s.is_free ? '#92400e' : '#166534', fontWeight: 700, marginRight: 'auto' }}>
                  {s.is_free ? 'رایگان (Trial)' : money(s.amount)}
                </span>
              </div>
            ))
          )}

          <div style={{ fontSize: 12.5, fontWeight: 800, color: '#334155', margin: '10px 0 8px' }}>خریدها و سفارش‌ها</div>
          {purchasesCount === 0 ? (
            emptyBox('خریدی برای این مشتری ثبت نشده است.')
          ) : (
            customer.purchases.map((p) => (
              <div key={`${p.kind}-${p.id}`} style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', padding: '8px 10px', border: '1px solid #f1f5f9', borderRadius: 10, marginBottom: 6, fontSize: 12.5 }}>
                <ShoppingBag size={14} color="#7c3aed" />
                <span style={{ fontWeight: 700, color: '#1e293b' }}>{p.title}</span>
                <span style={{ color: '#475569' }}>
                  {p.kind === 'order' ? statusLabel(p.status, ORDER_STATUS) : statusLabel(p.status, SALE_STATUS)}
                </span>
                <span style={{ color: '#64748b' }}>{formatDate(p.date)}</span>
                {p.invoice_ref ? <span dir="ltr" style={{ color: '#64748b' }}>{plain(p.invoice_ref)}</span> : null}
                <span style={{ color: '#166534', fontWeight: 700, marginRight: 'auto' }}>{money(p.amount)}</span>
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}

export function AgentFullInfoModal({ agentId, agentName, onClose }) {
  const [info, setInfo] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const load = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api(`/affiliate/manager/team/${agentId}/full-info`);
      setInfo(res?.info || null);
    } catch (err) {
      setError(err?.message || 'دریافت اطلاعات کامل نماینده انجام نشد.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [agentId]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  const customers = info?.customers || [];
  const filtered = useMemo(() => {
    const q = query.trim();
    if (!q) return customers;
    const norm = q.replace(/\D/g, '');
    return customers.filter((c) => {
      const nameHit = c.name && c.name.includes(q);
      const mobileHit = norm && String(c.mobile || '').includes(norm);
      return Boolean(nameHit || mobileHit);
    });
  }, [customers, query]);

  const agent = info?.agent || {};
  const company = info?.company || null;
  const stats = info?.stats || {};

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(4px)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 1100, padding: 14,
        direction: 'rtl',
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="اطلاعات کامل نماینده"
        onClick={(e) => e.stopPropagation()}
        style={{
          background: '#fff', borderRadius: 18, width: '100%', maxWidth: 880, maxHeight: '92vh',
          display: 'flex', flexDirection: 'column', boxShadow: '0 25px 50px -12px rgba(0,0,0,0.35)',
          border: '1px solid #e2e8f0', overflow: 'hidden', fontFamily: 'inherit',
        }}
      >
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '16px 20px', borderBottom: '1px solid #e2e8f0' }}>
          <div style={{ width: 42, height: 42, borderRadius: 12, background: '#eef2ff', color: '#4338ca', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
            <User size={22} />
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 800, color: '#1e293b' }}>اطلاعات کامل نماینده</div>
            <div style={{ fontSize: 12.5, color: '#64748b' }}>
              {info?.agent?.full_name || agentName || `نماینده #${agentId}`}
              {agent.agent_referral_code ? (
                <code dir="ltr" style={{ marginRight: 8, background: '#f1f5f9', borderRadius: 6, padding: '1px 6px' }}>{agent.agent_referral_code}</code>
              ) : null}
            </div>
          </div>
          <button type="button" aria-label="بستن" onClick={onClose} style={{ border: 'none', background: 'transparent', color: '#64748b', cursor: 'pointer', padding: 6, borderRadius: 8 }}>
            <X size={20} />
          </button>
        </div>

        {/* Body (scrolls) */}
        <div style={{ overflowY: 'auto', padding: '0 20px 20px', flex: 1 }}>
          {loading ? (
            <p style={{ padding: '30px 0', textAlign: 'center', color: '#64748b', fontSize: 13.5 }}>در حال دریافت اطلاعات…</p>
          ) : error ? (
            <div style={{ padding: '30px 0', textAlign: 'center' }}>
              <AlertCircle size={26} color="#dc2626" style={{ marginBottom: 6 }} />
              <p style={{ margin: '0 0 12px', color: '#991b1b', fontSize: 13.5 }}>{error}</p>
              <button type="button" onClick={load} style={{ border: '1px solid #cbd5e1', background: '#fff', borderRadius: 8, padding: '7px 14px', cursor: 'pointer', fontFamily: 'inherit', fontSize: 13 }}>
                <RefreshCw size={13} style={{ verticalAlign: 'middle', marginLeft: 4 }} /> تلاش دوباره
              </button>
            </div>
          ) : (
            <>
              {/* آمار خلاصه */}
              {sectionTitle(<BadgeCheck size={16} color="#059669" />, 'آمار خلاصه عملکرد')}
              <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                {statCard('کل مشتریان اضافه‌شده', faNum(stats.customers_count), '#2563eb', '#eff6ff')}
                {statCard('مشتری دارای خرید تاییدشده', faNum(stats.paying_customers_count), '#059669', '#ecfdf5')}
                {statCard('اشتراک‌ها (فعال / کل)', `${faNum(stats.subscriptions_active)} / ${faNum(stats.subscriptions_total)}`, '#7c3aed', '#f5f3ff')}
                {statCard('دوره‌های رایگان (Trial)', faNum(stats.subscriptions_trial), '#b45309', '#fffbeb')}
                {statCard('پورسانت مدیریت شما', money(stats.manager_commission_earned), '#166534', '#f0fdf4')}
                {statCard('فروش تاییدشده', money(stats.verified_sales_amount), '#0f766e', '#f0fdfa')}
              </div>

              {/* مشخصات کامل نماینده */}
              {sectionTitle(<BadgeCheck size={16} color="#2563eb" />, 'مشخصات کامل نماینده')}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0 24px', border: '1px solid #e2e8f0', borderRadius: 12, padding: '4px 16px' }}>
                <div>
                  {infoRow('نام و نام خانوادگی', plain(agent.full_name))}
                  {infoRow('موبایل', <span dir="ltr">{plain(agent.mobile)}</span>)}
                  {infoRow('ایمیل', plain(agent.email))}
                  {infoRow('کد ملی', <span dir="ltr">{plain(agent.national_code)}</span>)}
                  {infoRow('کد معرف نمایندگی', <span dir="ltr">{plain(agent.agent_referral_code)}</span>)}
                  {infoRow('کد همکاری در فروش', <span dir="ltr">{plain(agent.referral_code)}</span>)}
                  {infoRow('کد مدیر فروش', <span dir="ltr">{plain(agent.sales_manager_code)}</span>)}
                </div>
                <div>
                  {infoRow('نقش نمایندگی', plain(agent.effective_role || agent.affiliate_role))}
                  {infoRow('وضعیت فعالیت', agent.is_active === false || agent.status === 'inactive' ? 'غیرفعال' : 'فعال')}
                  {infoRow('تاریخ عضویت', formatDate(agent.created_at))}
                  {infoRow('تاریخ تایید در تیم', formatDate(agent.affiliate_approved_at))}
                  {infoRow('شهر / فعالیت', [agent.affiliate_city, agent.affiliate_activity].filter(Boolean).join(' / ') || '—')}
                  {infoRow('کارت ملی', agent.has_national_id_card ? 'ثبت شده' : 'ثبت نشده')}
                  {infoRow('مدیر فروش بالاسری', agent.parent_manager?.full_name ? `${agent.parent_manager.full_name}` : '—')}
                </div>
              </div>

              {/* اطلاعات هویتی/حقوقی شرکت */}
              {sectionTitle(<Building2 size={16} color="#7c3aed" />, 'اطلاعات هویتی / حقوقی ثبت‌شده')}
              {company ? (
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '0 24px', border: '1px solid #e2e8f0', borderRadius: 12, padding: '4px 16px' }}>
                  <div>
                    {infoRow('نام شرکت', plain(company.name))}
                    {infoRow('شناسه ملی', <span dir="ltr">{plain(company.national_id)}</span>)}
                    {infoRow('شماره ثبت', <span dir="ltr">{plain(company.registration_number)}</span>)}
                    {infoRow('کد اقتصادی', <span dir="ltr">{plain(company.economic_code)}</span>)}
                  </div>
                  <div>
                    {infoRow('تلفن شرکت', <span dir="ltr">{plain(company.phone)}</span>)}
                    {infoRow('استان / شهر', [company.province, company.city].filter(Boolean).join(' / ') || '—')}
                    {infoRow('صنعت', plain(company.industry))}
                    {infoRow('آدرس', plain(company.address))}
                  </div>
                </div>
              ) : (
                <div style={{ marginBottom: 4 }}>{emptyBox('اطلاعات شرکت/حقوقی برای این نماینده ثبت نشده است.')}</div>
              )}

              {/* مشتریان */}
              {sectionTitle(<Users size={16} color="#0891b2" />, `مشتریان این نماینده (${faNum(customers.length)})`)}
              {customers.length > 0 && (
                <div style={{ position: 'relative', marginBottom: 10 }}>
                  <Search size={15} color="#94a3b8" style={{ position: 'absolute', right: 12, top: '50%', transform: 'translateY(-50%)' }} />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="جستجوی مشتری با نام یا موبایل…"
                    style={{ width: '100%', boxSizing: 'border-box', border: '1px solid #e2e8f0', borderRadius: 10, padding: '9px 36px 9px 12px', fontSize: 13, fontFamily: 'inherit', outline: 'none' }}
                  />
                </div>
              )}
              {customers.length === 0 ? (
                emptyBox('این نماینده هنوز مشتری‌ای اضافه نکرده است.')
              ) : filtered.length === 0 ? (
                emptyBox('مشتری‌ای با این جستجو پیدا نشد.')
              ) : (
                filtered.map((c) => <CustomerCard key={c.key} customer={c} />)
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default AgentFullInfoModal;
