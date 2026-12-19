import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { RefreshCw, CheckCircle2, XCircle, Wallet, Settings, Users, BarChart3, Search } from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => Number(n || 0).toLocaleString('fa-IR');
const faMoney = (n) => `${faNum(n)} تومان`;

const card = {
  background: 'var(--bg-surface-elevated)',
  color: 'var(--text-main)',
  border: '1px solid var(--border-color)',
  borderRadius: 14,
  padding: '18px 20px',
  boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
};
const tableStyle = { width: '100%', borderCollapse: 'collapse', fontSize: 13 };
const th = { textAlign: 'right', padding: '8px 10px', background: 'var(--bg-surface-subtle)', color: 'var(--text-secondary)', fontWeight: 700, borderBottom: '1px solid var(--border-color)', whiteSpace: 'nowrap' };
const td = { padding: '8px 10px', borderBottom: '1px solid var(--border-color)', color: 'var(--text-body)' };
const inputStyle = { width: '100%', color: 'var(--text-main)', background: 'var(--bg-surface-elevated)', border: '1px solid var(--border-color)', borderRadius: 10, padding: '9px 12px', fontSize: 13.5, fontFamily: 'inherit', boxSizing: 'border-box' };
const btnPrimary = { background: '#0284c7', color: '#fff', border: 'none', borderRadius: 10, padding: '8px 16px', fontSize: 13, fontWeight: 700, cursor: 'pointer' };
const btnSuccess = { ...btnPrimary, background: '#16a34a' };
const btnDanger = { ...btnPrimary, background: '#dc2626' };
const btnGhost = { background: 'transparent', color: 'var(--text-body)', border: '1px solid var(--border-color)', borderRadius: 10, padding: '7px 14px', fontSize: 13, cursor: 'pointer' };
const badgeStyle = { display: 'inline-flex', alignItems: 'center', padding: '4px 10px', borderRadius: 999, fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap' };

const STATUS = {
  pending: { label: 'در انتظار بررسی', bg: '#fef9c3', color: '#854d0e' },
  paid: { label: 'پرداخت شد', bg: '#dcfce7', color: '#166534' },
  rejected: { label: 'رد شد', bg: '#fee2e2', color: '#991b1b' },
};

const nowJalali = () => {
  const d = new Date();
  return d.toLocaleDateString('fa-IR');
};

export function AdminPayoutsTab({ onFlash, refreshRef }) {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState('pending');
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState(null);
  const [reviewModal, setReviewModal] = useState(null);
  const [form, setForm] = useState({ tracking_code: '', admin_note: '' });
  const requestId = useRef(0);
  const currentFilter = useRef(filter);

  useLayoutEffect(() => {
    currentFilter.current = filter;
    setRows([]);
    setLoading(true);
    return () => {
      currentFilter.current = null;
      requestId.current += 1;
    };
  }, [filter]);

  const load = useCallback(async (status) => {
    if (status !== currentFilter.current) return;
    const id = ++requestId.current;
    setLoading(true);
    try {
      const q = status && status !== 'all' ? `?status=${status}` : '';
      const res = await api(`/admin/payouts${q}`);
      if (id === requestId.current) setRows(res.payouts || []);
    } catch (e) {
      if (id === requestId.current) onFlash?.('error', e.message || 'خطا در دریافت درخواست‌های تسویه');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [onFlash]);

  React.useImperativeHandle(refreshRef, () => () => load(filter), [load, filter]);
  useEffect(() => { load(filter); }, [filter, load]);

  const openReview = (row) => {
    setReviewModal(row);
    setForm({ tracking_code: '', admin_note: '' });
  };

  const submitReview = async (status) => {
    if (!reviewModal) return;
    if (status === 'paid' && !form.tracking_code.trim()) {
      return onFlash?.('error', 'برای ثبت پرداخت، کد رهگیری بانکی الزامی است.');
    }
    if (status === 'rejected' && !form.admin_note.trim()) {
      return onFlash?.('error', 'برای رد درخواست، دلیل رد را وارد کنید.');
    }
    setBusyId(reviewModal.id);
    try {
      const res = await api(`/admin/payouts/${reviewModal.id}/review`, {
        method: 'PATCH',
        body: { status, tracking_code: form.tracking_code.trim(), admin_note: form.admin_note.trim() },
      });
      onFlash?.('success', res.message || 'ثبت شد.');
      setReviewModal(null);
      if (currentFilter.current !== null) load(currentFilter.current);
    } catch (e) {
      onFlash?.('error', e.message || 'ثبت بررسی انجام نشد');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div style={card}>
      <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        {['pending', 'paid', 'rejected', 'all'].map((s) => (
          <button key={s} onClick={() => setFilter(s)} className="affiliate-console-pill" data-active={filter === s} aria-pressed={filter === s}>
            {s === 'all' ? 'همه' : STATUS[s].label}
          </button>
        ))}
        <button style={btnGhost} onClick={() => load(filter)}><RefreshCw size={13} /> بروزرسانی</button>
      </div>

      {loading ? (
        <p style={{ color: 'var(--text-secondary)' }}>در حال دریافت…</p>
      ) : rows.length === 0 ? (
        <p style={{ color: 'var(--text-secondary)' }}>درخواستی با این وضعیت وجود ندارد.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={th}>#</th>
                <th style={th}>متقاضی</th>
                <th style={th}>مبلغ</th>
                <th style={th}>شبا / کارت</th>
                <th style={th}>صاحب حساب</th>
                <th style={th}>تاریخ</th>
                <th style={th}>وضعیت</th>
                <th style={th}>کد رهگیری</th>
                <th style={th}>اقدام</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const st = STATUS[r.status] || STATUS.pending;
                return (
                  <tr key={r.id}>
                    <td style={td}>{faNum(r.id)}</td>
                    <td style={td}>{r.user?.full_name || r.user_name || '—'}<div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }} dir="ltr">{r.user?.mobile || r.user_mobile || ''}</div></td>
                    <td style={{ ...td, fontWeight: 700 }}>{faMoney(r.amount)}</td>
                    <td style={{ ...td, direction: 'ltr', textAlign: 'right', fontSize: 12 }}>
                      {r.iban || '—'}{r.card_number ? <div style={{ color: 'var(--text-secondary)' }}>{r.card_number}</div> : null}
                    </td>
                    <td style={td}>{r.account_holder_name || '—'}</td>
                    <td style={td}>{r.created_at ? new Date(r.created_at).toLocaleDateString('fa-IR') : '—'}</td>
                    <td style={td}><span style={{ ...badgeStyle, background: st.bg, color: st.color }}>{st.label}</span></td>
                    <td style={{ ...td, direction: 'ltr', textAlign: 'right' }}>{r.tracking_code || '—'}</td>
                    <td style={td}>
                      {r.status === 'pending' ? (
                        <button style={btnPrimary} onClick={() => openReview(r)}>بررسی</button>
                      ) : (
                        <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{r.admin_note || '—'}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {reviewModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }} onClick={() => setReviewModal(null)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: 'var(--bg-surface-elevated)', borderRadius: 14, padding: 20, maxWidth: 480, width: '90%' }}>
            <h3 style={{ margin: '0 0 10px', fontSize: 16 }}>بررسی درخواست تسویه #{faNum(reviewModal.id)}</h3>
            <div style={{ fontSize: 13, color: 'var(--text-secondary)', marginBottom: 12, lineHeight: 2 }}>
              متقاضی: <b>{reviewModal.user?.full_name || reviewModal.user_name || '—'}</b><br />
              مبلغ: <b>{faMoney(reviewModal.amount)}</b><br />
              شبا: <span dir="ltr">{reviewModal.iban}</span><br />
              صاحب حساب: {reviewModal.account_holder_name}
            </div>
            <div style={{ marginBottom: 10 }}>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>کد رهگیری بانکی (برای پرداخت الزامی)</label>
              <input style={inputStyle} value={form.tracking_code} onChange={(e) => setForm({ ...form, tracking_code: e.target.value })} dir="ltr" placeholder="واریز بانکی را انجام دهید، سپس کد رهگیری" />
            </div>
            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 12, color: 'var(--text-secondary)' }}>یادداشت ادمین / دلیل رد</label>
              <textarea style={{ ...inputStyle, minHeight: 60 }} value={form.admin_note} onChange={(e) => setForm({ ...form, admin_note: e.target.value })} />
            </div>
            <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', flexWrap: 'wrap' }}>
              <button style={btnGhost} onClick={() => setReviewModal(null)}>انصراف</button>
              <button style={btnDanger} disabled={busyId === reviewModal.id} onClick={() => submitReview('rejected')}><XCircle size={14} /> رد درخواست</button>
              <button style={btnSuccess} disabled={busyId === reviewModal.id} onClick={() => submitReview('paid')}><CheckCircle2 size={14} /> ثبت پرداخت</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function CommissionSettingsTab({ onFlash, refreshRef }) {
  const [settings, setSettings] = useState(null);
  const [form, setForm] = useState({ agent_commission_rate: '', manager_commission_rate: '', team_incentive_rate: 0, min_withdrawal_amount: '' });
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('/admin/commission-settings');
      const c = res.commission || {};
      setSettings(c);
      setForm({
        agent_commission_rate: c.agent_commission_rate ?? '',
        manager_commission_rate: c.manager_commission_rate ?? '',
        team_incentive_rate: c.team_incentive_rate ?? 0,
        min_withdrawal_amount: c.min_withdrawal_amount ?? '',
      });
    } catch (e) {
      onFlash?.('error', e.message || 'خطا در دریافت تنظیمات');
    } finally {
      setLoading(false);
    }
  }, [onFlash]);

  React.useImperativeHandle(refreshRef, () => load, [load]);
  useEffect(() => { load(); }, [load]);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api('/admin/commission-settings', {
        method: 'PUT',
        body: {
          agent_commission_rate: Number(form.agent_commission_rate),
          manager_commission_rate: Number(form.manager_commission_rate),
          team_incentive_rate: Number(form.team_incentive_rate),
          min_withdrawal_amount: Number(form.min_withdrawal_amount),
        },
      });
      onFlash?.('success', res.message || 'ذخیره شد.');
      setSettings(res.commission);
    } catch (e2) {
      onFlash?.('error', e2.message || 'ذخیره تنظیمات انجام نشد');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <Settings size={20} color="#0284c7" />
        <h3 style={{ margin: 0, fontSize: 15 }}>تنظیمات نرخ پورسانت و برداشت</h3>
      </div>
      {loading ? <p style={{ color: 'var(--text-secondary)' }}>در حال دریافت…</p> : (
        <form onSubmit={save} style={{ display: 'grid', gap: 12, maxWidth: 420 }}>
          <div>
            <label style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>درصد پورسانت نماینده ساده (٪)</label>
            <input type="number" step="0.01" min="0" max="100" style={inputStyle} value={form.agent_commission_rate} onChange={(e) => setForm({ ...form, agent_commission_rate: e.target.value })} required />
          </div>
          <div>
            <label style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>درصد پورسانت مدیر فروش از فروش زیرمجموعه (٪)</label>
            <input type="number" step="0.01" min="0" max="100" style={inputStyle} value={form.manager_commission_rate} onChange={(e) => setForm({ ...form, manager_commission_rate: e.target.value })} required />
          </div>
          <div>
            <label style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>پاداش تیمی افزوده به پورسانت نماینده زیرمجموعه (٪)</label>
            <input type="number" step="0.01" min="0" max="100" style={inputStyle} value={form.team_incentive_rate} onChange={(e) => setForm({ ...form, team_incentive_rate: e.target.value })} required />
          </div>
          <div>
            <label style={{ fontSize: 12.5, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>حداقل مبلغ درخواست تسویه (تومان)</label>
            <input type="number" min="0" style={inputStyle} value={form.min_withdrawal_amount} onChange={(e) => setForm({ ...form, min_withdrawal_amount: e.target.value })} required />
          </div>
          <button type="submit" style={btnPrimary} disabled={saving}>{saving ? 'در حال ذخیره…' : 'ذخیره تنظیمات'}</button>
          {settings?.updated_at ? <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>آخرین بروزرسانی: {new Date(settings.updated_at).toLocaleString('fa-IR')}</div> : null}
        </form>
      )}
    </div>
  );
}

export function AssignManagerTab({ onFlash, refreshRef }) {
  const [rows, setRows] = useState([]);
  const [managers, setManagers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [savingId, setSavingId] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [agentsRes, managersRes] = await Promise.all([
        api('/admin/affiliates/directory?role=agent'),
        api('/admin/affiliates/directory?role=manager'),
      ]);
      setRows(Array.isArray(agentsRes.rows) ? agentsRes.rows : []);
      setManagers(Array.isArray(managersRes.rows) ? managersRes.rows : []);
    } catch (e) {
      onFlash?.('error', e.message || 'خطا در دریافت فهرست نمایندگان');
    } finally {
      setLoading(false);
    }
  }, [onFlash]);

  React.useImperativeHandle(refreshRef, () => load, [load]);
  useEffect(() => { load(); }, [load]);

  const assign = async (agentId, managerId) => {
    setSavingId(agentId);
    try {
      const res = await api('/affiliate/manager/assign', {
        method: 'POST',
        body: { agent_id: agentId, manager_id: managerId ? Number(managerId) : null },
      });
      onFlash?.('success', res.message || 'اتصال مدیر فروش انجام شد.');
      load();
    } catch (e) {
      onFlash?.('error', e.message || 'اتصال انجام نشد');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div style={card}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <Users size={20} color="#0284c7" />
        <h3 style={{ margin: 0, fontSize: 15 }}>تخصیص مدیر فروش بالاسری به نمایندگان</h3>
      </div>
      {loading ? <p style={{ color: 'var(--text-secondary)' }}>در حال دریافت…</p> : rows.length === 0 ? <p style={{ color: 'var(--text-secondary)' }}>نماینده‌ای یافت نشد.</p> : (
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead><tr><th style={th}>نماینده</th><th style={th}>موبایل</th><th style={th}>نقش</th><th style={th}>مدیر فروش بالاسری</th></tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={td}>{r.full_name || `کاربر #${r.id}`}</td>
                  <td style={{ ...td, direction: 'ltr', textAlign: 'right' }}>{r.mobile || '—'}</td>
                  <td style={td}>{r.affiliate_role || r.effective_role || '—'}</td>
                  <td style={td}>
                    <select
                      style={{ ...inputStyle, maxWidth: 260 }}
                      value={r.parent_manager_id || ''}
                      disabled={savingId === r.id}
                      onChange={(e) => assign(r.id, e.target.value)}
                    >
                      <option value="">بدون مدیر</option>
                      {managers.filter((m) => m.id !== r.id).map((m) => (
                        <option key={m.id} value={m.id}>{m.full_name || `مدیر #${m.id}`}</option>
                      ))}
                    </select>
                    {savingId === r.id ? <span style={{ fontSize: 12, color: 'var(--text-secondary)', marginRight: 8 }}>در حال ذخیره…</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const ROLE_LABELS = {
  agent: 'نماینده فروش',
  manager: 'مدیر فروش',
  pending_agent: 'در انتظار تایید',
  user: 'کاربر عادی',
  admin: 'مدیر سیستم',
};

export function AdminFinanceReportTab({ onFlash, refreshRef }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    setLoading(true);
    try {
      const res = await api('/admin/finance-report');
      if (id === requestId.current) setData(res || null);
    } catch (e) {
      if (id === requestId.current) onFlash?.('error', e.message || 'دریافت گزارش مالی انجام نشد.');
    } finally {
      if (id === requestId.current) setLoading(false);
    }
  }, [onFlash]);

  React.useImperativeHandle(refreshRef, () => load, [load]);
  useEffect(() => { load(); }, [load]);

  const summary = data?.summary || {};
  const allRows = Array.isArray(data?.rows) ? data.rows : [];
  const q = search.trim().toLowerCase();
  const rows = q
    ? allRows.filter((r) =>
        [r.full_name, r.mobile, r.sales_manager_code, r.effective_role, ROLE_LABELS[r.effective_role]]
          .filter(Boolean)
          .join(' ')
          .toLowerCase()
          .includes(q)
      )
    : allRows;

  const statCards = [
    { label: 'پورسانت مستقیم نمایندگی', value: faMoney(summary.direct_commission_total || 0), color: '#166534' },
    { label: 'پورسانت تیمی مدیران فروش', value: faMoney(summary.team_commission_total || 0), color: '#6d28d9' },
    { label: 'کل برگشت پورسانت', value: faMoney((summary.direct_reversal_total || 0) + (summary.team_reversal_total || 0)), color: '#b91c1c' },
    { label: 'کل درآمد کسب‌شده', value: faMoney(summary.total_earned || 0), color: '#0369a1' },
    { label: 'تسویه پرداخت‌شده', value: faMoney(summary.total_withdrawn || 0), color: '#15803d' },
    { label: 'در انتظار دوره ۱۴ روزه', value: faMoney(summary.pending_balance || 0), color: '#b45309' },
    { label: 'موجودی قابل برداشت (مجموع)', value: faMoney(summary.available_balance || 0), color: '#0f766e' },
    { label: 'در انتظار بررسی تسویه', value: `${faMoney(summary.pending_payouts_amount || 0)} (${faNum(summary.pending_payouts_count || 0)} درخواست)`, color: '#7c3aed' },
  ];

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
            <BarChart3 size={20} color="#0284c7" />
            <div>
              <h3 style={{ margin: 0, fontSize: 15 }}>گزارش مالی و تسویه نمایندگان</h3>
              <div style={{ fontSize: 12, color: 'var(--text-secondary)', marginTop: 3 }}>
                تفکیک پورسانت فروش مستقیم نمایندگی از پورسانت تیمی مدیران فروش و وضعیت تسویه‌ها
              </div>
            </div>
          </div>
          <button type="button" style={btnGhost} onClick={load} disabled={loading}>
            <RefreshCw size={13} style={{ verticalAlign: 'middle', marginLeft: 4 }} /> بروزرسانی
          </button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 10 }}>
          {statCards.map((item) => (
            <div key={item.label} style={{ border: '1px solid var(--border-color)', borderRadius: 12, padding: '10px 12px', background: 'var(--bg-surface-subtle)' }}>
              <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 5 }}>{item.label}</div>
              <div style={{ fontSize: 13.5, fontWeight: 800, color: item.color }}>{item.value}</div>
            </div>
          ))}
        </div>
      </div>

      <div style={card}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12, flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 240px', maxWidth: 340 }}>
            <Search size={15} style={{ position: 'absolute', top: '50%', right: 10, transform: 'translateY(-50%)', color: 'var(--text-secondary)' }} />
            <input
              style={{ ...inputStyle, paddingRight: 34 }}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="جست‌وجوی نام، موبایل یا کد معرف…"
              aria-label="جست‌وجو در گزارش مالی"
            />
          </div>
          <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>
            {faNum(rows.length)} کاربر از {faNum(allRows.length)}
          </span>
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-secondary)' }}>در حال دریافت گزارش مالی…</p>
        ) : rows.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>داده‌ای برای نمایش وجود ندارد.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={tableStyle}>
              <thead>
                <tr>
                  <th style={th}>کاربر</th>
                  <th style={th}>نقش</th>
                  <th style={th}>پورسانت مستقیم</th>
                  <th style={th}>پورسانت تیمی</th>
                  <th style={th}>برگشت پورسانت</th>
                  <th style={th}>کل درآمد</th>
                  <th style={th}>قابل برداشت</th>
                  <th style={th}>در انتظار دوره</th>
                  <th style={th}>تسویه / در انتظار</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.user_id}>
                    <td style={td}>
                      <div style={{ fontWeight: 700 }}>{r.full_name || `کاربر #${r.user_id}`}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)', direction: 'ltr', textAlign: 'right' }}>{r.mobile || '—'}</div>
                      {r.sales_manager_code ? <div style={{ fontSize: 11, color: 'var(--text-secondary)' }}>کد مدیر: <span dir="ltr">{r.sales_manager_code}</span></div> : null}
                    </td>
                    <td style={td}>{ROLE_LABELS[r.effective_role] || r.effective_role || '—'}</td>
                    <td style={{ ...td, color: '#166534', fontWeight: 600 }}>{faMoney(r.direct_commission_total)}</td>
                    <td style={{ ...td, color: '#6d28d9', fontWeight: 600 }}>{faMoney(r.team_commission_total)}</td>
                    <td style={{ ...td, color: (r.direct_reversal_total + r.team_reversal_total) > 0 ? '#b91c1c' : 'var(--text-secondary)' }}>
                      {r.direct_reversal_total + r.team_reversal_total > 0
                        ? `مستقیم ${faMoney(r.direct_reversal_total)} / تیمی ${faMoney(r.team_reversal_total)}`
                        : '—'}
                    </td>
                    <td style={{ ...td, fontWeight: 700 }}>{faMoney(r.total_earned)}</td>
                    <td style={td}>{faMoney(r.available_balance)}</td>
                    <td style={td}>{faMoney(r.pending_balance)}</td>
                    <td style={td}>
                      <div>تسویه‌شده: {faMoney(r.total_withdrawn)}</div>
                      <div style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
                        {r.pending_payouts_count > 0
                          ? `در انتظار: ${faMoney(r.pending_payouts_amount)} (${faNum(r.pending_payouts_count)})`
                          : `پرداخت‌شده: ${faNum(r.paid_payouts_count)} درخواست`}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
