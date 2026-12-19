import React, { useState, useEffect, useCallback, useRef, useId, useLayoutEffect } from 'react';
import {
  RefreshCw,
  CheckCircle2,
  Clock,
  Users,
  ShoppingBag,
  Star,
  Crown,
  Plug,
  Search,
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
import { AdminPayoutsTab, AdminFinanceReportTab, CommissionSettingsTab, AssignManagerTab } from './AdminWalletTabs';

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

export function AdminAffiliateConsole() {
  const [tab, setTab] = useState('requests');
  const [stats, setStats] = useState(null);
  const [requestsLoading, setRequestsLoading] = useState(true);
  const [referralsLoading, setReferralsLoading] = useState(true);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const walletRefresh = useRef(null);
  const requestsRevision = useRef(0);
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

  const flashTimer = useRef(null);
  const referralRequest = useRef(0);
  const flash = useCallback((type, text) => {
    clearTimeout(flashTimer.current);
    setMsg({ type, text });
    if (text) flashTimer.current = setTimeout(() => setMsg({ type: '', text: '' }), 6000);
  }, []);
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const loadStats = useCallback(async () => {
    try {
      const s = await api('/admin/stats');
      setStats(s);
    } catch (err) {
      flash('error', err?.message || 'دریافت آمار انجام نشد.');
    }
  }, [flash]);

  const loadDirectory = useCallback(async (overrides = {}) => {
    const role = overrides.role !== undefined ? overrides.role : dirRoleFilter;
    const outcome = overrides.outcome !== undefined ? overrides.outcome : dirOutcomeFilter;
    const search = overrides.search !== undefined ? overrides.search : dirSearch;
    const id = ++directoryRequest.current;
    setDirLoading(true);
    setDirError('');
    try {
      const params = new URLSearchParams();
      if (role) params.set('role', role);
      if (outcome) params.set('outcome', outcome);
      if (search) params.set('search', search);
      const qs = params.toString();
      const res = await api(`/admin/affiliates/directory${qs ? `?${qs}` : ''}`);
      if (id !== directoryRequest.current) return;
      setDirectoryRows(Array.isArray(res?.rows) ? res.rows : []);
      setDirectorySummary(res?.summary || null);
    } catch (err) {
      if (id !== directoryRequest.current) return;
      setDirError(err?.message || 'دریافت فهرست نمایندگان انجام نشد.');
      setDirectoryRows([]);
      setDirectorySummary(null);
    } finally {
      if (id === directoryRequest.current) setDirLoading(false);
    }
  }, [dirRoleFilter, dirOutcomeFilter, dirSearch]);

  const loadRequests = useCallback(async () => {
    const revision = ++requestsRevision.current;
    setRequestsLoading(true);
    setRequestError('');
    try {
      const r = await api('/admin/requests?status=pending');
      if (revision === requestsRevision.current) setRequests(r.requests || []);
    } catch (err) {
      if (revision === requestsRevision.current) setRequestError(err?.message || 'دریافت درخواست‌ها انجام نشد.');
    } finally {
      if (revision === requestsRevision.current) setRequestsLoading(false);
    }
  }, []);

  const loadReferrals = useCallback(async (status) => {
    const requestId = ++referralRequest.current;
    setReferralsLoading(true);
    setSalesError('');
    try {
      const r = await api(`/admin/referrals?status=${encodeURIComponent(status)}`);
      if (requestId === referralRequest.current) setReferrals(r.referrals || []);
    } catch (err) {
      if (requestId === referralRequest.current) setSalesError(err?.message || 'دریافت رکوردهای فروش انجام نشد.');
    } finally {
      if (requestId === referralRequest.current) setReferralsLoading(false);
    }
  }, []);

  const [refreshing, setRefreshing] = useState(false);
  const [salesRevision, setSalesRevision] = useState(0);
  const [salesError, setSalesError] = useState('');
  const [requestError, setRequestError] = useState('');
  const directoryRequest = useRef(0);
  const [rejectError, setRejectError] = useState('');
  const dialog = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    if (!rejectModal.id) return;
    const node = dialog.current;
    node.showModal();
    return () => node.close();
  }, [rejectModal.id]);

  const walletFlash = useCallback((type, text) => {
    flash(type, text);
    if (type === 'success') loadStats();
  }, [flash, loadStats]);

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
      setRejectionReasons([]);
    }
  }, []);

  useEffect(() => {
    loadStats();
    loadRequests();
    loadOdoo();
    loadRejectionReasons();
  }, [loadStats, loadRequests, loadOdoo, loadRejectionReasons]);

  useEffect(() => {
    loadReferrals(refStatusFilter);
  }, [loadReferrals, refStatusFilter, salesRevision]);

  const refresh = async () => {
    setRefreshing(true);
    try {
      const tasks = [loadStats()];
      if (tab === 'requests' || tab === 'upgrades') tasks.push(loadRequests());
      if (tab === 'sales') tasks.push(loadReferrals(refStatusFilter));
      if (tab === 'directory') tasks.push(loadDirectory());
      if (tab === 'odoo') tasks.push(loadOdoo());
      if (walletRefresh.current) tasks.push(walletRefresh.current());
      await Promise.all(tasks);
    } finally {
      setRefreshing(false);
    }
  };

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
      setSalesRevision(v => v + 1);
      await loadStats();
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
      setSalesRevision(v => v + 1);
      await loadStats();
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
      setSalesRevision(v => v + 1);
      await loadStats();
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

  const closeReject = () => {
    dialog.current?.close();
    setRejectModal({ kind: '', id: null, note: '', reasonCode: '' });
  };
  const openReject = (kind, id) => {
    setRejectError('');
    setRejectModal({ kind, id, note: '', reasonCode: '' });
  };

  const confirmReject = async (event) => {
    event.preventDefault();
    const { kind, id, note, reasonCode } = rejectModal;
    const selected = rejectionReasons.find((r) => r.code === reasonCode);
    const finalNote = reasonCode && reasonCode !== '__custom__'
      ? (selected ? selected.label : note.trim())
      : note.trim();
    if (!finalNote) {
      setRejectError('انتخاب دلیل رد یا درج دلیل الزامی است.');
      return;
    }
    closeReject();
    if (kind === 'request') await reviewRequest(id, 'rejected', finalNote);
    else if (kind === 'sale') await verifySale(id, 'rejected', finalNote);
  };

  const pendingAgentRequests = requests.filter((r) => r.request_type === 'BECOME_AGENT');
  const pendingManagerRequests = requests.filter((r) => r.request_type === 'UPGRADE_TO_MANAGER');

  const tabs = [
    { key: 'requests', label: 'درخواست‌های نمایندگی', count: stats?.pending_agent_requests ?? pendingAgentRequests.length, icon: UserPlus },
    { key: 'sales', label: 'تایید خریدهای واقعی', count: stats?.pending_sales_verification ?? 0, icon: ShoppingBag },
    { key: 'upgrades', label: 'ارتقا به مدیر فروش', count: stats?.pending_manager_requests ?? pendingManagerRequests.length, icon: Crown },
    { key: 'directory', label: 'دایرکتوری نمایندگان', icon: Users },
    { key: 'tools', label: 'ثبت دستی و CSV', icon: FileUp },
    { key: 'odoo', label: 'پل Odoo API', icon: Plug },
    { key: 'payouts', label: 'تسویه حساب‌ها', count: stats?.pending_payouts_count ?? 0, icon: Wallet },
    { key: 'finance', label: 'گزارش مالی و تسویه', icon: BarChart3 },
    { key: 'commission', label: 'تنظیمات پورسانت', icon: Settings },
    { key: 'assign', label: 'مدیر فروش نمایندگان', icon: GitBranch },
  ];

  return (
    <div className="affiliate-console" dir="rtl" lang="fa">
      <header className="affiliate-console-header">
        <div>
          <h1 className="affiliate-console-title">
            <Crown size={22} color="#2563eb" aria-hidden="true" />
            کارتابل مدیریت نمایندگی کارویتا
          </h1>
          <p className="affiliate-console-subtitle">بررسی درخواست‌ها، تایید خریدهای واقعی و ارتقای سطوح نمایندگان و مدیران فروش</p>
        </div>
        <button type="button" className="affiliate-console-btn" onClick={refresh} disabled={refreshing} aria-busy={refreshing}>
          <RefreshCw size={15} className={refreshing ? 'spin-animate' : ''} aria-hidden="true" />
          {refreshing ? 'در حال بروزرسانی…' : 'بروزرسانی'}
        </button>
      </header>

      {stats && (
        <div className="affiliate-console-stats">
          <StatCard icon={Users} label="کاربران عادی" value={stats.users_count} color="#0284c7" />
          <StatCard icon={Clock} label="در انتظار تایید نمایندگی" value={stats.pending_agents_count} color="#b45309" />
          <StatCard icon={Star} label="نمایندگان (سطح ۱)" value={stats.agents_count} color="#16a34a" />
          <StatCard icon={Crown} label="مدیران فروش (سطح ۲)" value={stats.managers_count} color="#7c3aed" />
          <StatCard icon={ShoppingBag} label="خرید در انتظار تایید" value={stats.pending_sales_verification} color="#b45309" />
          <StatCard icon={BarChart3} label="مجموع فروش تاییدشده" value={stats.verified_sales_count} sub={faMoney(stats.total_verified_amount)} color="#166534" />
        </div>
      )}

      <div className="affiliate-console-msg-slot" aria-live="polite">
        {msg.text && (
          <div role={msg.type === 'error' ? 'alert' : 'status'} className="affiliate-console-alert" data-type={msg.type}>
            {msg.type === 'error' ? <AlertCircle size={16} aria-hidden="true" /> : <CheckCircle2 size={16} aria-hidden="true" />}
            <span>{msg.text}</span>
          </div>
        )}
      </div>

      <div className="affiliate-console-tabs" role="tablist" aria-label="بخش‌های کارتابل نمایندگی">
        {tabs.map((t) => {
          const Icon = t.icon;
          const active = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              role="tab"
              id={`affiliate-tab-${t.key}`}
              aria-selected={active}
              aria-controls={titleId}
              tabIndex={active ? 0 : -1}
              onKeyDown={(event) => {
                const index = tabs.indexOf(t);
                const next = { ArrowLeft: index + 1, ArrowRight: index - 1, Home: 0, End: tabs.length - 1 }[event.key];
                if (next === undefined) return;
                event.preventDefault();
                const target = event.currentTarget.parentElement.children[(next + tabs.length) % tabs.length];
                target.focus();
                target.click();
              }}
              className="affiliate-console-tab"
              data-active={active}
              onClick={() => {
                setTab(t.key);
                loadStats();
                if (['requests', 'upgrades'].includes(t.key)) loadRequests();
                if (t.key === 'directory') loadDirectory();
                if (t.key === 'sales') setSalesRevision(v => v + 1);
                if (t.key === 'odoo') loadOdoo();
              }}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{t.label}</span>
              {t.count !== undefined ? <span className="affiliate-console-count">{faNum(t.count)}</span> : null}
            </button>
          );
        })}
      </div>

      <section id={titleId} role="tabpanel" aria-labelledby={`affiliate-tab-${tab}`} tabIndex={0}>
      {tab === 'requests' && (
        <div className="affiliate-console-card">
          {requestError ? <LoadError text={requestError} onRetry={loadRequests} /> : requestsLoading && requests.length === 0 ? (
            <LoadState text="در حال دریافت درخواست‌ها…" />
          ) : pendingAgentRequests.length === 0 ? (
            <Empty icon={CheckCircle2} text="درخواست نمایندگی در انتظار بررسی وجود ندارد." />
          ) : (
            pendingAgentRequests.map((r) => <RequestCard key={r.id} r={r} onApprove={() => reviewRequest(r.id, 'approved')} onReject={() => openReject('request', r.id)} onFullProfile={() => setFullProfileFor({ id: r.user_id || r.user?.id, title: r.user?.full_name || r.full_name })} />)
          )}
        </div>
      )}

      {tab === 'sales' && (
        <div className="affiliate-console-card">
          <div className="affiliate-console-filter-row">
            {['pending', 'verified', 'rejected'].map((s) => (
              <button
                key={s}
                type="button"
                className="affiliate-console-pill"
                data-active={refStatusFilter === s}
                aria-pressed={refStatusFilter === s}
                onClick={() => {
                  if (s === refStatusFilter) return;
                  setReferralsLoading(true);
                  setRefStatusFilter(s);
                }}
              >
                {s === 'pending' ? 'در انتظار تایید' : s === 'verified' ? 'تاییدشده' : 'ردشده'}
              </button>
            ))}
          </div>
          {referralsLoading ? <LoadState text="در حال دریافت خریدها…" /> : salesError ? <LoadError text={salesError} onRetry={() => loadReferrals(refStatusFilter)} /> : referrals.length === 0 && !referralsLoading ? (
            <Empty text="رکوردی با این وضعیت وجود ندارد." />
          ) : (
            <div className="affiliate-scroll" role="region" tabIndex={0} aria-label={tab === 'sales' ? 'جدول خریدها' : 'جدول نمایندگان'}>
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

      {tab === 'upgrades' && (
        <div className="affiliate-console-card">
          {requestError ? <LoadError text={requestError} onRetry={loadRequests} /> : requestsLoading && requests.length === 0 ? (
            <LoadState text="در حال دریافت درخواست‌ها…" />
          ) : pendingManagerRequests.length === 0 ? (
            <Empty icon={Crown} text="درخواست ارتقایی در انتظار بررسی وجود ندارد." />
          ) : (
            pendingManagerRequests.map((r) => <RequestCard key={r.id} r={r} onApprove={() => reviewRequest(r.id, 'approved')} onReject={() => openReject('request', r.id)} onFullProfile={() => setFullProfileFor({ id: r.user_id || r.user?.id, title: r.user?.full_name || r.full_name })} showEvidence />)
          )}
        </div>
      )}

      {tab === 'directory' && (
        <div className="affiliate-console-card">
          <div className="affiliate-console-filter-row" role="group" aria-label="نتیجه بررسی">
            <button
              className="affiliate-console-pill"
              data-active={dirOutcomeFilter === ''}
              aria-pressed={dirOutcomeFilter === ''}
              onClick={() => { setDirOutcomeFilter(''); loadDirectory({ outcome: '' }); }}
            >
              همه
            </button>
            <button
              className="affiliate-console-pill"
              data-active={dirOutcomeFilter === 'approved'}
              aria-pressed={dirOutcomeFilter === 'approved'}
              onClick={() => { setDirOutcomeFilter('approved'); loadDirectory({ outcome: 'approved' }); }}
            >
              تایید شده ({faNum((directorySummary?.approved ?? 0))})
            </button>
            <button
              className="affiliate-console-pill"
              data-active={dirOutcomeFilter === 'rejected'}
              aria-pressed={dirOutcomeFilter === 'rejected'}
              onClick={() => { setDirOutcomeFilter('rejected'); loadDirectory({ outcome: 'rejected' }); }}
            >
              رد شده ({faNum((directorySummary?.rejected ?? 0))})
            </button>
            <span style={{ width: 1, height: 24, background: '#e2e8f0' }} />
            <button
              className="affiliate-console-pill"
              data-active={dirRoleFilter === 'agent'}
              aria-pressed={dirRoleFilter === 'agent'}
              onClick={() => { const v = dirRoleFilter === 'agent' ? '' : 'agent'; setDirRoleFilter(v); loadDirectory({ role: v }); }}
            >
              نماینده فروش ساده
            </button>
            <button
              className="affiliate-console-pill"
              data-active={dirRoleFilter === 'manager'}
              aria-pressed={dirRoleFilter === 'manager'}
              onClick={() => { const v = dirRoleFilter === 'manager' ? '' : 'manager'; setDirRoleFilter(v); loadDirectory({ role: v }); }}
            >
              مدیر فروش
            </button>
            <input
              style={{ ...inputStyle, maxWidth: 220, marginRight: 'auto' }}
              aria-label="جستجوی نام، موبایل یا کد معرف"
              placeholder="جستجوی نام، موبایل، کد معرف…"
              value={dirSearch}
              onChange={(e) => setDirSearch(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') loadDirectory(); }}
            />
            <button style={btnGhost} onClick={() => loadDirectory()} disabled={dirLoading}>
              <Search size={14} aria-hidden="true" /> {dirLoading ? 'در حال بارگذاری…' : 'جستجو'}
            </button>
          </div>

          {dirLoading ? <LoadState text="در حال دریافت فهرست نمایندگان…" /> : dirError ? (
            <LoadError text={dirError} onRetry={() => loadDirectory()} />
          ) : directoryRows.length === 0 ? (
            <Empty text="نماینده‌ای با این فیلترها یافت نشد." />
          ) : (
            <div className="affiliate-scroll" role="region" tabIndex={0} aria-label={tab === 'sales' ? 'جدول خریدها' : 'جدول نمایندگان'}>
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
                          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>{r.full_name || r.phone || `کاربر #${r.id}`}</div>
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
                        <td style={td} dir="ltr">{r.affiliate_role === 'manager' ? (r.agent_referral_code || r.sales_manager_code || '—') : '—'}</td>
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

      {tab === 'tools' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 14 }}>
          <div className="affiliate-console-card">
            <div style={cardTitle}><UserPlus size={18} color="#0284c7" /> ثبت دستی خرید تاییدشده</div>
            <form onSubmit={submitManualSale}>
              <FormRow label="شناسه نماینده (ID)" required>
                <input style={inputStyle} type="number" min="1" value={manualSale.agent_id} onChange={(e) => setManualSale({ ...manualSale, agent_id: e.target.value })} required />
              </FormRow>
              <FormRow label="نام مشتری" required>
                <input style={inputStyle} value={manualSale.customer_name} onChange={(e) => setManualSale({ ...manualSale, customer_name: e.target.value })} required />
              </FormRow>
              <FormRow label="موبایل مشتری" required>
                <input style={inputStyle} type="tel" dir="ltr" value={manualSale.customer_phone} onChange={(e) => setManualSale({ ...manualSale, customer_phone: e.target.value })} placeholder="09XXXXXXXXX" required />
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
          <div className="affiliate-console-card">
            <div style={cardTitle}><FileUp size={18} color="#0284c7" /> ایمپورت CSV</div>
            <div style={{ fontSize: 12.5, color: '#64748b', lineHeight: 1.9, marginBottom: 10 }}>
              ستون‌ها به ترتیب: کد معرف یا موبایل نماینده، نام مشتری، موبایل مشتری، محصول، مبلغ، شماره فاکتور، توضیحات — هر ردیف یک خط.
            </div>
            <form onSubmit={submitCsv}>
              <textarea
                style={{ ...inputStyle, minHeight: 120, fontFamily: 'monospace', direction: 'ltr', textAlign: 'left' }}
                aria-label="ردیف‌های خرید CSV"
                value={csvForm.csv_text}
                onChange={(e) => setCsvForm({ ...csvForm, csv_text: e.target.value })}
                placeholder={'KV5W3R,علی رضایی,09121110001,پکیج پرواز,1099000,INV-101,نمونه'}
                required
              />
              <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 13, color: 'var(--text-body)', margin: '10px 0' }}>
                <input type="checkbox" checked={csvForm.auto_verify} onChange={(e) => setCsvForm({ ...csvForm, auto_verify: e.target.checked })} />
                ثبت به‌صورت خرید واقعی تاییدشده
              </label>
              <button type="submit" style={btnPrimary}>ایمپورت رکوردها</button>
            </form>
          </div>
        </div>
      )}

      {tab === 'odoo' && (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 340px), 1fr))', gap: 14 }}>
          <div className="affiliate-console-card">
            <div style={cardTitle}><Plug size={18} color="#0284c7" /> تنظیمات پل ارتباطی Odoo API</div>
            {odooSettings && (
              <div style={{ ...highlightBox, marginBottom: 12 }}>
                وضعیت فعلی: <b>{odooSettings.status?.mode === 'odoo_api' ? 'متصل به Odoo API' : 'مستقل (ثبت دستی MVP)'}</b>
                <div style={{ fontSize: 12.5, marginTop: 4 }}>{odooSettings.status?.message}</div>
              </div>
            )}
            <form onSubmit={saveOdooSettings}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13.5, color: 'var(--text-body)', marginBottom: 12 }}>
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
          <div className="affiliate-console-card">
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

      {tab === 'payouts' && <AdminPayoutsTab onFlash={walletFlash} refreshRef={walletRefresh} />}
      {tab === 'finance' && <AdminFinanceReportTab onFlash={walletFlash} refreshRef={walletRefresh} />}
      {tab === 'commission' && <CommissionSettingsTab onFlash={flash} refreshRef={walletRefresh} />}
      {tab === 'assign' && <AssignManagerTab onFlash={flash} refreshRef={walletRefresh} />}
      </section>

      {fullProfileFor?.id && (
        <AgentFullProfileModal userId={fullProfileFor.id} title={fullProfileFor.title} onClose={() => setFullProfileFor(null)} />
      )}

      {rejectModal.id && (
        <dialog ref={dialog} className="affiliate-console-dialog" aria-labelledby="reject-heading" onCancel={closeReject} onClick={(event) => { if (event.target === event.currentTarget) closeReject(); }}>
          <form method="dialog" onSubmit={confirmReject} noValidate>
            <h2 id="reject-heading">رد درخواست / رکورد (دلیل الزامی)</h2>
            {rejectModal.kind === 'request' ? (
              <>
                <label htmlFor="reject-reason">دلیل رد (از لیست استاندارد)</label>
                <select
                  id="reject-reason"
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
                  <p className="affiliate-console-hint">
                    {rejectionReasons.find((r) => r.code === rejectModal.reasonCode)?.description}
                  </p>
                ) : null}
                {rejectModal.reasonCode === '__custom__' ? (
                  <label className="affiliate-console-field">
                    دلیل رد برای نمایش به کاربر
                    <textarea
                      style={{ minHeight: 80 }}
                      value={rejectModal.note}
                      onChange={(e) => setRejectModal({ ...rejectModal, note: e.target.value })}
                      placeholder="دلیل رد برای نمایش به کاربر…"
                    />
                  </label>
                ) : null}
              </>
            ) : (
              <label className="affiliate-console-field">
                دلیل رد برای نمایش به نماینده
                <textarea
                  style={{ minHeight: 80 }}
                  value={rejectModal.note}
                  onChange={(e) => setRejectModal({ ...rejectModal, note: e.target.value })}
                  placeholder="دلیل رد برای نمایش به نماینده…"
                  autoFocus
                />
              </label>
            )}
            {rejectError ? <p role="alert" className="affiliate-console-alert" data-type="error">{rejectError}</p> : null}
            <div className="affiliate-console-actions">
              <button type="submit" className="affiliate-console-btn" data-variant="danger">ثبت رد</button>
              <button type="button" className="affiliate-console-btn" onClick={closeReject}>انصراف</button>
            </div>
          </form>
        </dialog>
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
    <div className="affiliate-request-card">
      <div className="affiliate-request-summary">
        <div style={{ flex: '1 1 270px', minWidth: 0 }}>
          <div style={{ fontWeight: 700, color: 'var(--text-main)' }}>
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
                <ul style={{ margin: '6px 16px 0 0', padding: 0, fontSize: 12.5, color: 'var(--text-body)', listStyle: 'disc' }}>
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
        <div className="affiliate-request-actions">
          {showIdentity ? (<button style={btnGhost} aria-expanded={showCard} onClick={() => { setShowCard((v) => !v); setCardError(''); }}><Eye size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />{showCard ? 'پنهان‌کردن کارت ملی' : 'مشاهده کارت ملی'}</button>) : null}
          {onFullProfile ? (<button style={btnGhost} onClick={onFullProfile}><Eye size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />پرونده کامل</button>) : null}
          <button style={btnSuccessSm} onClick={onApprove}>
            <CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
            تایید
          </button>
          <button style={btnDangerSm} onClick={onReject}>رد با دلیل</button>
        </div>
      </div>
      {showIdentity && showCard ? (<div style={nationalIdPreviewWrap}><div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: 'var(--text-main)', fontSize: 13.5 }}><IdCard size={18} color="#0284c7" /><span>عکس کارت ملی متقاضی</span><span style={{ fontWeight: 400, color: '#64748b', fontSize: 12.5 }}>کد ملی تایپی: <span dir="ltr">{nationalCode || '—'}</span></span></div>{hasCard ? (<img src={`/api/admin/requests/${r.id}/national-id-card`} alt="عکس کارت ملی متقاضی" style={nationalIdPreviewImg} onError={() => setCardError('بارگذاری عکس کارت ملی انجام نشد.')} />) : (<div style={{ marginTop: 10, fontSize: 13, color: '#991b1b' }}>عکس کارت ملی برای این درخواست ثبت نشده است.</div>)}{cardError ? <div style={{ marginTop: 8, fontSize: 13, color: '#991b1b' }}>{cardError}</div> : null}</div>) : null}
    </div>
  );
}

function StatCard({ icon: Icon, label, value, sub, color }) {
  return (
    <div className="affiliate-stat">
      <div className="affiliate-stat-label"><span>{label}</span><Icon size={18} color={color} aria-hidden="true" /></div>
      <div className="affiliate-stat-value" style={{ color }}>{faNum(value)}</div>
      {sub ? <div className="affiliate-console-hint">{sub}</div> : null}
    </div>
  );
}

function Empty({ text, icon: Icon = Search }) {
  return <div className="affiliate-console-empty"><Icon size={24} aria-hidden="true" /><div>{text}</div></div>;
}

function LoadState({ text }) {
  return <div className="affiliate-console-empty" role="status"><RefreshCw size={22} className="spin-animate" aria-hidden="true" /><div>{text}</div></div>;
}

function LoadError({ text, onRetry }) {
  return <div className="affiliate-console-empty" role="alert"><AlertCircle size={22} /><div>{text}</div><button type="button" className="affiliate-console-btn" onClick={onRetry}>تلاش دوباره</button></div>;
}

function FormRow({ label, required, children }) {
  return (
    <label className="affiliate-console-field">
      <span>{label}{required && <span style={{ color: '#dc2626' }}> *</span>}</span>
      {children}
    </label>
  );
}

const cardTitle = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  fontWeight: 700,
  color: 'var(--text-main)',
  marginBottom: 12,
  fontSize: 14.5,
};

const nationalIdPreviewWrap = { marginTop: 10, border: '1px solid var(--border-color)', borderRadius: 12, padding: 12, background: 'var(--bg-surface-elevated)' };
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

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 12.5,
};

const th = {
  textAlign: 'right',
  padding: '8px 10px',
  background: 'var(--bg-surface-subtle)',
  color: 'var(--text-secondary)',
  fontWeight: 700,
  borderBottom: '1px solid var(--border-color)',
  whiteSpace: 'nowrap',
};

const td = {
  padding: '8px 10px',
  borderBottom: '1px solid var(--border-color)',
  color: 'var(--text-body)',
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
  color: 'var(--text-body)',
  border: '1px solid var(--border-color)',
  borderRadius: 10,
  padding: '7px 14px',
  fontSize: 13,
  cursor: 'pointer',
};

const inputStyle = {
  width: '100%',
  border: '1px solid var(--border-color)',
  borderRadius: 10,
  padding: '9px 12px',
  fontSize: 13.5,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
};