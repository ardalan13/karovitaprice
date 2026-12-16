import React, { useState, useEffect, useCallback } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Users,
  ShoppingBag,
  Star,
  Crown,
  Plug,
  Copy,
  FileUp,
  UserPlus,
  AlertCircle,
  BarChart3,
  IdCard,
  Eye,
  Wallet,
  Settings,
  GitBranch,
} from 'lucide-react';
import { api } from '../../services/api';
import { AgentFullProfileModal } from './AgentFullProfileModal';
import { AdminPayoutsTab, CommissionSettingsTab, AssignManagerTab } from './AdminWalletTabs';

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

const TYPE_LABELS = {
  BECOME_AGENT: 'درخواست نمایندگی',
  UPGRADE_TO_MANAGER: 'درخواست ارتقا به مدیر فروش',
};

const REQ_STATUS_BADGES = {
  pending: { label: 'در انتظار بررسی', bg: '#fef9c3', color: '#854d0e' },
  approved: { label: 'تایید شده', bg: '#dcfce7', color: '#166534' },
  rejected: { label: 'رد شده', bg: '#fee2e2', color: '#991b1b' },
};

const SALE_STATUS_BADGES = {
  pending: { label: 'در انتظار تایید', bg: '#fef9c3', color: '#854d0e' },
  verified: { label: 'خرید واقعی تایید شد', bg: '#dcfce7', color: '#166534' },
  rejected: { label: 'رد شده', bg: '#fee2e2', color: '#991b1b' },
};

const ROLE_CHIP_STYLE = {
  agent: { label: 'نماینده فروش ساده', bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' },
  manager: { label: 'مدیر فروش', bg: '#f5f3ff', color: '#6d28d9', border: '#ddd6fe' },
  pending_agent: { label: 'در انتظار تایید', bg: '#fef9c3', color: '#854d0e', border: '#fde047' },
};

const OUTCOME_BADGES = {
  approved: { label: 'تایید شده', bg: '#dcfce7', color: '#166534', border: '#bbf7d0' },
  rejected: { label: 'رد شده', bg: '#fee2e2', color: '#991b1b', border: '#fecaca' },
};

const emptyManualSale = {
  agent_id: '',
  customer_name: '',
  customer_phone: '',
  product_name: '',
  invoice_amount: '',
  invoice_ref: '',
  notes: '',
};

const emptyCsv = { csv_text: '', auto_verify: true };

/**
 * کارتابل مدیریت ماژول نمایندگی کارویتا (Admin Affiliate Console)
 * تب ۱: درخواست‌های نمایندگی | تب ۲: تایید خریدهای واقعی | تب ۳: ارتقا به مدیر فروش
 * تب ۴: ابزارها (ثبت دستی + CSV) | تب ۵: پل Odoo API
 */
export function AdminAffiliateConsole() {
  const [tab, setTab] = useState('requests');
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const [requests, setRequests] = useState([]);
  const [referrals, setReferrals] = useState([]);
  const [refStatusFilter, setRefStatusFilter] = useState('pending');

  const [rejectModal, setRejectModal] = useState({ kind: '', id: null, note: '', reasonCode: '' });
  const [rejectionReasons, setRejectionReasons] = useState([]);
  const [fullProfileFor, setFullProfileFor] = useState(null);

  const [directoryRows, setDirectoryRows] = useState([]);
  const [directorySummary, setDirectorySummary] = useState(null);
  const [dirRoleFilter, setDirRoleFilter] = useState('');
  const [dirOutcomeFilter, setDirOutcomeFilter] = useState('');
  const [dirSearch, setDirSearch] = useState('');
  const [dirLoading, setDirLoading] = useState(false);
  const [dirError, setDirError] = useState('');

  const [manualSale, setManualSale] = useState(emptyManualSale);
  const [csvForm, setCsvForm] = useState(emptyCsv);

  const [odooSettings, setOdooSettings] = useState(null);
  const [odooForm, setOdooForm] = useState({
    odoo_sync_enabled: false,
    odoo_base_url: '',
    odoo_db: '',
    odoo_api_token: '',
    odoo_webhook_secret: '',
  });
  const [odooTesting, setOdooTesting] = useState(false);

  const flash = (type, text) => {
    setMsg({ type, text });
    if (text) setTimeout(() => setMsg({ type: '', text: '' }), 6000);
  };

  const loadStats = useCallback(async () => {
    try {
      const s = await api('/admin/stats');
      setStats(s);
    } catch (err) {
      flash('error', err?.message || 'دریافت آمار انجام نشد.');
    }
  }, []);

  const loadDirectory = useCallback(async (overrides = {}) => {
    const role = overrides.role !== undefined ? overrides.role : dirRoleFilter;
    const outcome = overrides.outcome !== undefined ? overrides.outcome : dirOutcomeFilter;
    const search = overrides.search !== undefined ? overrides.search : dirSearch;
    setDirLoading(true);
    setDirError('');
    try {
      const params = new URLSearchParams();
      if (role) params.set('role', role);
      if (outcome) params.set('outcome', outcome);
      if (search) params.set('search', search);
      const qs = params.toString();
      const res = await api(`/admin/affiliates/directory${qs ? `?${qs}` : ''}`);
      setDirectoryRows(Array.isArray(res?.rows) ? res.rows : []);
      setDirectorySummary(res?.summary || null);
    } catch (err) {
      setDirError(err?.message || 'دریافت فهرست نمایندگان انجام نشد.');
      setDirectoryRows([]);
    } finally {
      setDirLoading(false);
    }
  }, [dirRoleFilter, dirOutcomeFilter, dirSearch]);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const r = await api('/admin/requests?status=pending');
      setRequests(r.requests || []);
      setErrorNone();
    } catch (err) {
      flash('error', err?.message || 'دریافت درخواست‌ها انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  const loadReferrals = useCallback(async (status = refStatusFilter) => {
    setLoading(true);
    try {
      const r = await api(`/admin/referrals?status=${encodeURIComponent(status)}`);
      setReferrals(r.referrals || []);
      setErrorNone();
    } catch (err) {
      flash('error', err?.message || 'دریافت رکوردهای فروش انجام نشد.');
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refStatusFilter]);

  function setErrorNone() {}

  const loadOdoo = useCallback(async () => {
    try {
      const res = await api('/admin/affiliate/odoo');
      setOdooSettings(res);
      setOdooForm({
        odoo_sync_enabled: Boolean(res.settings?.odoo_sync_enabled),
        odoo_base_url: res.settings?.odoo_base_url || '',
        odoo_db: res.settings?.odoo_db || '',
        odoo_api_token: '',
        odoo_webhook_secret: '',
      });
    } catch (err) {
      flash('error', err?.message || 'دریافت تنظیمات Odoo انجام نشد.');
    }
  }, []);

  const loadRejectionReasons = useCallback(async () => {
    try {
      const res = await api('/admin/rejection-reasons');
      setRejectionReasons(res.reasons || []);
    } catch {
      // اگر اندپوینت در دسترس نبود، لیست خالی می‌ماند و مدیر می‌تواند دلیل دستی تایپ کند.
      setRejectionReasons([]);
    }
  }, []);

  useEffect(() => {
    loadStats();
    loadRequests();
    loadReferrals('pending');
    loadOdoo();
    loadRejectionReasons();
  }, [loadStats, loadRequests, loadReferrals, loadOdoo, loadRejectionReasons]);

  const reviewRequest = async (id, decision, note = '') => {
    try {
      const res = await api(`/admin/requests/${id}/review`, {
        method: 'PATCH',
        body: { status: decision, admin_note: note || null },
      });
      flash('success', res.message || 'بررسی انجام شد.');
      await Promise.all([loadStats(), loadRequests()]);
    } catch (err) {
      flash('error', err?.message || 'بررسی درخواست انجام نشد.');
    }
  };

  const verifySale = async (id, decision, note = '') => {
    try {
      const res = await api(`/admin/referrals/${id}/verify`, {
        method: 'PATCH',
        body: { status: decision, rejection_reason: note || null },
      });
      flash(
        'success',
        decision === 'verified'
          ? `${res.message} (مجموع مشتریان تاییدشده نماینده: ${faNum(res.agent_verified_customers_count)})`
          : res.message
      );
      await Promise.all([loadStats(), loadReferrals()]);
    } catch (err) {
      flash('error', err?.message || 'بررسی خرید انجام نشد.');
    }
  };

  const submitManualSale = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/admin/referrals/manual', {
        method: 'POST',
        body: {
          ...manualSale,
          agent_id: Number(manualSale.agent_id),
          invoice_amount: Number(manualSale.invoice_amount || 0),
          auto_verify: true,
        },
      });
      flash('success', res.message || 'ثبت دستی انجام شد.');
      setManualSale(emptyManualSale);
      await Promise.all([loadStats(), loadReferrals()]);
    } catch (err) {
      flash('error', err?.message || 'ثبت دستی انجام نشد.');
    }
  };

  const submitCsv = async (e) => {
    e.preventDefault();
    try {
      const res = await api('/admin/referrals/import-csv', {
        method: 'POST',
        body: { csv_text: csvForm.csv_text, auto_verify: csvForm.auto_verify },
      });
      flash('success', res.message || 'ایمپورت انجام شد.');
      if (res.errors?.length) {
        flash('error', `${res.failed_count} ردیف خطا داشت؛ اولین خطا: ${res.errors[0].error}`);
      }
      setCsvForm(emptyCsv);
      await Promise.all([loadStats(), loadReferrals()]);
    } catch (err) {
      flash('error', err?.message || 'ایمپورت CSV انجام نشد.');
    }
  };

  const saveOdooSettings = async (e) => {
    e.preventDefault();
    try {
      const body = {
        odoo_sync_enabled: odooForm.odoo_sync_enabled,
        odoo_base_url: odooForm.odoo_base_url,
        odoo_db: odooForm.odoo_db,
      };
      if (odooForm.odoo_api_token.trim()) body.odoo_api_token = odooForm.odoo_api_token.trim();
      if (odooForm.odoo_webhook_secret.trim()) body.odoo_webhook_secret = odooForm.odoo_webhook_secret.trim();
      const res = await api('/admin/affiliate/odoo', { method: 'PATCH', body });
      flash('success', res.message || 'تنظیمات ذخیره شد.');
      setOdooForm({ ...odooForm, odoo_api_token: '', odoo_webhook_secret: '' });
      await loadOdoo();
      await loadStats();
    } catch (err) {
      flash('error', err?.message || 'ذخیره تنظیمات انجام نشد.');
    }
  };

  const testOdoo = async () => {
    setOdooTesting(true);
    try {
      const res = await api('/admin/affiliate/odoo/test', { method: 'POST', body: {} });
      flash(res.reachable ? 'success' : 'error', res.message);
      await loadOdoo();
    } catch (err) {
      flash('error', err?.message || 'تست اتصال انجام نشد.');
    } finally {
      setOdooTesting(false);
    }
  };

  const openReject = (kind, id) => setRejectModal({ kind, id, note: '', reasonCode: '' });

  const confirmReject = async () => {
    const { kind, id, note, reasonCode } = rejectModal;
    const selected = rejectionReasons.find((r) => r.code === reasonCode);
    const finalNote = reasonCode && reasonCode !== '__custom__'
      ? (selected ? selected.label : note.trim())
      : note.trim();
    if (!finalNote) {
      flash('error', 'انتخاب دلیل رد یا درج دلیل الزامی است.');
      return;
    }
    setRejectModal({ kind: '', id: null, note: '', reasonCode: '' });
    if (kind === 'request') await reviewRequest(id, 'rejected', finalNote);
    else if (kind === 'sale') await verifySale(id, 'rejected', finalNote);
  };

  const pendingAgentRequests = requests.filter((r) => r.request_type === 'BECOME_AGENT');
  const pendingManagerRequests = requests.filter((r) => r.request_type === 'UPGRADE_TO_MANAGER');

  const tabs = [
    { key: 'requests', label: `درخواست‌های نمایندگی (${faNum(pendingAgentRequests.length)})`, icon: UserPlus },
    { key: 'sales', label: `تایید خریدهای واقعی (${faNum(referrals.filter((r) => r.verification_status === 'pending').length)})`, icon: ShoppingBag },
    { key: 'upgrades', label: `ارتقا به مدیر فروش (${faNum(pendingManagerRequests.length)})`, icon: Crown },
    { key: 'directory', label: 'دایرکتوری نمایندگان', icon: Users },
    { key: 'tools', label: 'ثبت دستی و CSV', icon: FileUp },
    { key: 'odoo', label: 'پل Odoo API', icon: Plug },
    { key: 'payouts', label: `تسویه حساب‌ها (${faNum((stats && stats.pending_payouts_count) || 0)})`, icon: Wallet },
    { key: 'commission', label: 'تنظیمات پورسانت', icon: Settings },
    { key: 'assign', label: 'مدیر فروش نمایندگان', icon: GitBranch },
  ];

  return (
    <div style={{ padding: '20px', maxWidth: 1100, margin: '0 auto' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <div style={{ fontSize: 18, fontWeight: 700, color: '#1e293b' }}>کارتابل مدیریت نمایندگی کارویتا</div>
          <div style={{ fontSize: 13, color: '#64748b', marginTop: 2 }}>بررسی درخواست‌ها، تایید خریدهای واقعی و ارتقای سطوح</div>
        </div>
        <button style={btnGhost} onClick={() => { loadStats(); tab === 'requests' ? loadRequests() : tab === 'sales' ? loadReferrals() : tab === 'odoo' ? loadOdoo() : null; }}>
          <RefreshCw size={14} /> بروزرسانی
        </button>
      </div>

      {/* کارت‌های آمار */}
      {stats && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10, marginBottom: 16 }}>
          <StatCard icon={Users} label="کاربران عادی" value={stats.users_count} color="#0284c7" />
          <StatCard icon={Clock} label="در انتظار تایید نمایندگی" value={stats.pending_agents_count} color="#b45309" />
          <StatCard icon={Star} label="نمایندگان (سطح ۱)" value={stats.agents_count} color="#16a34a" />
          <StatCard icon={Crown} label="مدیران فروش (سطح ۲)" value={stats.managers_count} color="#7c3aed" />
          <StatCard icon={ShoppingBag} label="خرید در انتظار تایید" value={stats.pending_sales_verification} color="#b45309" />
          <StatCard icon={BarChart3} label="مجموع فروش تاییدشده" value={stats.verified_sales_count} sub={faMoney(stats.total_verified_amount)} color="#166534" />
        </div>
      )}

      {msg.text && (
        <div style={{ ...alertBox, background: msg.type === 'success' ? '#f0fdf4' : '#fef2f2', color: msg.type === 'success' ? '#166534' : '#991b1b', border: `1px solid ${msg.type === 'success' ? '#bbf7d0' : '#fecaca'}` }}>
          {msg.text}
        </div>
      )}

      {/* تب‌ها */}
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginBottom: 14 }}>
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              onClick={() => {
                setTab(t.key);
                if (t.key === 'requests') loadRequests();
                if (t.key === 'sales') loadReferrals();
                if (t.key === 'upgrades') loadRequests();
                if (t.key === 'directory') loadDirectory();
                if (t.key === 'odoo') loadOdoo();
              }}
              style={{
                ...tabBtn,
                background: active ? '#0284c7' : '#ffffff',
                color: active ? '#ffffff' : '#334155',
                borderColor: active ? '#0284c7' : '#e2e8f0',
              }}
            >
              <Icon size={14} style={{ verticalAlign: 'middle', marginLeft: 6 }} />
              {t.label}
            </button>
          );
        })}
      </div>

      {loading && <div style={{ textAlign: 'center', color: '#64748b', padding: 20 }}>در حال بارگذاری…</div>}

      {/* تب ۱: درخواست‌های نمایندگی */}
      {tab === 'requests' && (
        <div style={card}>
          {pendingAgentRequests.length === 0 && !loading ? (
            <Empty text="درخواست نمایندگی در انتظار بررسی وجود ندارد." />
          ) : (
            pendingAgentRequests.map((r) => <RequestCard key={r.id} r={r} onApprove={() => reviewRequest(r.id, 'approved')} onReject={() => openReject('request', r.id)} onFullProfile={() => setFullProfileFor({ id: r.user_id || r.user?.id, title: r.user?.full_name || r.full_name })} />)
          )}
        </div>
      )}

      {/* تب ۲: تایید خریدهای واقعی */}
      {tab === 'sales' && (
        <div style={card}>
          <div style={{ display: 'flex', gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
            {['pending', 'verified', 'rejected'].map((s) => (
              <button
                key={s}
                style={{ ...tabBtn, background: refStatusFilter === s ? '#0f172a' : '#ffffff', color: refStatusFilter === s ? '#ffffff' : '#334155', borderColor: refStatusFilter === s ? '#0f172a' : '#e2e8f0' }}
                onClick={() => { setRefStatusFilter(s); loadReferrals(s); }}
              >
                {s === 'pending' ? 'در انتظار تایید' : s === 'verified' ? 'تاییدشده' : 'ردشده'}
              </button>
            ))}
          </div>
          {referrals.length === 0 && !loading ? (
            <Empty text="رکوردی با این وضعیت وجود ندارد." />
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
                    <th style={th}>نماینده معرف</th>
                    <th style={th}>تاریخ</th>
                    <th style={th}>وضعیت</th>
                    <th style={th}>اقدام</th>
                  </tr>
                </thead>
                <tbody>
                  {referrals.map((r) => {
                    const st = SALE_STATUS_BADGES[r.verification_status] || SALE_STATUS_BADGES.pending;
                    return (
                      <tr key={r.id}>
                        <td style={td}>{r.customer_name}</td>
                        <td style={td} dir="ltr">{r.customer_phone}</td>
                        <td style={td}>{r.product_name}</td>
                        <td style={td}>{faMoney(r.sale_amount)}</td>
                        <td style={td}>{r.invoice_ref || '—'}</td>
                        <td style={td}>{r.agent?.full_name || '—'} {r.agent?.referral_code ? <code style={inlineCode}>{r.agent.referral_code}</code> : null}</td>
                        <td style={td}>{formatDate(r.created_at)}</td>
                        <td style={td}><span style={{ ...badgeStyle, background: st.bg, color: st.color }}>{st.label}</span></td>
                        <td style={td}>
                          {r.verification_status === 'pending' ? (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button style={btnSuccessSm} onClick={() => verifySale(r.id, 'verified')}>تایید خرید واقعی</button>
                              <button style={btnDangerSm} onClick={() => openReject('sale', r.id)}>رد</button>
                            </div>
                          ) : '—'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* تب ۳: ارتقا به مدیر فروش */}
      {tab === 'upgrades' && (
        <div style={card}>
          {pendingManagerRequests.length === 0 && !loading ? (
            <Empty text="درخواست ارتقایی در انتظار بررسی وجود ندارد." />
          ) : (
            pendingManagerRequests.map((r) => <RequestCard key={r.id} r={r} onApprove={() => reviewRequest(r.id, 'approved')} onReject={() => openReject('request', r.id)} onFullProfile={() => setFullProfileFor({ id: r.user_id || r.user?.id, title: r.user?.full_name || r.full_name })} showEvidence />)
          )}
        </div>
      )}

      {/* تب ۴: دایرکتوری نمایندگان (تاییدشده و ردشده) */}
      {tab === 'directory' && (
        <div style={card}>
          <div style={{ display: 'flex', gap: 8, marginBottom: 12, flexWrap: 'wrap', alignItems: 'center' }}>
            <button
              style={{ ...tabBtn, background: dirOutcomeFilter === '' ? '#0f172a' : '#ffffff', color: dirOutcomeFilter === '' ? '#ffffff' : '#334155', borderColor: dirOutcomeFilter === '' ? '#0f172a' : '#e2e8f0' }}
              onClick={() => { setDirOutcomeFilter(''); loadDirectory({ outcome: '' }); }}
            >
              همه
            </button>
            <button
              style={{ ...tabBtn, background: dirOutcomeFilter === 'approved' ? '#16a34a' : '#ffffff', color: dirOutcomeFilter === 'approved' ? '#ffffff' : '#166534', borderColor: dirOutcomeFilter === 'approved' ? '#16a34a' : '#bbf7d0' }}
              onClick={() => { setDirOutcomeFilter('approved'); loadDirectory({ outcome: 'approved' }); }}
            >
              تایید شده ({faNum((directorySummary?.approved ?? 0))})
            </button>
            <button
              style={{ ...tabBtn, background: dirOutcomeFilter === 'rejected' ? '#dc2626' : '#ffffff', color: dirOutcomeFilter === 'rejected' ? '#ffffff' : '#991b1b', borderColor: dirOutcomeFilter === 'rejected' ? '#dc2626' : '#fecaca' }}
              onClick={() => { setDirOutcomeFilter('rejected'); loadDirectory({ outcome: 'rejected' }); }}
            >
              رد شده ({faNum((directorySummary?.rejected ?? 0))})
            </button>
            <span style={{ width: 1, height: 24, background: '#e2e8f0' }} />
            <button
              style={{ ...tabBtn, background: dirRoleFilter === 'agent' ? '#0284c7' : '#ffffff', color: dirRoleFilter === 'agent' ? '#ffffff' : '#1d4ed8', borderColor: dirRoleFilter === 'agent' ? '#0284c7' : '#bfdbfe' }}
              onClick={() => { const v = dirRoleFilter === 'agent' ? '' : 'agent'; setDirRoleFilter(v); loadDirectory({ role: v }); }}
            >
              نماینده فروش ساده
            </button>
            <button
              style={{ ...tabBtn, background: dirRoleFilter === 'manager' ? '#7c3aed' : '#ffffff', color: dirRoleFilter === 'manager' ? '#ffffff' : '#6d28d9', borderColor: dirRoleFilter === 'manager' ? '#7c3aed' : '#ddd6fe' }}
              onClick={() => { const v = dirRoleFilter === 'manager' ? '' : 'manager'; setDirRoleFilter(v); loadDirectory({ role: v }); }}
            >
              مدیر فروش
            </button>
            <input
              style={{ ...inputStyle, maxWidth: 220, marginRight: 'auto' }}
              placeholder="جستجوی نام، موبایل، کد معرف…"
              value={dirSearch}
              onChange={(e) => setDirSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') loadDirectory(); }}
            />
            <button style={btnGhost} onClick={() => loadDirectory()} disabled={dirLoading}>
              <RefreshCw size={14} /> {dirLoading ? 'در حال بارگذاری…' : 'بارگذاری'}
            </button>
          </div>

          {dirError ? (
            <div style={{ ...alertBox, marginBottom: 12, background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca' }}>{dirError}</div>
          ) : directoryRows.length === 0 && !dirLoading ? (
            <Empty text="نماینده‌ای با این فیلترها یافت نشد." />
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={tableStyle}>
                <thead>
                  <tr>
                    <th style={th}>نام / موبایل</th>
                    <th style={th}>نقش</th>
                    <th style={th}>وضعیت</th>
                    <th style={th}>کد ملی</th>
                    <th style={th}>کد معرف</th>
                    <th style={th}>کد مدیر فروش</th>
                    <th style={th}>مدیر بالاسری</th>
                    <th style={th}>فروش</th>
                    <th style={th}>مشتری تاییدشده</th>
                    <th style={th}>تاریخ تایید</th>
                    <th style={th}>اقدام</th>
                  </tr>
                </thead>
                <tbody>
                  {directoryRows.map((r) => {
                    const roleChip = r.affiliate_role === 'manager' ? ROLE_CHIP_STYLE.manager : r.affiliate_role === 'agent' ? ROLE_CHIP_STYLE.agent : r.affiliate_role === 'pending_agent' ? ROLE_CHIP_STYLE.pending_agent : null;
                    const outcomeBadge = r.outcome === 'rejected' ? OUTCOME_BADGES.rejected : OUTCOME_BADGES.approved;
                    return (
                      <tr key={r.id}>
                        <td style={td}>
                          <div style={{ fontWeight: 700, color: '#1e293b' }}>{r.full_name || r.phone || `کاربر #${r.id}`}</div>
                          <div style={{ fontSize: 12, color: '#64748b', direction: 'ltr', textAlign: 'right' }}>{r.phone || '—'}</div>
                        </td>
                        <td style={td}>
                          {roleChip ? (
                            <span style={{ display: 'inline-block', background: roleChip.bg, color: roleChip.color, border: `1px solid ${roleChip.border}`, borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>{roleChip.label}</span>
                          ) : (
                            <span style={{ ...badgeStyle, background: '#f1f5f9', color: '#475569' }}>{r.role_label || r.affiliate_role || '—'}</span>
                          )}
                        </td>
                        <td style={td}>
                          <span style={{ display: 'inline-block', background: outcomeBadge.bg, color: outcomeBadge.color, border: `1px solid ${outcomeBadge.border}`, borderRadius: 999, padding: '2px 10px', fontSize: 12, fontWeight: 600 }}>
                            {outcomeBadge.label}
                          </span>
                          {r.outcome === 'rejected' && r.outcome_reason ? (
                            <div style={{ fontSize: 11.5, color: '#991b1b', marginTop: 3, maxWidth: 180, lineHeight: 1.5 }}>دلیل: {r.outcome_reason}</div>
                          ) : null}
                        </td>
                        <td style={td} dir="ltr">{r.national_code || '—'}</td>
                        <td style={td} dir="ltr">{r.referral_code || '—'}</td>
                        <td style={td} dir="ltr">{r.affiliate_role === 'manager' ? (r.sales_manager_code || '—') : '—'}</td>
                        <td style={td}>{r.parent_manager_name || '—'}</td>
                        <td style={td}>{faNum(r.total_referrals || 0)} (در انتظار: {faNum(r.pending_referrals || 0)})</td>
                        <td style={td}>{faNum(r.verified_customers_count || 0)}</td>
                        <td style={td}>{formatDate(r.affiliate_approved_at || r.outcome_reviewed_at)}</td>
                        <td style={td}>
                          <button style={btnGhost} onClick={() => setFullProfileFor({ id: r.id, title: r.full_name || r.phone })}>
                            <Eye size={14} /> اطلاعات بیشتر
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* تب ۴: ابزارها */}
      {tab === 'tools' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
          <div style={card}>
            <div style={cardTitle}><UserPlus size={18} color="#0284c7" /> ثبت دستی خرید تاییدشده</div>
            <form onSubmit={submitManualSale}>
              <FormRow label="شناسه نماینده (ID)" required>
                <input style={inputStyle} type="number" min="1" value={manualSale.agent_id} onChange={(e) => setManualSale({ ...manualSale, agent_id: e.target.value })} required />
              </FormRow>
              <FormRow label="نام مشتری" required>
                <input style={inputStyle} value={manualSale.customer_name} onChange={(e) => setManualSale({ ...manualSale, customer_name: e.target.value })} required />
              </FormRow>
              <FormRow label="موبایل مشتری" required>
                <input style={inputStyle} value={manualSale.customer_phone} onChange={(e) => setManualSale({ ...manualSale, customer_phone: e.target.value })} placeholder="09XXXXXXXXX" required />
              </FormRow>
              <FormRow label="محصول / سرویس" required>
                <input style={inputStyle} value={manualSale.product_name} onChange={(e) => setManualSale({ ...manualSale, product_name: e.target.value })} required />
              </FormRow>
              <FormRow label="مبلغ فاکتور (تومان)">
                <input style={inputStyle} type="number" min="0" value={manualSale.invoice_amount} onChange={(e) => setManualSale({ ...manualSale, invoice_amount: e.target.value })} />
              </FormRow>
              <FormRow label="شماره فاکتور">
                <input style={inputStyle} value={manualSale.invoice_ref} onChange={(e) => setManualSale({ ...manualSale, invoice_ref: e.target.value })} />
              </FormRow>
              <button type="submit" style={btnPrimary}>ثبت خرید تاییدشده</button>
            </form>
          </div>
          <div style={card}>
            <div style={cardTitle}><FileUp size={18} color="#0284c7" /> ایمپورت CSV</div>
            <div style={{ fontSize: 12.5, color: '#64748b', lineHeight: 1.9, marginBottom: 10 }}>
              ستون‌ها به ترتیب: کد معرف یا موبایل نماینده، نام مشتری، موبایل مشتری، محصول، مبلغ، شماره فاکتور، توضیحات — هر ردیف یک خط.
            </div>
            <form onSubmit={submitCsv}>
              <textarea
                style={{ ...inputStyle, minHeight: 120, fontFamily: 'monospace', direction: 'ltr', textAlign: 'left' }}
                value={csvForm.csv_text}
                onChange={(e) => setCsvForm({ ...csvForm, csv_text: e.target.value })}
                placeholder={'KV5W3R,علی رضایی,09121110001,پکیج پرواز,1099000,INV-101,نمونه'}
                required
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: '#334155', margin: '10px 0' }}>
                <input type="checkbox" checked={csvForm.auto_verify} onChange={(e) => setCsvForm({ ...csvForm, auto_verify: e.target.checked })} />
                ثبت به‌صورت خرید واقعی تاییدشده
              </label>
              <button type="submit" style={btnPrimary}>ایمپورت رکوردها</button>
            </form>
          </div>
        </div>
      )}

      {/* تب ۵: پل Odoo */}
      {tab === 'odoo' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 14 }}>
          <div style={card}>
            <div style={cardTitle}><Plug size={18} color="#0284c7" /> تنظیمات پل ارتباطی Odoo API</div>
            {odooSettings && (
              <div style={{ ...highlightBox, marginBottom: 12 }}>
                وضعیت فعلی: <b>{odooSettings.status?.mode === 'odoo_api' ? 'متصل به Odoo API' : 'مستقل (ثبت دستی MVP)'}</b>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>{odooSettings.status?.message}</div>
              </div>
            )}
            <form onSubmit={saveOdooSettings}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: '#334155', marginBottom: 12 }}>
                <input type="checkbox" checked={odooForm.odoo_sync_enabled} onChange={(e) => setOdooForm({ ...odooForm, odoo_sync_enabled: e.target.checked })} />
                فعال‌سازی اتصال به Odoo (خروج از حالت MVP مستقل)
              </label>
              <FormRow label="آدرس پایه Odoo">
                <input style={inputStyle} dir="ltr" value={odooForm.odoo_base_url} onChange={(e) => setOdooForm({ ...odooForm, odoo_base_url: e.target.value })} placeholder="https://odoo.example.ir" />
              </FormRow>
              <FormRow label="نام دیتابیس Odoo">
                <input style={inputStyle} dir="ltr" value={odooForm.odoo_db} onChange={(e) => setOdooForm({ ...odooForm, odoo_db: e.target.value })} />
              </FormRow>
              <FormRow label="توکن API (در صورت وجود؛ خالی بماند تغییر نمی‌کند)">
                <input style={inputStyle} dir="ltr" type="password" value={odooForm.odoo_api_token} onChange={(e) => setOdooForm({ ...odooForm, odoo_api_token: e.target.value })} />
              </FormRow>
              <FormRow label="Secret وب‌هوک (خالی بماند تغییر نمی‌کند)">
                <input style={inputStyle} dir="ltr" type="password" value={odooForm.odoo_webhook_secret} onChange={(e) => setOdooForm({ ...odooForm, odoo_webhook_secret: e.target.value })} />
              </FormRow>
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="submit" style={btnPrimary}>ذخیره تنظیمات</button>
                <button type="button" style={btnGhost} onClick={testOdoo} disabled={odooTesting}>
                  {odooTesting ? 'در حال تست…' : 'تست اتصال'}
                </button>
              </div>
            </form>
          </div>
          <div style={card}>
            <div style={cardTitle}><AlertCircle size={18} color="#b45309" /> راهنمای اتصال Odoo</div>
            <div style={{ fontSize: 13, color: '#475569', lineHeight: 2 }}>
              <p>وب‌هوک ورودی Odoo (پس از فعال‌سازی و تنظیم Secret):</p>
              <code style={{ ...inlineCode, display: 'block', padding: '8px 10px', marginBottom: 10 }} dir="ltr">
                POST /api/affiliate/odoo/webhook — هدر: X-Odoo-Signature: sha256=HMAC(body)
              </code>
              <p>بدنه نمونه وب‌هوک:</p>
              <code style={{ ...inlineCode, display: 'block', padding: '8px 10px', whiteSpace: 'pre-wrap', direction: 'ltr', textAlign: 'left' }}>
{`{
  "referral_code": "KV5W3R",
  "customer_name": "علی رضایی",
  "customer_phone": "09121110001",
  "product_name": "پکیج پرواز",
  "invoice_amount": 1099000,
  "invoice_number": "INV-101",
  "external_odoo_id": "sale.order/123"
}`}
              </code>
              <p style={{ marginTop: 10 }}>خریدهای ثبت‌شده از مسیر Odoo به‌صورت خودکار «تاییدشده» ثبت و در شمارش ارتقا لحاظ می‌شوند.</p>
            </div>
          </div>
        </div>
      )}

      {/* تب ۶: تسویه حساب‌ها */}
      {tab === 'payouts' && (
        <AdminPayoutsTab onFlash={(type, text) => setMsg({ type, text })} />
      )}

      {/* تب ۷: تنظیمات پورسانت */}
      {tab === 'commission' && (
        <CommissionSettingsTab onFlash={(type, text) => setMsg({ type, text })} />
      )}

      {/* تب ۸: تخصیص مدیر فروش */}
      {tab === 'assign' && (
        <AssignManagerTab onFlash={(type, text) => setMsg({ type, text })} />
      )}

      {fullProfileFor?.id && (
        <AgentFullProfileModal userId={fullProfileFor.id} title={fullProfileFor.title} onClose={() => setFullProfileFor(null)} />
      )}

      {/* مودال رد با دلیل */}
      {rejectModal.id && (
        <div style={modalBackdrop} onClick={() => setRejectModal({ kind: '', id: null, note: '', reasonCode: '' })}>
          <div style={modalCard} onClick={(e) => e.stopPropagation()}>
            <div style={{ fontWeight: 700, marginBottom: 10, color: '#991b1b' }}>رد درخواست / رکورد (دلیل الزامی)</div>
            {rejectModal.kind === 'request' ? (
              <>
                <label style={{ display: 'block', fontSize: 13, color: '#334155', marginBottom: 4 }}>دلیل رد (از لیست استاندارد)</label>
                <select
                  style={{ ...inputStyle, marginBottom: 10 }}
                  value={rejectModal.reasonCode}
                  onChange={(e) => setRejectModal({ ...rejectModal, reasonCode: e.target.value })}
                >
                  <option value="">— انتخاب دلیل رد —</option>
                  {rejectionReasons.map((r) => (
                    <option key={r.code} value={r.code}>{r.label}</option>
                  ))}
                  <option value="__custom__">دلیل دیگر (تایپ دستی)</option>
                </select>
                {rejectModal.reasonCode && rejectModal.reasonCode !== '__custom__' ? (
                  <div style={{ fontSize: 12.5, color: '#64748b', marginBottom: 10, lineHeight: 1.9 }}>
                    {rejectionReasons.find((r) => r.code === rejectModal.reasonCode)?.description}
                  </div>
                ) : null}
                {rejectModal.reasonCode === '__custom__' ? (
                  <textarea
                    style={{ ...inputStyle, minHeight: 80 }}
                    value={rejectModal.note}
                    onChange={(e) => setRejectModal({ ...rejectModal, note: e.target.value })}
                    placeholder="دلیل رد برای نمایش به کاربر…"
                  />
                ) : null}
              </>
            ) : (
              <textarea
                style={{ ...inputStyle, minHeight: 80 }}
                value={rejectModal.note}
                onChange={(e) => setRejectModal({ ...rejectModal, note: e.target.value })}
                placeholder="دلیل رد برای نمایش به نماینده…"
              />
            )}
            <div style={{ display: 'flex', gap: 8, marginTop: 12 }}>
              <button style={btnDanger} onClick={confirmReject}>ثبت رد</button>
              <button style={btnGhost} onClick={() => setRejectModal({ kind: '', id: null, note: '', reasonCode: '' })}>انصراف</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function RequestCard({ r, onApprove, onReject, onFullProfile, showEvidence = false }) {
  const u = r.user || {};
  const [showCard, setShowCard] = useState(false);
  const [cardError, setCardError] = useState('');
  const nationalCode = r.national_code || u.national_code || '';
  const hasCard = Boolean(r.has_national_id_card || u.has_national_id_card);
  const showIdentity = Boolean(nationalCode || hasCard);
  return (
    <div style={{ ...requestCard, marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontWeight: 700, color: '#1e293b' }}>
            {TYPE_LABELS[r.request_type] || r.request_type} — {u.full_name || r.full_name || '—'}
            {u.referral_code ? <code style={{ ...inlineCode, marginRight: 8 }}>{u.referral_code}</code> : null}
          </div>
          <div style={{ fontSize: 13, color: '#64748b', marginTop: 4, lineHeight: 1.9 }}>
            موبایل: <span dir="ltr">{r.mobile || u.phone || '—'}</span>
            {' | '}شهر: {r.city || '—'}
            {' | '}حوزه فعالیت: {r.activity_field || '—'}
            <br />
            {showIdentity ? (<>{' | '}کد ملی: <span dir="ltr">{nationalCode || '—'}</span>{' | '}عکس کارت ملی: {hasCard ? 'ثبت شده' : 'ثبت نشده'}</>) : null}
            <br />
            تاریخ ثبت: {formatDate(r.created_at)}
            {r.sales_manager ? (
              <><br />کد معرف مدیر فروش: <span dir="ltr">{r.sales_manager.sales_manager_code || r.sales_manager_code || '—'}</span> ({r.sales_manager.full_name})</>
            ) : r.sales_manager_code ? (
              <><br />کد معرف مدیر فروش: <span dir="ltr">{r.sales_manager_code}</span> (مدیر یافت نشد)</>
            ) : null}
            {r.description ? <><br />توضیحات متقاضی: {r.description}</> : null}
            {showEvidence && r.qualification_snapshot ? (
              <>
                <br />
                <b style={{ color: '#166534' }}>مدرک: {faNum(r.qualification_snapshot.length)} خریدار واقعی تاییدشده</b>
                <ul style={{ margin: '6px 16px 0 0', padding: 0, fontSize: 12.5, color: '#334155', listStyle: 'disc' }}>
                  {r.qualification_snapshot.map((s) => (
                    <li key={s.sale_id}>
                      {s.customer_name} (<span dir="ltr">{s.customer_phone}</span>) — {s.product_name} — {faMoney(s.invoice_amount)}
                    </li>
                  ))}
                </ul>
              </>
            ) : null}
          </div>
        </div>
        <div style={{ display: 'flex', gap: 6, alignItems: 'flex-start' }}>
          {showIdentity ? (<button style={btnGhost} onClick={() => { setShowCard((v) => !v); setCardError(''); }}><Eye size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />{showCard ? 'پنهان‌کردن کارت ملی' : 'مشاهده کارت ملی'}</button>) : null}
          {onFullProfile ? (<button style={btnGhost} onClick={onFullProfile}><Eye size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />پرونده کامل</button>) : null}
          <button style={btnSuccessSm} onClick={onApprove}>
            <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
            تایید
          </button>
          <button style={btnDangerSm} onClick={onReject}>رد با دلیل</button>
        </div>
      </div>
      {showIdentity && showCard ? (<div style={nationalIdPreviewWrap}><div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: '#1e293b', fontSize: 13.5 }}><IdCard size={18} color="#0284c7" /><span>عکس کارت ملی متقاضی</span><span style={{ fontWeight: 400, color: '#64748b', fontSize: 12.5 }}>کد ملی تایپی: <span dir="ltr">{nationalCode || '—'}</span></span></div>{hasCard ? (<img src={`/api/admin/requests/${r.id}/national-id-card`} alt="عکس کارت ملی متقاضی" style={nationalIdPreviewImg} onError={() => setCardError('بارگذاری عکس کارت ملی انجام نشد.')} />) : (<div style={{ marginTop: 10, fontSize: 13, color: '#991b1b' }}>عکس کارت ملی برای این درخواست ثبت نشده است.</div>)}{cardError ? <div style={{ marginTop: 8, fontSize: 13, color: '#991b1b' }}>{cardError}</div> : null}</div>) : null}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, sub, color }) {
  return (
    <div style={{ ...card, padding: '12px 14px', display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ width: 38, height: 38, borderRadius: 10, background: `${color}18`, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Icon size={19} color={color} />
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 12, color: '#64748b', whiteSpace: 'nowrap' }}>{label}</div>
        <div style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>{faNum(value)}</div>
        {sub ? <div style={{ fontSize: 11.5, color: '#64748b', whiteSpace: 'nowrap' }}>{sub}</div> : null}
      </div>
    </div>
  );
}

function Empty({ text }) {
  return <div style={{ padding: '24px 0', color: '#64748b', fontSize: 13.5, textAlign: 'center' }}>{text}</div>;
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
  padding: '16px 18px',
  boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
};

const cardTitle = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontWeight: 700,
  color: '#1e293b',
  marginBottom: 12,
  fontSize: 14.5,
};

const requestCard = {
  border: '1px solid #e2e8f0',
  borderRadius: 12,
  padding: '14px 16px',
  background: '#fafafa',
};

const nationalIdPreviewWrap = { marginTop: 10, border: '1px solid #e2e8f0', borderRadius: 12, padding: 12, background: '#ffffff' };
const nationalIdPreviewImg = { display: 'block', maxWidth: '100%', maxHeight: 420, width: 'auto', height: 'auto', margin: '10px auto 0', borderRadius: 8, border: '1px solid #e2e8f0', objectFit: 'contain', background: '#f8fafc' };

const badgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '4px 10px',
  borderRadius: 999,
  fontSize: 12,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const inlineCode = {
  background: '#0f172a',
  color: '#fbbf24',
  borderRadius: 6,
  padding: '2px 8px',
  fontSize: 12,
  fontFamily: 'monospace',
};

const highlightBox = {
  border: '1px solid #bae6fd',
  background: '#f0f9ff',
  borderRadius: 10,
  padding: '10px 14px',
  fontSize: 13,
  color: '#0c4a6e',
};

const alertBox = {
  borderRadius: 10,
  padding: '10px 14px',
  fontSize: 13.5,
  marginBottom: 14,
};

const tabBtn = {
  display: 'inline-flex',
  alignItems: 'center',
  border: '1px solid #e2e8f0',
  borderRadius: 10,
  padding: '8px 14px',
  fontSize: 12.5,
  fontWeight: 700,
  cursor: 'pointer',
  background: '#ffffff',
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 12.5,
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

const btnSuccessSm = {
  background: '#16a34a',
  color: '#ffffff',
  border: 'none',
  borderRadius: 8,
  padding: '6px 12px',
  fontSize: 12,
  fontWeight: 700,
  cursor: 'pointer',
};

const btnDanger = {
  background: '#dc2626',
  color: '#ffffff',
  border: 'none',
  borderRadius: 10,
  padding: '9px 18px',
  fontSize: 13.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const btnDangerSm = {
  ...btnDanger,
  borderRadius: 8,
  padding: '6px 12px',
  fontSize: 12,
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

const modalBackdrop = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15,23,42,0.45)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  zIndex: 1000,
};

const modalCard = {
  background: '#ffffff',
  borderRadius: 14,
  padding: '20px 22px',
  width: 'min(92vw, 420px)',
  boxShadow: '0 10px 40px rgba(15,23,42,0.25)',
};
