import React, { useState, useEffect, useCallback } from 'react';
import {
  Copy,
  Link2,
  UserPlus,
  ShoppingBag,
  CheckCircle2,
  RefreshCw,
  Crown,
  Users,
  Wallet,
  Clock,
  AlertCircle,
  XCircle,
  X,
  ChevronDown,
  FileText,
} from 'lucide-react';
import { api } from '../../services/api';
import { AgentRequestForm } from './AgentRequestForm';
import { ManagerUpgradeCard } from './ManagerUpgradeCard';
import { ContractGateModal } from './ContractGateModal';
import { WalletTab } from './WalletTab';
import { CustomerDetailsModal } from './CustomerDetailsModal';
import './AffiliatePanelView.css';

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

const ORDER_STATUS_MAP = {
  paid: { label: 'پرداخت شده', bg: '#dcfce7', color: '#166534' },
  pending: { label: 'در انتظار پرداخت', bg: '#fef9c3', color: '#854d0e' },
  failed: { label: 'ناموفق', bg: '#fee2e2', color: '#991b1b' },
  cancelled: { label: 'لغو شده', bg: '#f1f5f9', color: '#64748b' },
};

const COMMISSION_STATUS_MAP = {
  pending: { label: 'در انتظار تسویه (۱۴ روز)', bg: '#fef3c7', color: '#92400e' },
  settled: { label: 'تسویه شده', bg: '#dcfce7', color: '#166534' },
  reversed: { label: 'برگشت خورده', bg: '#fee2e2', color: '#991b1b' },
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
  const [overview, setOverview] = useState(null);
  const [expandedGroups, setExpandedGroups] = useState(new Set());
  const [expandedCustomers, setExpandedCustomers] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [contract, setContract] = useState({ required_level: null, accepted: true, checked: false });
  const [contractModalOpen, setContractModalOpen] = useState(false);
  const [customerDetailsTarget, setCustomerDetailsTarget] = useState(null);
  const [subView, setSubView] = useState('panel');

  // new sale form
  const [saleForm, setSaleForm] = useState(emptyForm);
  const [submittingSale, setSubmittingSale] = useState(false);
  const [showSaleForm, setShowSaleForm] = useState(false);


  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api('/me/dashboard');
      const effectiveRole = d?.user?.effective_role;
      const r = ['agent', 'manager', 'admin'].includes(effectiveRole)
        ? await api('/referrals/overview?scope=personal')
        : null;
      setDash(d);
      setOverview(r || null);
      if (r?.groups?.length) {
        const selfGroup = r.groups.find((g) => g.is_self) || r.groups[0];
        if (selfGroup) {
          setExpandedGroups((prev) => (prev.size === 0 ? new Set([selfGroup.agent_id]) : prev));
        }
      }
      const c = d?.contract || null;
      if (c && c.required_level) {
        const needAccept = !c.accepted;
        setContract({ required_level: c.required_level, accepted: !needAccept, checked: true });
        setContractModalOpen(needAccept && c.required_level === 'agent');
      } else {
        setContract({ required_level: null, accepted: true, checked: true });
        setContractModalOpen(false);
      }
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

  useEffect(() => {
    if (!showSaleForm) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setShowSaleForm(false);
    };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [showSaleForm]);

  const flash = (type, text) => {
    setMsg({ type, text });
    if (text) setTimeout(() => setMsg({ type: '', text: '' }), 6000);
  };

  const toggleSetValue = (setter, value) => {
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(value)) next.delete(value);
      else next.add(value);
      return next;
    });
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
        <button type="button" className="affiliate-panel__button affiliate-panel__button--primary" onClick={load}>تلاش مجدد</button>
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
  const rejectedAgentReq = dash?.rejected_requests?.agent_request || null;
  const rejectedManagerReq = dash?.rejected_requests?.manager_upgrade || null;

  const referralOrigin = typeof window !== 'undefined' ? window.location.origin : '';
  const agentReferralCode = user.agent_referral_code || '';
  const initialSalesManagerCode = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('smc') || '' : '';
  // این صفحه فقط فعالیت شخصی نماینده را نشان می‌دهد؛ داده‌های تیم مدیر فروش در «تیم فروش من» است.
  const groups = (overview?.groups || []).filter((g) => g.is_self);
  // برای مدیر فروش، کیف پول و تسویه به صفحه مستقل «گزارش مالی و تسویه‌حساب» منتقل شده است.
  const showWalletTab = !isManager;
  const effectiveSubView = showWalletTab ? subView : 'panel';

  return (
    <>
      {/* پاپ‌آپ جزئیات کامل مشتری معرفی‌شده */}
      {customerDetailsTarget && (
        <CustomerDetailsModal
          agentId={customerDetailsTarget.agentId}
          customerKey={customerDetailsTarget.customerKey}
          customerName={customerDetailsTarget.customerName}
          onClose={() => setCustomerDetailsTarget(null)}
        />
      )}

      {/* پاپ‌آپ قرارداد نمایندگی (سطح ۱)؛ قرارداد مدیر فروش در «پنل مدیر فروش» است */}
      {contractModalOpen && contract?.required_level === 'agent' && !contract.accepted && (
        <ContractGateModal
          level="agent"
          onAccepted={() => {
            setContractModalOpen(false);
            load();
          }}
        />
      )}

      <div className="affiliate-panel" dir="rtl">
      <div className="affiliate-panel__header">
        <div className="affiliate-panel__welcome">
          <div className="affiliate-panel__title-row">
            {role === 'manager' ? <Crown size={22} /> : <Users size={22} />}
            <h2>پنل نمایندگی و فروش کارویتا</h2>
          </div>
          <p>خوش آمدید، {user.full_name || 'کاربر عزیز'}</p>
          <span style={{ ...badgeStyle, background: badge.bg, color: badge.color }}>{badge.label}</span>
        </div>
        {isAgent && agentReferralCode && (
          <div className="affiliate-panel__referral">
            <div>
              <span className="affiliate-panel__referral-label">{role === 'manager' ? 'کد معرف یکپارچه مدیر فروش' : 'کد معرف نمایندگی شما'}</span>
              <code dir="ltr">{agentReferralCode}</code>
              <span className="affiliate-panel__referral-hint">{role === 'manager' ? 'یک کد برای دعوت مشتری مستقیم و جذب نماینده زیرمجموعه' : 'کد معرف تصادفی و یکتای نمایندگی شما'}</span>
            </div>
            <div className="affiliate-panel__referral-actions">
              <button type="button" className="affiliate-panel__button affiliate-panel__button--secondary" onClick={() => copyToClipboard(agentReferralCode, 'code')}>
                <Copy size={14} /> کپی کد
              </button>
              <button type="button" className="affiliate-panel__button affiliate-panel__button--secondary" onClick={() => copyToClipboard(`${referralOrigin}/?ref=${agentReferralCode}`, 'link')}>
                <Link2 size={14} /> کپی لینک دعوت نمایندگی
              </button>
            </div>
          </div>
        )}
      </div>

      {user.referral_code && user.referral_code_active === false && (
        <div
          style={{
            ...alertBox,
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            marginBottom: '12px',
            background: '#fffbeb',
            color: '#92400e',
            border: '1px solid #fde68a',
          }}
        >
          <AlertCircle size={15} style={{ flexShrink: 0 }} />
          <span>
            کد همکاری در فروش شما (<code dir="ltr">{user.referral_code}</code>) غیرفعال شده است؛ برای معرفی
            مشتریان جدید از کد معرف نمایندگی خود استفاده کنید.
          </span>
        </div>
      )}

      {isManager && contract?.required_level === 'manager' && !contract.accepted && (
        <div
          style={{
            ...alertBox,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            flexWrap: 'wrap',
            marginBottom: '12px',
            background: '#fffbeb',
            color: '#92400e',
            border: '1px solid #fde68a',
          }}
        >
          <AlertCircle size={16} style={{ flexShrink: 0 }} />
          <span style={{ flex: '1 1 260px' }}>
            قرارداد مدیریت فروش (سطح ۲) هنوز پذیرفته نشده است؛ متن و پذیرش آن در «پنل مدیر فروش» قرار دارد.
          </span>
          <button
            type="button"
            className="affiliate-panel__button affiliate-panel__button--primary"
            onClick={() => { window.location.href = '/dashboard?tab=affiliate-team'; }}
          >
            رفتن به پنل مدیر فروش
          </button>
        </div>
      )}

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
        <AgentRequestForm
          openRequest={openAgentReq}
          rejectedRequest={rejectedAgentReq}
          purchaseCount={progress.confirmed_purchases_count || 0}
          requiredPurchases={progress.required_for_agent ?? 0}
          eligible={progress.eligible_for_agent_request}
          onSubmitted={load}
          initialSalesManagerCode={initialSalesManagerCode}
        />
      )}

      {/* حالت pending_agent */}
      {role === 'pending_agent' && (
        <div className="affiliate-panel__card" style={{ borderColor: '#fcd34d', background: '#fffbeb' }}>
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
          <div className="affiliate-panel__tabs" role="tablist" aria-label="بخش‌های پنل نمایندگی" style={showWalletTab ? undefined : { gridTemplateColumns: 'minmax(0, 1fr)' }}>
            <button type="button" role="tab" aria-selected={effectiveSubView === 'panel'} className={`affiliate-panel__tab${effectiveSubView === 'panel' ? ' is-active' : ''}`} onClick={() => setSubView('panel')}>
              <Users size={16} /> پنل نمایندگی
            </button>
            {showWalletTab && (
              <button type="button" role="tab" aria-selected={effectiveSubView === 'wallet'} className={`affiliate-panel__tab${effectiveSubView === 'wallet' ? ' is-active' : ''}`} onClick={() => setSubView('wallet')}>
                <Wallet size={16} /> کیف پول و تسویه
              </button>
            )}
          </div>
          {effectiveSubView === 'wallet' ? (
            <WalletTab />
          ) : (
          <>
            <div className="affiliate-panel__work-grid">
            {role === 'agent' && (
              <ManagerUpgradeCard className="affiliate-panel__card" progress={progress} openRequest={openManagerReq} rejectedRequest={rejectedManagerReq} onSubmitted={load} />
            )}

            <div className="affiliate-panel__card affiliate-panel__sale-card">
              <div className="affiliate-panel__section-heading">
                <ShoppingBag size={20} />
                <h3>ثبت مشتری و خرید جدید</h3>
              </div>
              <p className="affiliate-panel__description">مشخصات مشتری و خرید او را برای بررسی و تأیید ثبت کنید.</p>
              <button type="button" className="affiliate-panel__button affiliate-panel__button--primary" onClick={() => setShowSaleForm(true)}>
                <UserPlus size={16} /> ثبت مشتری / فروش جدید
              </button>
            </div>
          </div>

          {showSaleForm && (
            <div className="affiliate-panel__overlay" onClick={() => setShowSaleForm(false)}>
              <div
                className="affiliate-panel__modal"
                role="dialog"
                aria-modal="true"
                aria-labelledby="affiliate-sale-modal-title"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="affiliate-panel__modal-head">
                  <div className="affiliate-panel__modal-icon"><UserPlus size={20} /></div>
                  <div>
                    <h3 id="affiliate-sale-modal-title">ثبت مشتری و خرید جدید</h3>
                    <p>مشخصات مشتری و خرید او را برای بررسی و تأیید ثبت کنید.</p>
                  </div>
                  <button type="button" className="affiliate-panel__modal-close" aria-label="بستن" onClick={() => setShowSaleForm(false)}>
                    <X size={18} />
                  </button>
                </div>
                <form className="affiliate-panel__form" onSubmit={submitSale}>
                  <FormRow label="نام مشتری" required>
                    <input
                      value={saleForm.customer_name}
                      onChange={(e) => setSaleForm({ ...saleForm, customer_name: e.target.value })}
                      required
                    />
                  </FormRow>
                  <FormRow label="شماره موبایل مشتری" required>
                    <input
                      value={saleForm.customer_phone}
                      onChange={(e) => setSaleForm({ ...saleForm, customer_phone: e.target.value })}
                      placeholder="09XXXXXXXXX"
                      required
                    />
                  </FormRow>
                  <FormRow label="محصول / سرویس خریداری‌شده" required>
                    <input
                      value={saleForm.product_name}
                      onChange={(e) => setSaleForm({ ...saleForm, product_name: e.target.value })}
                      placeholder="مثلاً: پکیج پرواز کارویتا"
                      required
                    />
                  </FormRow>
                  <FormRow label="مبلغ فاکتور (تومان)">
                    <input
                      type="number"
                      min="0"
                      value={saleForm.invoice_amount}
                      onChange={(e) => setSaleForm({ ...saleForm, invoice_amount: e.target.value })}
                    />
                  </FormRow>
                  <FormRow label="شماره فاکتور / کد پیگیری">
                    <input
                      value={saleForm.invoice_ref}
                      onChange={(e) => setSaleForm({ ...saleForm, invoice_ref: e.target.value })}
                    />
                  </FormRow>
                  <FormRow label="لینک تصویر رسید (اختیاری)">
                    <input
                      value={saleForm.receipt_url}
                      onChange={(e) => setSaleForm({ ...saleForm, receipt_url: e.target.value })}
                      placeholder="https://"
                    />
                  </FormRow>
                  <FormRow label="توضیحات (اختیاری)">
                    <textarea
                      value={saleForm.notes}
                      onChange={(e) => setSaleForm({ ...saleForm, notes: e.target.value })}
                    />
                  </FormRow>
                  <div className="affiliate-panel__form-actions">
                    <button type="submit" className="affiliate-panel__button affiliate-panel__button--primary" disabled={submittingSale}>
                      {submittingSale ? 'در حال ثبت…' : 'ثبت مشتری'}
                    </button>
                    <button type="button" className="affiliate-panel__button affiliate-panel__button--secondary" onClick={() => setShowSaleForm(false)}>انصراف</button>
                  </div>
                </form>
              </div>
            </div>
          )}

          <div className="affiliate-panel__card affiliate-panel__history">
            <div className="affiliate-panel__history-header">
              <div className="affiliate-panel__section-heading">
                <ShoppingBag size={20} />
                <h3>تاریخچه معرفی‌ها</h3>
                <span>{faNum(groups.reduce((s, g) => s + g.customers_count, 0))} مشتری</span>
              </div>
              <button type="button" className="affiliate-panel__button affiliate-panel__button--secondary" onClick={load}>
                <RefreshCw size={14} /> بروزرسانی
              </button>
            </div>
            {groups.length === 0 || groups.every((g) => g.customers_count === 0) ? (
              <div className="affiliate-panel__empty">
                <ShoppingBag size={36} color="#cbd5e1" />
                <p>هنوز مشتری‌ای ثبت نکرده‌اید.</p>
              </div>
            ) : (
              <div className="affiliate-panel__tree">
                {groups.map((g) => {
                  const gOpen = expandedGroups.has(g.agent_id);
                  const gKey = `g${g.agent_id}`;
                  const commissionBadge =
                    g.commission_total > 0
                      ? { bg: '#dcfce7', color: '#166534' }
                      : g.customers_count > 0
                        ? { bg: '#f1f5f9', color: '#94a3b8' }
                        : null;
                  return (
                    <div key={g.agent_id} className={`affiliate-panel__agent-group${g.is_self ? ' affiliate-panel__agent-group--self' : ''}`}>
                      <button
                        type="button"
                        className="affiliate-panel__agent-toggle"
                        onClick={() => toggleSetValue(setExpandedGroups, g.agent_id)}
                        aria-expanded={gOpen}
                      >
                        <ChevronDown size={16} className="affiliate-panel__chevron" />
                        <div className="affiliate-panel__agent-meta">
                          <div className="affiliate-panel__agent-name">
                            {g.is_self ? 'مشتریان من' : g.name}
                            <span dir="ltr" className="affiliate-panel__agent-code">{g.agent_referral_code || ''}</span>
                          </div>
                          <div className="affiliate-panel__agent-sub">
                            {!g.is_self && g.mobile && <span dir="ltr">{g.mobile}</span>}
                            <span>{faNum(g.customers_count)} مشتری</span>
                            {g.paying_customers_count > 0 && (
                              <span>{faNum(g.paying_customers_count)} خریدار</span>
                            )}
                            <span className="affiliate-panel__agent-commission">
                              پورسانت: <b>{faMoney(g.commission_total)}</b>
                            </span>
                            {g.commission_pending > 0 && (
                              <span className="affiliate-panel__agent-pending">({faMoney(g.commission_pending)} در انتظار تسویه)</span>
                            )}
                          </div>
                        </div>
                      </button>
                      {gOpen && (
                        <div className="affiliate-panel__customers">
                          {g.customers.length === 0 ? (
                            <div className="affiliate-panel__tree-empty">مشتری‌ای برای این نماینده ثبت نشده است.</div>
                          ) : (
                            g.customers.map((c) => {
                              const cKey = `${gKey}:${c.key}`;
                              const cOpen = expandedCustomers.has(cKey);
                              const cCommission =
                                c.commission_total > 0
                                  ? { bg: '#dcfce7', color: '#166534' }
                                  : null;
                              return (
                                <div key={cKey} className="affiliate-panel__customer-row">
                                  <div className="affiliate-panel__customer-row-head">
                                    <button
                                      type="button"
                                      className="affiliate-panel__customer-toggle"
                                      onClick={() => toggleSetValue(setExpandedCustomers, cKey)}
                                      aria-expanded={cOpen}
                                    >
                                      <ChevronDown size={14} className="affiliate-panel__chevron" />
                                      <div className="affiliate-panel__customer-meta">
                                        <div className="affiliate-panel__customer-name">
                                          {c.name || 'مشتری مهمان'}
                                          <span dir="ltr" className="affiliate-panel__customer-mobile">{c.mobile}</span>
                                        </div>
                                        <div className="affiliate-panel__customer-sub">
                                          <span>{faNum(c.purchases_count)} خرید</span>
                                          {c.paid_purchases_count > 0 && (
                                            <span>{faNum(c.paid_purchases_count)} پرداخت‌شده</span>
                                          )}
                                          <span className="affiliate-panel__customer-amount">
                                            جمع مبالغ پرداختی: <b>{faMoney(c.total_paid_amount)}</b>
                                          </span>
                                          {cCommission && (
                                            <span className="affiliate-panel__customer-commission">
                                              {faMoney(c.commission_total)} پورسانت
                                            </span>
                                          )}
                                        </div>
                                      </div>
                                    </button>
                                    <button
                                      type="button"
                                      className="affiliate-panel__button affiliate-panel__button--secondary affiliate-panel__customer-details-btn"
                                      onClick={() =>
                                        setCustomerDetailsTarget({
                                          agentId: g.agent_id,
                                          customerKey: c.key,
                                          customerName: c.name || c.mobile || 'مشتری',
                                        })
                                      }
                                      title="نمایش اطلاعات کامل پروفایل، شرکت، سفارش‌ها و اشتراک‌ها"
                                    >
                                      <FileText size={14} /> نمایش اطلاعات
                                    </button>
                                  </div>
                                  {cOpen && (
                                    <div className="affiliate-panel__purchases">
                                      {c.registered_at && (
                                        <div className="affiliate-panel__purchase-extra">
                                          <span>تاریخ ثبت: {formatDate(c.registered_at)}</span>
                                          {c.national_code_masked && (
                                            <span dir="ltr">کد ملی: {c.national_code_masked}</span>
                                          )}
                                          {!c.is_platform_user && (
                                            <span className="affiliate-panel__purchase-extra-note">(مشتری دستی — بدون حساب کاربری)</span>
                                          )}
                                        </div>
                                      )}
                                      {c.purchases.length === 0 ? (
                                        <div className="affiliate-panel__tree-empty">خریدی ثبت نشده است.</div>
                                      ) : (
                                        <div className="affiliate-panel__table-wrap">
                                          <table className="affiliate-panel__table">
                                            <thead>
                                              <tr className="affiliate-panel__tr">
                                                <th className="affiliate-panel__th">محصول</th>
                                                <th className="affiliate-panel__th">مبلغ</th>
                                                <th className="affiliate-panel__th">وضعیت</th>
                                                <th className="affiliate-panel__th">پورسانت شما</th>
                                                <th className="affiliate-panel__th">فاکتور</th>
                                                <th className="affiliate-panel__th">تاریخ</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {c.purchases.map((p) => {
                                                const st = p.kind === 'order'
                                                  ? (ORDER_STATUS_MAP[p.status] || ORDER_STATUS_MAP.pending)
                                                  : (STATUS_BADGES[p.status] || STATUS_BADGES.pending);
                                                const StIcon = st.icon || Clock;
                                                const comm = p.commission_status && p.commission_amount > 0
                                                  ? (COMMISSION_STATUS_MAP[p.commission_status] || COMMISSION_STATUS_MAP.settled)
                                                  : null;
                                                return (
                                                  <tr key={`${p.kind}-${p.id}`}>
                                                    <td>{p.title}</td>
                                                    <td className="affiliate-panel__amount" dir="ltr">{faMoney(p.amount)}</td>
                                                    <td>
                                                      <span style={{ ...badgeStyle, background: st.bg, color: st.color }}>
                                                        <StIcon size={13} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                                                        {st.label}
                                                      </span>
                                                    </td>
                                                    <td>
                                                      {comm ? (
                                                        <>
                                                          <div dir="ltr" className="affiliate-panel__commission-amount">{faMoney(p.commission_amount)}</div>
                                                          <span className="affiliate-panel__commission-status" style={{ background: comm.bg, color: comm.color }}>
                                                            {comm.label}
                                                          </span>
                                                        </>
                                                      ) : (
                                                        <span className="affiliate-panel__commission-none">—</span>
                                                      )}
                                                    </td>
                                                    <td>{p.invoice_ref || '—'}</td>
                                                    <td>{formatDate(p.date)}</td>
                                                  </tr>
                                                );
                                              })}
                                            </tbody>
                                          </table>
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
          </>
          )}
        </>
      )}
    </div>
  </>
  );
}

function FormRow({ label, required, children }) {
  return (
    <label>
      <span>{label}{required && <span style={{ color: '#dc2626' }}> *</span>}</span>
      {children}
    </label>
  );
}

const badgeStyle = { display: 'inline-flex', alignItems: 'center', padding: '4px 10px', borderRadius: 16, fontSize: 12, fontWeight: 700 };
const alertBox = { borderRadius: 8, padding: '12px 16px', fontSize: 13 };
