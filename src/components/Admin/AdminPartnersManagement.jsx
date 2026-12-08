import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Settings,
  Wallet,
  Banknote,
  Search,
  RefreshCw,
  Plus,
  Eye,
  X,
  CheckCircle2,
  AlertCircle,
  Award,
  Save,
  CreditCard,
  UserPlus,
  Clock,
  XCircle,
  Archive,
} from 'lucide-react';
import { api } from '../../services/api';

const money = (n) => Number(n || 0).toLocaleString('fa-IR') + ' تومان';
const formatDate = (d) => (d ? new Date(d).toLocaleDateString('fa-IR') : '—');

const PARTNER_STATUS_MAP = {
  pending: { label: 'در انتظار تایید', bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706' },
  active: { label: 'نماینده رسمی (فعال)', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  inactive: { label: 'غیرفعال', bg: 'rgba(100, 116, 139, 0.14)', color: '#64748b' },
  suspended: { label: 'معلق', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
  rejected: { label: 'رد شده', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
  former: { label: 'نماینده سابق', bg: 'rgba(100, 116, 139, 0.14)', color: '#64748b' },
};

const COMMISSION_STATUS_MAP = {
  pending: { label: 'در انتظار تایید', bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706' },
  approved: { label: 'تایید شده', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  paid: { label: 'تسویه شده', bg: 'rgba(59, 130, 246, 0.14)', color: '#2563eb' },
  cancelled: { label: 'لغو شده', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
};

const PAYOUT_STATUS_MAP = {
  pending: { label: 'در حال بررسی', bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706' },
  paid: { label: 'پرداخت شده', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  rejected: { label: 'رد شده', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
};

function StatusPill({ status, map }) {
  const item = map[status] || { label: status || '—', bg: 'rgba(100, 116, 139, 0.14)', color: '#64748b' };
  return (
    <span
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        padding: '3px 10px',
        borderRadius: '999px',
        fontSize: '0.76rem',
        fontWeight: 600,
        background: item.bg,
        color: item.color,
        whiteSpace: 'nowrap',
      }}
    >
      {item.label}
    </span>
  );
}

export function AdminPartnersManagement() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [subTab, setSubTab] = useState('partners'); // partners | payouts | settings
  const [partners, setPartners] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [settings, setSettings] = useState({
    enabled: true,
    default_commission_rate: 10,
    min_payout_amount: 500000,
    commission_on_renewals: true,
    auto_approve_commissions: true,
  });

  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('all');

  // Add Partner Modal
  const [showAddModal, setShowAddModal] = useState(false);
  const [newUserId, setNewUserId] = useState('');
  const [newCustomRate, setNewCustomRate] = useState('');
  const [creatingPartner, setCreatingPartner] = useState(false);

  // Settings saving
  const [savingSettings, setSavingSettings] = useState(false);

  // Partner Detail Modal
  const [selectedPartnerId, setSelectedPartnerId] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailData, setDetailData] = useState(null);
  const [detailTab, setDetailTab] = useState('overview'); // overview | commissions | referrals | payout

  // Edit Partner inside modal
  const [editStatus, setEditStatus] = useState('active');
  const [editRate, setEditRate] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [savingPartner, setSavingPartner] = useState(false);

  // Commission status update
  const [updatingCommissionId, setUpdatingCommissionId] = useState(null);

  // Pending partner applications (approval workflow)
  const [pendingApplications, setPendingApplications] = useState([]);
  const [reviewingId, setReviewingId] = useState(null);
  const [rejectTargetId, setRejectTargetId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');

  // Create Payout inside modal
  const [payoutAmount, setPayoutAmount] = useState('');
  const [payoutTracking, setPayoutTracking] = useState('');
  const [payoutMethod, setPayoutMethod] = useState('کارت به کارت / شبا');
  const [payoutNotes, setPayoutNotes] = useState('');
  const [creatingPayout, setCreatingPayout] = useState(false);

  // تسویه فقط با مقصد مشخص: کارت و شبا هر دو باید ثبت شده باشند
  const payoutPartner = detailData?.partner || {};
  const payoutBankOk = Boolean(
    String(payoutPartner.bank_card_number || '').trim() && String(payoutPartner.iban || '').trim()
  );

  const showToast = (text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [partnersRes, settingsRes, payoutsRes, pendingRes] = await Promise.all([
        api('/admin/partners'),
        api('/admin/partners/settings'),
        api('/admin/partners/payouts'),
        api('/admin/partners/pending-count').catch(() => ({ count: 0, pending: [] })),
      ]);
      setPartners(partnersRes?.partners || []);
      if (settingsRes?.settings) {
        setSettings(settingsRes.settings);
      }
      setPayouts(payoutsRes?.payouts || []);
      setPendingApplications(pendingRes?.pending || []);
    } catch (err) {
      setError(err.message || 'خطا در بارگذاری اطلاعات مدیریت نمایندگی');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const openPartnerDetail = async (partnerId) => {
    setSelectedPartnerId(partnerId);
    setDetailLoading(true);
    setDetailTab('overview');
    try {
      const res = await api(`/admin/partners/${partnerId}`);
      setDetailData(res);
      setEditStatus(res?.partner?.status || 'active');
      setEditRate(
        res?.partner?.custom_commission_rate !== null && res?.partner?.custom_commission_rate !== undefined
          ? String(res.partner.custom_commission_rate)
          : ''
      );
      setEditNotes(res?.partner?.notes || '');
      setPayoutAmount(
        res?.summary?.available_for_payout ? String(res.summary.available_for_payout) : ''
      );
      setPayoutTracking('');
      setPayoutNotes('');
    } catch (err) {
      showToast(err.message || 'خطا در دریافت جزئیات نماینده', 'error');
      setSelectedPartnerId(null);
    } finally {
      setDetailLoading(false);
    }
  };

  const handleCreatePartner = async (e) => {
    e.preventDefault();
    const uid = Number(newUserId);
    if (!uid || uid <= 0) {
      return showToast('لطفاً شناسه عددی معتبر کاربر را وارد کنید.', 'error');
    }
    setCreatingPartner(true);
    try {
      const payload = { user_id: uid };
      if (newCustomRate.trim() !== '') {
        payload.custom_commission_rate = Number(newCustomRate);
      }
      await api('/admin/partners', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('نماینده جدید با موفقیت ثبت شد.');
      setShowAddModal(false);
      setNewUserId('');
      setNewCustomRate('');
      await loadAll();
    } catch (err) {
      showToast(err.message || 'خطا در ثبت نماینده جدید', 'error');
    } finally {
      setCreatingPartner(false);
    }
  };

  const handleSaveSettings = async (e) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      const res = await api('/admin/partners/settings', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: Boolean(settings.enabled),
          default_commission_rate: Number(settings.default_commission_rate),
          min_payout_amount: Number(settings.min_payout_amount),
          commission_on_renewals: Boolean(settings.commission_on_renewals),
          auto_approve_commissions: Boolean(settings.auto_approve_commissions),
        }),
      });
      if (res?.settings) setSettings(res.settings);
      showToast('تنظیمات سراسری نمایندگی ذخیره شد.');
    } catch (err) {
      showToast(err.message || 'خطا در ذخیره تنظیمات', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleUpdatePartner = async (e) => {
    e.preventDefault();
    if (!selectedPartnerId) return;
    setSavingPartner(true);
    try {
      const payload = {
        status: editStatus,
        custom_commission_rate: editRate.trim() === '' ? null : Number(editRate),
        notes: editNotes.trim(),
      };
      await api(`/admin/partners/${selectedPartnerId}`, {
        method: 'PATCH',
        body: JSON.stringify(payload),
      });
      showToast('مشخصات نماینده بروزرسانی شد.');
      await Promise.all([openPartnerDetail(selectedPartnerId), loadAll()]);
    } catch (err) {
      showToast(err.message || 'خطا در بروزرسانی نماینده', 'error');
    } finally {
      setSavingPartner(false);
    }
  };

  const handleCommissionStatus = async (commissionId, status) => {
    setUpdatingCommissionId(commissionId);
    try {
      await api(`/admin/partners/commissions/${commissionId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      showToast('وضعیت پورسانت بروزرسانی شد.');
      if (selectedPartnerId) {
        await Promise.all([openPartnerDetail(selectedPartnerId), loadAll()]);
      }
    } catch (err) {
      showToast(err.message || 'خطا در تغییر وضعیت پورسانت', 'error');
    } finally {
      setUpdatingCommissionId(null);
    }
  };

  const handleCreatePayout = async (e) => {
    e.preventDefault();
    if (!selectedPartnerId) return;
    if (!payoutBankOk) {
      showToast('برای ثبت تسویه، ابتدا شماره کارت و شبا نماینده باید ثبت شده باشند.', 'error');
      return;
    }
    setCreatingPayout(true);
    try {
      const payload = {
        tracking_code: payoutTracking.trim(),
        payment_method: payoutMethod.trim() || 'کارت به کارت / شبا',
        notes: payoutNotes.trim(),
        status: 'paid',
      };
      if (payoutAmount.trim() !== '') {
        payload.amount = Number(payoutAmount);
      }
      await api(`/admin/partners/${selectedPartnerId}/payouts`, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      showToast('تسویه با موفقیت ثبت شد.');
      await Promise.all([openPartnerDetail(selectedPartnerId), loadAll()]);
    } catch (err) {
      showToast(err.message || 'خطا در ثبت تسویه', 'error');
    } finally {
      setCreatingPayout(false);
    }
  };

  const handleApproveApplication = async (partnerId) => {
    setReviewingId(partnerId);
    try {
      await api(`/admin/partners/${partnerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'active', rejection_reason: null }),
      });
      showToast('درخواست نمایندگی تایید شد و تگ «نماینده رسمی» برای کاربر فعال شد.');
      await loadAll();
      try {
        window.dispatchEvent(new Event('partner-updated'));
      } catch {}
    } catch (err) {
      showToast(err.message || 'خطا در تایید درخواست نمایندگی', 'error');
    } finally {
      setReviewingId(null);
    }
  };

  const handleRejectApplication = async (partnerId) => {
    setReviewingId(partnerId);
    try {
      await api(`/admin/partners/${partnerId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status: 'rejected', rejection_reason: rejectReason.trim() || null }),
      });
      showToast('درخواست نمایندگی رد شد و پیام آن در پنل کاربر نمایش داده می‌شود.');
      setRejectTargetId(null);
      setRejectReason('');
      await loadAll();
      try {
        window.dispatchEvent(new Event('partner-updated'));
      } catch {}
    } catch (err) {
      showToast(err.message || 'خطا در رد درخواست نمایندگی', 'error');
    } finally {
      setReviewingId(null);
    }
  };

  const activePartners = partners.filter((p) => p.status !== 'former');
  const formerPartners = partners.filter((p) => p.status === 'former');

  const filteredPartners = activePartners.filter((p) => {
    if (statusFilter !== 'all' && p.status !== statusFilter) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const userName = (p.display_name || [p.user?.first_name, p.user?.last_name].filter(Boolean).join(' ')).toLowerCase();
    const mobile = (p.display_mobile || '').toLowerCase();
    const code = (p.referral_code || '').toLowerCase();
    return (
      userName.includes(q) ||
      mobile.includes(q) ||
      code.includes(q) ||
      String(p.user_id).includes(q) ||
      String(p.id).includes(q)
    );
  });

  const filteredFormerPartners = formerPartners.filter((p) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.trim().toLowerCase();
    const name = (p.display_name || p.former_name || '').toLowerCase();
    const mobile = (p.former_mobile || '').toLowerCase();
    const code = (p.referral_code || '').toLowerCase();
    return (
      name.includes(q) ||
      mobile.includes(q) ||
      code.includes(q) ||
      String(p.user_id).includes(q) ||
      String(p.id).includes(q)
    );
  });

  const totalActive = activePartners.filter((p) => p.status === 'active').length;
  const totalAvailable = activePartners.reduce((s, p) => s + Number(p.summary?.available_for_payout || 0), 0);
  const totalPaid = activePartners.reduce((s, p) => s + Number(p.summary?.total_paid_out || 0), 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {toast && (
        <div
          className={`alert ${toast.type === 'error' ? 'error' : 'success'}`}
          style={{ display: 'flex', alignItems: 'center', gap: '8px', borderRadius: '12px' }}
        >
          {toast.type === 'error' ? <AlertCircle size={18} /> : <CheckCircle2 size={18} />}
          <span>{toast.text}</span>
        </div>
      )}

      {error && (
        <div className="alert error" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <AlertCircle size={18} />
          <span>{error}</span>
        </div>
      )}

      {/* Admin notification: pending partner applications */}
      {pendingApplications.length > 0 && (
        <div
          className="alert"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
            borderRadius: '12px',
            border: '1px solid rgba(245, 158, 11, 0.45)',
            background: 'rgba(245, 158, 11, 0.08)',
            color: 'var(--text-main)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Clock size={19} color="#d97706" />
            <span>
              <b>{pendingApplications.length.toLocaleString('fa-IR')}</b> درخواست نمایندگی در انتظار تایید شماست؛ تا تایید
              نشود کاربر به عنوان نماینده شناخته نمی‌شود و تگ «نماینده رسمی» را نمی‌گیرد.
            </span>
          </div>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setSubTab('applications')}
            style={{ padding: '8px 16px', borderRadius: '10px', fontSize: '0.85rem' }}
          >
            بررسی و تایید درخواست‌ها
          </button>
        </div>
      )}

      {/* Top Actions & Stats */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className={subTab === 'applications' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setSubTab('applications')}
            style={{
              padding: '9px 16px',
              borderRadius: '10px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              position: 'relative',
              borderColor: pendingApplications.length > 0 ? 'rgba(245, 158, 11, 0.6)' : undefined,
            }}
          >
            <UserPlus size={16} />
            <span>درخواست‌های در انتظار تایید ({pendingApplications.length.toLocaleString('fa-IR')})</span>
          </button>
          <button
            type="button"
            className={subTab === 'partners' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setSubTab('partners')}
            style={{ padding: '9px 16px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Users size={16} />
            <span>نمایندگان ({activePartners.length.toLocaleString('fa-IR')})</span>
          </button>
          <button
            type="button"
            className={subTab === 'former' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setSubTab('former')}
            style={{ padding: '9px 16px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Archive size={16} />
            <span>نمایندگان سابق ({formerPartners.length.toLocaleString('fa-IR')})</span>
          </button>
          <button
            type="button"
            className={subTab === 'payouts' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setSubTab('payouts')}
            style={{ padding: '9px 16px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Banknote size={16} />
            <span>کل تسویه‌ها ({payouts.length.toLocaleString('fa-IR')})</span>
          </button>
          <button
            type="button"
            className={subTab === 'settings' ? 'btn-primary' : 'btn-secondary'}
            onClick={() => setSubTab('settings')}
            style={{ padding: '9px 16px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Settings size={16} />
            <span>تنظیمات سراسری</span>
          </button>
        </div>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn-secondary"
            onClick={loadAll}
            style={{ padding: '9px 14px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
            <span>بروزرسانی</span>
          </button>
          <button
            type="button"
            className="btn-primary"
            onClick={() => setShowAddModal(true)}
            style={{ padding: '9px 16px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Plus size={16} />
            <span>افزودن نماینده</span>
          </button>
        </div>
      </div>

      {/* Summary Stats */}
      <div className="stats admin-stats">
        <div className="stat">
          <span><Award /></span>
          <div>
            <b>{activePartners.length.toLocaleString('fa-IR')}</b>
            <small>کل نمایندگان</small>
          </div>
        </div>
        <div className="stat">
          <span><Users /></span>
          <div>
            <b>{totalActive.toLocaleString('fa-IR')}</b>
            <small>نمایندگان فعال</small>
          </div>
        </div>
        <div className="stat">
          <span><Wallet /></span>
          <div>
            <b>{money(totalAvailable)}</b>
            <small>بستانکاری قابل تسویه</small>
          </div>
        </div>
        <div className="stat">
          <span><Banknote /></span>
          <div>
            <b>{money(totalPaid)}</b>
            <small>مجموع تسویه‌شده</small>
          </div>
        </div>
      </div>

      {/* Tab 0: Pending Partner Applications */}
      {subTab === 'applications' && (
        <div className="panel" style={{ padding: '20px', borderRadius: '14px', border: '1px solid var(--line)' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px', flexWrap: 'wrap', gap: '10px' }}>
            <div>
              <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.02rem' }}>
                درخواست‌های نمایندگی در انتظار تایید
              </h3>
              <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                هر کاربر پس از ثبت درخواست در پنل کاربری، تا زمان تایید شما به عنوان نماینده شناخته نمی‌شود و تگ «نماینده رسمی» دریافت نمی‌کند.
              </p>
            </div>
          </div>

          {loading ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
              در حال بارگذاری درخواست‌ها...
            </div>
          ) : pendingApplications.length === 0 ? (
            <div style={{ padding: '36px', textAlign: 'center', color: 'var(--text-muted)' }}>
              در حال حاضر هیچ درخواست نمایندگی در انتظار تایید وجود ندارد.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {pendingApplications.map((app) => (
                <div
                  key={app.id}
                  style={{
                    padding: '16px',
                    borderRadius: '12px',
                    border: '1px solid var(--line)',
                    background: 'var(--stat-bg)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px' }}>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <b style={{ fontSize: '0.96rem', color: 'var(--text-main)' }}>{app.user_name}</b>
                        <StatusPill status="pending" map={PARTNER_STATUS_MAP} />
                      </div>
                      <div style={{ fontSize: '0.83rem', color: 'var(--text-muted)', marginTop: '4px', display: 'flex', gap: '14px', flexWrap: 'wrap' }}>
                        <span>شناسه کاربر: <b>#{app.user_id}</b></span>
                        <span>موبایل: <b dir="ltr">{app.user_mobile || '—'}</b></span>
                        <span>تاریخ درخواست: <b>{formatDate(app.applied_at)}</b></span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={reviewingId === app.id}
                        onClick={() => handleApproveApplication(app.id)}
                        style={{ padding: '8px 14px', borderRadius: '9px', fontSize: '0.84rem', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      >
                        <CheckCircle2 size={15} />
                        <span>{reviewingId === app.id ? 'در حال ثبت...' : 'تایید و اعطای تگ نماینده'}</span>
                      </button>
                      <button
                        type="button"
                        className="btn-secondary"
                        disabled={reviewingId === app.id}
                        onClick={() => {
                          setRejectTargetId(rejectTargetId === app.id ? null : app.id);
                          setRejectReason('');
                        }}
                        style={{ padding: '8px 14px', borderRadius: '9px', fontSize: '0.84rem', color: '#dc2626', borderColor: 'rgba(239, 68, 68, 0.35)', display: 'inline-flex', alignItems: 'center', gap: '5px' }}
                      >
                        <XCircle size={15} />
                        <span>رد درخواست</span>
                      </button>
                    </div>
                  </div>

                  {rejectTargetId === app.id && (
                    <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center', paddingTop: '8px', borderTop: '1px solid var(--line)' }}>
                      <input
                        type="text"
                        className="form-input"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="دلیل رد درخواست (اختیاری - به کاربر نمایش داده می‌شود)..."
                        style={{ flex: '1 1 260px' }}
                      />
                      <button
                        type="button"
                        className="btn-primary"
                        disabled={reviewingId === app.id}
                        onClick={() => handleRejectApplication(app.id)}
                        style={{ padding: '8px 16px', borderRadius: '9px', fontSize: '0.84rem', background: '#dc2626' }}
                      >
                        ثبت نهایی رد
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Tab 1: Partners List */}
      {subTab === 'partners' && (
        <div className="panel" style={{ padding: '20px', borderRadius: '14px', border: '1px solid var(--line)' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 260px', maxWidth: '400px' }}>
              <Search size={16} color="var(--text-muted)" />
              <input
                type="text"
                className="form-input"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="جستجو با نام، موبایل، کد معرف یا شناسه..."
                style={{ width: '100%' }}
              />
            </div>

            <select
              className="form-select"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              style={{ minWidth: '160px' }}
            >
              <option value="all">همه وضعیت‌ها</option>
              <option value="pending">در انتظار تایید</option>
              <option value="active">فعال</option>
              <option value="inactive">غیرفعال</option>
              <option value="suspended">معلق</option>
              <option value="rejected">رد شده</option>
            </select>
          </div>

          {loading ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
              در حال بارگذاری لیست نمایندگان...
            </div>
          ) : filteredPartners.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
              نماینده‌ای مطابق فیلتر فعلی یافت نشد.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                    <th style={{ padding: '10px 8px' }}>نام نماینده</th>
                    <th style={{ padding: '10px 8px' }}>شماره تماس</th>
                    <th style={{ padding: '10px 8px' }}>کد معرف</th>
                    <th style={{ padding: '10px 8px' }}>نرخ</th>
                    <th style={{ padding: '10px 8px' }}>زیرمجموعه</th>
                    <th style={{ padding: '10px 8px' }}>قابل تسویه</th>
                    <th style={{ padding: '10px 8px' }}>تسویه‌شده</th>
                    <th style={{ padding: '10px 8px' }}>وضعیت</th>
                    <th style={{ padding: '10px 8px' }}>عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredPartners.map((p) => {
                    const name = p.display_name || [p.user?.first_name, p.user?.last_name].filter(Boolean).join(' ') || `کاربر #${p.user_id}`;
                    const rate =
                      p.custom_commission_rate !== null && p.custom_commission_rate !== undefined
                        ? `${Number(p.custom_commission_rate).toLocaleString('fa-IR')}٪ (اختصاصی)`
                        : `${Number(settings.default_commission_rate).toLocaleString('fa-IR')}٪`;
                    return (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--line)' }}>
                        <td style={{ padding: '10px 8px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{name}</div>
                        </td>
                        <td style={{ padding: '10px 8px', fontFamily: 'monospace', color: 'var(--text-main)' }} dir="ltr">
                          {p.display_mobile || `UID: ${p.user_id}`}
                        </td>
                        <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontWeight: 700, color: 'var(--text-main)' }} dir="ltr">
                          {p.referral_code}
                        </td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>{rate}</td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                          {Number(p.summary?.referred_users_count || 0).toLocaleString('fa-IR')}
                        </td>
                        <td style={{ padding: '10px 8px', fontWeight: 700, color: '#059669' }}>
                          {money(p.summary?.available_for_payout || 0)}
                        </td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                          {money(p.summary?.total_paid_out || 0)}
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <StatusPill status={p.status} map={PARTNER_STATUS_MAP} />
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => openPartnerDetail(p.id)}
                            style={{ padding: '6px 12px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.82rem' }}
                          >
                            <Eye size={14} />
                            <span>مدیریت</span>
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

      {/* Tab 1b: Former Partners (نمایندگان سابق) */}
      {subTab === 'former' && (
        <div className="panel" style={{ padding: '20px', borderRadius: '14px', border: '1px solid var(--line)' }}>
          <div style={{ marginBottom: '16px' }}>
            <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.02rem' }}>نمایندگان سابق</h3>
            <p style={{ margin: '4px 0 0', fontSize: '0.84rem', color: 'var(--text-muted)' }}>
              کاربرانی که از سامانه حذف شده‌اند، اما سوابق نمایندگی‌شان (پورسانت، تسویه و زیرمجموعه) کامل حفظ شده است. با دکمه «مدیریت» سوابق هر نماینده سابق قابل مشاهده است.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flex: '1 1 260px', maxWidth: '400px', marginBottom: '16px' }}>
            <Search size={16} color="var(--text-muted)" />
            <input
              type="text"
              className="form-input"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="جستجو با نام، موبایل، کد معرف یا شناسه..."
              style={{ width: '100%' }}
            />
          </div>

          {loading ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
              در حال بارگذاری لیست نمایندگان سابق...
            </div>
          ) : filteredFormerPartners.length === 0 ? (
            <div style={{ padding: '32px', textAlign: 'center', color: 'var(--text-muted)' }}>
              نماینده سابقی مطابق فیلتر فعلی یافت نشد.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                    <th style={{ padding: '10px 8px' }}>نماینده</th>
                    <th style={{ padding: '10px 8px' }}>کد معرف</th>
                    <th style={{ padding: '10px 8px' }}>نرخ</th>
                    <th style={{ padding: '10px 8px' }}>زیرمجموعه</th>
                    <th style={{ padding: '10px 8px' }}>قابل تسویه</th>
                    <th style={{ padding: '10px 8px' }}>تسویه‌شده</th>
                    <th style={{ padding: '10px 8px' }}>تاریخ حذف</th>
                    <th style={{ padding: '10px 8px' }}>عملیات</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredFormerPartners.map((p) => {
                    const name = p.display_name || p.former_name || `کاربر #${p.user_id}`;
                    const rate =
                      p.custom_commission_rate !== null && p.custom_commission_rate !== undefined
                        ? `${Number(p.custom_commission_rate).toLocaleString('fa-IR')}٪ (اختصاصی)`
                        : `${Number(settings.default_commission_rate).toLocaleString('fa-IR')}٪`;
                    return (
                      <tr key={p.id} style={{ borderBottom: '1px solid var(--line)' }}>
                        <td style={{ padding: '10px 8px' }}>
                          <div style={{ fontWeight: 600, color: 'var(--text-main)' }}>{name}</div>
                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }} dir="ltr">
                            {p.former_mobile || `UID: ${p.user_id}`}
                          </div>
                        </td>
                        <td style={{ padding: '10px 8px', fontFamily: 'monospace', fontWeight: 700, color: 'var(--text-main)' }} dir="ltr">
                          {p.referral_code}
                        </td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>{rate}</td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                          {Number(p.summary?.referred_users_count || 0).toLocaleString('fa-IR')}
                        </td>
                        <td style={{ padding: '10px 8px', fontWeight: 700, color: '#059669' }}>
                          {money(p.summary?.available_for_payout || 0)}
                        </td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                          {money(p.summary?.total_paid_out || 0)}
                        </td>
                        <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                          {formatDate(p.former_at)}
                        </td>
                        <td style={{ padding: '10px 8px' }}>
                          <button
                            type="button"
                            className="btn-secondary"
                            onClick={() => openPartnerDetail(p.id)}
                            style={{ padding: '6px 12px', borderRadius: '8px', display: 'inline-flex', alignItems: 'center', gap: '5px', fontSize: '0.82rem' }}
                          >
                            <Eye size={14} />
                            <span>مدیریت</span>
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

      {/* Tab 2: Global Payouts */}
      {subTab === 'payouts' && (
        <div className="panel" style={{ padding: '20px', borderRadius: '14px', border: '1px solid var(--line)' }}>
          <h3 style={{ margin: '0 0 14px', fontSize: '1rem', color: 'var(--text-main)' }}>لیست کل تسویه‌های نمایندگان</h3>
          {payouts.length === 0 ? (
            <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
              هنوز تسویه‌ای ثبت نشده است.
            </div>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                <thead>
                  <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                    <th style={{ padding: '10px 8px' }}>شناسه</th>
                    <th style={{ padding: '10px 8px' }}>نماینده</th>
                    <th style={{ padding: '10px 8px' }}>مبلغ</th>
                    <th style={{ padding: '10px 8px' }}>مقصد واریز</th>
                    <th style={{ padding: '10px 8px' }}>روش / پیگیری</th>
                    <th style={{ padding: '10px 8px' }}>وضعیت</th>
                    <th style={{ padding: '10px 8px' }}>تاریخ</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((po) => (
                    <tr key={po.id} style={{ borderBottom: '1px solid var(--line)' }}>
                      <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>#{po.id}</td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                        نماینده #{po.partner_id}
                      </td>
                      <td style={{ padding: '10px 8px', fontWeight: 700, color: '#059669' }}>
                        {money(po.amount)}
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                        {po.destination_iban || po.destination_card_number ? (
                          <>
                            <div dir="ltr" style={{ textAlign: 'right', fontFamily: 'monospace', fontSize: '0.78rem' }}>
                              {po.destination_iban || po.destination_card_number}
                            </div>
                            <div style={{ fontSize: '0.74rem' }}>
                              {po.destination_account_holder || 'صاحب حساب ثبت نشده'}
                            </div>
                          </>
                        ) : (
                          <span style={{ fontSize: '0.76rem', color: '#B45309' }}>در سابقه این تسویه ثبت نشده</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                        <div>{po.payment_method || '—'}</div>
                        <div style={{ fontFamily: 'monospace', fontSize: '0.78rem' }}>{po.tracking_code || '—'}</div>
                        <div style={{ fontSize: '0.74rem', marginTop: '3px' }}>
                          {Array.isArray(po.commission_ids) && po.commission_ids.length > 0
                            ? `${po.commission_ids.length.toLocaleString('fa-IR')} پورسانت تسویه‌شده`
                            : 'بدون منشأ پورسانت ثبت نشده'}
                        </div>
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        <StatusPill status={po.status} map={PAYOUT_STATUS_MAP} />
                      </td>
                      <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                        {formatDate(po.paid_at || po.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Tab 3: Global Settings */}
      {subTab === 'settings' && (
        <form
          onSubmit={handleSaveSettings}
          className="panel"
          style={{
            padding: '22px',
            borderRadius: '14px',
            border: '1px solid var(--line)',
            display: 'flex',
            flexDirection: 'column',
            gap: '16px',
            maxWidth: '620px',
          }}
        >
          <h3 style={{ margin: 0, fontSize: '1.05rem', color: 'var(--text-main)' }}>
            تنظیمات سراسری سیستم نمایندگی
          </h3>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', color: 'var(--text-main)' }}>
            <input
              type="checkbox"
              checked={Boolean(settings.enabled)}
              onChange={(e) => setSettings((s) => ({ ...s, enabled: e.target.checked }))}
            />
            <span>سیستم نمایندگی و ثبت کد معرف فعال باشد</span>
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', color: 'var(--text-main)', fontSize: '0.88rem' }}>
            درصد پورسانت پیش‌فرض (٪ روی مبلغ خالص بدون ارزش افزوده)
            <input
              type="number"
              min="0"
              max="100"
              step="0.5"
              className="form-input"
              value={settings.default_commission_rate}
              onChange={(e) => setSettings((s) => ({ ...s, default_commission_rate: e.target.value }))}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', color: 'var(--text-main)', fontSize: '0.88rem' }}>
            حداقل مبلغ قابل تسویه (تومان)
            <input
              type="number"
              min="0"
              step="10000"
              className="form-input"
              value={settings.min_payout_amount}
              onChange={(e) => setSettings((s) => ({ ...s, min_payout_amount: e.target.value }))}
            />
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', color: 'var(--text-main)' }}>
            <input
              type="checkbox"
              checked={Boolean(settings.commission_on_renewals)}
              onChange={(e) => setSettings((s) => ({ ...s, commission_on_renewals: e.target.checked }))}
            />
            <span>محاسبه پورسانت روی پرداخت‌های تمدید اشتراک (نه فقط خرید اول)</span>
          </label>

          <label style={{ display: 'flex', alignItems: 'center', gap: '10px', cursor: 'pointer', color: 'var(--text-main)' }}>
            <input
              type="checkbox"
              checked={Boolean(settings.auto_approve_commissions)}
              onChange={(e) => setSettings((s) => ({ ...s, auto_approve_commissions: e.target.checked }))}
            />
            <span>تایید خودکار پورسانت بلافاصله پس از پرداخت موفق درگاه</span>
          </label>

          <div>
            <button
              type="submit"
              className="btn-primary"
              disabled={savingSettings}
              style={{ padding: '10px 20px', borderRadius: '10px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
            >
              <Save size={16} />
              <span>{savingSettings ? 'در حال ذخیره...' : 'ذخیره تنظیمات'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Modal: Add Partner */}
      {showAddModal && (
        <div className="erp-sub-modal-backdrop" onClick={() => setShowAddModal(false)} dir="rtl">
          <div
            className="erp-sub-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '460px', width: '95%', padding: '22px 28px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '16px' }}>
              <h3 style={{ margin: 0, color: 'var(--text-main)' }}>ثبت نماینده جدید</h3>
              <button type="button" className="btn-secondary" onClick={() => setShowAddModal(false)}>
                <X size={16} />
              </button>
            </div>
            <form onSubmit={handleCreatePartner} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', color: 'var(--text-main)', fontSize: '0.88rem' }}>
                شناسه کاربر (User ID)
                <input
                  type="number"
                  className="form-input"
                  value={newUserId}
                  onChange={(e) => setNewUserId(e.target.value)}
                  placeholder="مثلاً 12"
                  required
                />
              </label>
              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', color: 'var(--text-main)', fontSize: '0.88rem' }}>
                درصد پورسانت اختصاصی (اختیاری — خالی = نرخ پیش‌فرض)
                <input
                  type="number"
                  min="0"
                  max="100"
                  step="0.5"
                  className="form-input"
                  value={newCustomRate}
                  onChange={(e) => setNewCustomRate(e.target.value)}
                  placeholder="مثلاً 15"
                />
              </label>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px' }}>
                <button type="button" className="btn-secondary" onClick={() => setShowAddModal(false)}>
                  انصراف
                </button>
                <button type="submit" className="btn-primary" disabled={creatingPartner}>
                  {creatingPartner ? 'در حال ثبت...' : 'ایجاد نماینده'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal: Partner Detail & Payout */}
      {selectedPartnerId && (
        <div className="erp-sub-modal-backdrop" onClick={() => setSelectedPartnerId(null)} dir="rtl">
          <div
            className="erp-sub-modal-card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '820px', width: '96%', maxHeight: '90vh', overflowY: 'auto', padding: '22px 28px' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px' }}>
              <h3 style={{ margin: 0, color: 'var(--text-main)' }}>
                مدیریت نماینده #{selectedPartnerId}
                {detailData?.partner?.referral_code ? ` — ${detailData.partner.referral_code}` : ''}
              </h3>
              <button type="button" className="btn-secondary" onClick={() => setSelectedPartnerId(null)}>
                <X size={16} />
              </button>
            </div>

            {detailLoading || !detailData ? (
              <div style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)' }}>
                در حال بارگذاری جزئیات...
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                  {[
                    ['overview', 'اطلاعات و تنظیمات'],
                    ['commissions', `پورسانت‌ها (${(detailData.commissions || []).length})`],
                    ['referrals', `زیرمجموعه‌ها (${(detailData.referrals || []).length})`],
                    ['payout', 'ثبت تسویه جدید'],
                  ].map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={detailTab === id ? 'btn-primary' : 'btn-secondary'}
                      onClick={() => setDetailTab(id)}
                      style={{ padding: '7px 14px', borderRadius: '9px', fontSize: '0.84rem' }}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {detailTab === 'overview' && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))',
                        gap: '10px',
                      }}
                    >
                      <div className="stat">
                        <div>
                          <b>{money(detailData.summary?.available_for_payout || 0)}</b>
                          <small>قابل تسویه</small>
                        </div>
                      </div>
                      <div className="stat">
                        <div>
                          <b>{money(detailData.summary?.pending_commission || 0)}</b>
                          <small>در انتظار تایید</small>
                        </div>
                      </div>
                      <div className="stat">
                        <div>
                          <b>{money(detailData.summary?.total_paid_out || 0)}</b>
                          <small>کل تسویه‌شده</small>
                        </div>
                      </div>
                    </div>

                    <div
                      style={{
                        padding: '14px',
                        borderRadius: '12px',
                        border: '1px solid var(--line)',
                        background: 'var(--stat-bg)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '6px',
                        fontSize: '0.86rem',
                        color: 'var(--text-main)',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 700 }}>
                        <CreditCard size={16} color="#2563eb" />
                        <span>اطلاعات بانکی نماینده</span>
                      </div>
                      <div>صاحب حساب: {detailData.partner?.account_holder || 'ثبت نشده'}</div>
                      <div dir="ltr" style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                        کارت: {detailData.partner?.bank_card_number || '—'}
                      </div>
                      <div dir="ltr" style={{ textAlign: 'right', fontFamily: 'monospace' }}>
                        شبا: {detailData.partner?.iban || '—'}
                      </div>
                    </div>

                    <form onSubmit={handleUpdatePartner} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                          وضعیت نماینده
                          <select
                            className="form-select"
                            value={editStatus}
                            onChange={(e) => setEditStatus(e.target.value)}
                          >
                            <option value="pending">در انتظار تایید</option>
                            <option value="active">فعال (نماینده رسمی)</option>
                            <option value="inactive">غیرفعال</option>
                            <option value="suspended">معلق</option>
                            <option value="rejected">رد شده</option>
                            <option value="former">نماینده سابق</option>
                          </select>
                        </label>
                        <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                          درصد پورسانت اختصاصی (خالی = پیش‌فرض)
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            className="form-input"
                            value={editRate}
                            onChange={(e) => setEditRate(e.target.value)}
                            placeholder={`پیش‌فرض (${settings.default_commission_rate}٪)`}
                          />
                        </label>
                      </div>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                        یادداشت ادمین
                        <textarea
                          className="form-textarea"
                          rows={2}
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                        />
                      </label>
                      <div>
                        <button type="submit" className="btn-primary" disabled={savingPartner}>
                          {savingPartner ? 'در حال ذخیره...' : 'ذخیره تغییرات نماینده'}
                        </button>
                      </div>
                    </form>
                  </div>
                )}

                {detailTab === 'commissions' && (
                  <div style={{ overflowX: 'auto' }}>
                    {(detailData.referrals_summary || []).length > 0 && (
                      <div style={{ marginBottom: '16px', border: '1px solid var(--line)', borderRadius: '10px', padding: '12px' }}>
                        <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-main)', marginBottom: '8px' }}>
                          جمع پورسانت به تفکیک زیرمجموعه
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                              <th style={{ padding: '6px' }}>زیرمجموعه</th>
                              <th style={{ padding: '6px' }}>تعداد پورسانت</th>
                              <th style={{ padding: '6px' }}>مجموع خرید خالص</th>
                              <th style={{ padding: '6px' }}>مجموع پورسانت</th>
                              <th style={{ padding: '6px' }}>پرداخت‌شده</th>
                              <th style={{ padding: '6px' }}>باز (در انتظار/تایید)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {(detailData.referrals_summary || []).map((s) => (
                              <tr key={s.referred_user_id} style={{ borderBottom: '1px solid var(--line)' }}>
                                <td style={{ padding: '6px', color: 'var(--text-main)', fontWeight: 600 }}>
                                  {s.referred_user_name || `کاربر #${s.referred_user_id}`}
                                  <span style={{ marginInlineStart: '6px', fontSize: '0.74rem', color: 'var(--text-muted)', fontFamily: 'monospace' }} dir="ltr">
                                    {s.referred_user_mobile_masked || ''}
                                  </span>
                                </td>
                                <td style={{ padding: '6px' }}>{Number(s.commissions_count || 0).toLocaleString('fa-IR')}</td>
                                <td style={{ padding: '6px' }}>{money(s.total_net_amount)}</td>
                                <td style={{ padding: '6px', fontWeight: 700, color: '#059669' }}>{money(s.total_commission)}</td>
                                <td style={{ padding: '6px', color: 'var(--text-muted)' }}>{money(s.paid_commission)}</td>
                                <td style={{ padding: '6px', color: 'var(--text-muted)' }}>
                                  {money(Number(s.approved_commission || 0) + Number(s.pending_commission || 0))}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                    {(detailData.commissions || []).length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        پورسانتی ثبت نشده است.
                      </div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                            <th style={{ padding: '8px' }}>سفارش</th>
                            <th style={{ padding: '8px' }}>زیرمجموعه</th>
                            <th style={{ padding: '8px' }}>خالص</th>
                            <th style={{ padding: '8px' }}>پورسانت</th>
                            <th style={{ padding: '8px' }}>وضعیت</th>
                            <th style={{ padding: '8px' }}>تغییر وضعیت</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailData.commissions.map((c) => (
                            <tr key={c.id} style={{ borderBottom: '1px solid var(--line)' }}>
                              <td style={{ padding: '8px', color: 'var(--text-main)' }}>
                                {c.order_number || c.order_id ? `#${c.order_number || c.order_id}` : '—'}
                              </td>
                              <td style={{ padding: '8px' }}>
                                <div style={{ color: 'var(--text-main)', fontWeight: 600 }}>
                                  {c.referred_user_name || (c.referred_user_id ? `کاربر #${c.referred_user_id}` : '—')}
                                </div>
                                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }} dir="ltr">
                                  {c.referred_user_mobile_masked || ''}
                                </div>
                              </td>
                              <td style={{ padding: '8px', color: 'var(--text-main)' }}>{money(c.net_amount)}</td>
                              <td style={{ padding: '8px', fontWeight: 700, color: '#059669' }}>
                                {money(c.commission_amount)}
                              </td>
                              <td style={{ padding: '8px' }}>
                                <StatusPill status={c.status} map={COMMISSION_STATUS_MAP} />
                              </td>
                              <td style={{ padding: '8px' }}>
                                {c.status === 'paid' ? (
                                  <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>تسویه شده</span>
                                ) : (
                                  <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                    {c.status !== 'approved' && (
                                      <button
                                        type="button"
                                        className="btn-secondary"
                                        disabled={updatingCommissionId === c.id}
                                        onClick={() => handleCommissionStatus(c.id, 'approved')}
                                        style={{ padding: '4px 8px', fontSize: '0.76rem' }}
                                      >
                                        تایید
                                      </button>
                                    )}
                                    {c.status !== 'cancelled' && (
                                      <button
                                        type="button"
                                        className="btn-secondary"
                                        disabled={updatingCommissionId === c.id}
                                        onClick={() => handleCommissionStatus(c.id, 'cancelled')}
                                        style={{ padding: '4px 8px', fontSize: '0.76rem', color: '#dc2626' }}
                                      >
                                        لغو
                                      </button>
                                    )}
                                  </div>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {detailTab === 'referrals' && (
                  <div style={{ overflowX: 'auto' }}>
                    {(detailData.referrals || []).length === 0 ? (
                      <div style={{ padding: '24px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        زیرمجموعه‌ای ثبت نشده است.
                      </div>
                    ) : (
                      <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.84rem' }}>
                        <thead>
                          <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                            <th style={{ padding: '8px' }}>نام</th>
                            <th style={{ padding: '8px' }}>موبایل</th>
                            <th style={{ padding: '8px' }}>سفارش موفق</th>
                            <th style={{ padding: '8px' }}>پورسانت ساخته‌شده</th>
                            <th style={{ padding: '8px' }}>تاریخ</th>
                          </tr>
                        </thead>
                        <tbody>
                          {detailData.referrals.map((r) => (
                            <tr key={r.id} style={{ borderBottom: '1px solid var(--line)' }}>
                              <td style={{ padding: '8px', color: 'var(--text-main)' }}>
                                {[r.first_name, r.last_name].filter(Boolean).join(' ') || `کاربر #${r.id}`}
                              </td>
                              <td style={{ padding: '8px', fontFamily: 'monospace', color: 'var(--text-muted)' }} dir="ltr">
                                {r.mobile_masked || r.mobile || '—'}
                              </td>
                              <td style={{ padding: '8px', color: 'var(--text-main)' }}>
                                {Number(r.paid_orders_count || 0).toLocaleString('fa-IR')}
                              </td>
                              <td style={{ padding: '8px', fontWeight: 700, color: '#059669' }}>
                                {(() => {
                                  const s = (detailData.referrals_summary || []).find(x => Number(x.referred_user_id) === Number(r.id));
                                  if (!s) return <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>بدون پورسانت</span>;
                                  return (
                                    <>
                                      {money(s.total_commission)}
                                      <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)', fontWeight: 400 }}>
                                        {Number(s.commissions_count || 0).toLocaleString('fa-IR')} پورسانت
                                      </div>
                                    </>
                                  );
                                })()}
                              </td>
                              <td style={{ padding: '8px', color: 'var(--text-muted)' }}>
                                {formatDate(r.created_at)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    )}
                  </div>
                )}

                {detailTab === 'payout' && (
                  <form onSubmit={handleCreatePayout} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    {!payoutBankOk && (
                      <div style={{ padding: '12px 14px', borderRadius: '10px', background: 'rgba(245,158,11,0.12)', border: '1px solid rgba(245,158,11,0.45)', color: '#B45309', fontSize: '0.86rem', lineHeight: 1.7 }}>
                        <b>ثبت تسویه برای این نماینده ممکن نیست.</b>
                        <div>
                          {!String(payoutPartner.bank_card_number || '').trim() && 'شماره کارت ثبت نشده است. '}
                          {!String(payoutPartner.iban || '').trim() && 'شبا ثبت نشده است. '}
                          ابتدا از این فرم یا از پنل خود نماینده تکمیل شود؛ تا قبل از آن واریزی مقصد مشخصی ندارد.
                        </div>
                      </div>
                    )}
                    <div style={{ padding: '10px 14px', borderRadius: '10px', background: 'var(--bg-soft, rgba(0,0,0,0.03))', fontSize: '0.84rem', color: 'var(--text-muted)', lineHeight: 1.8 }}>
                      مقصد واریز (در رکورد تسویه قفل می‌شود):
                      <div>صاحب حساب: <b style={{ color: 'var(--text-main)' }}>{payoutPartner.account_holder || 'ثبت نشده'}</b></div>
                      <div dir="ltr" style={{ textAlign: 'right', fontFamily: 'monospace' }}>کارت: {payoutPartner.bank_card_number || '—'}</div>
                      <div dir="ltr" style={{ textAlign: 'right', fontFamily: 'monospace' }}>شبا: {payoutPartner.iban || '—'}</div>
                    </div>
                    <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
                      مبلغ قابل تسویه فعلی: <b style={{ color: '#059669' }}>{money(detailData.summary?.available_for_payout || 0)}</b>
                      {' '}| حداقل مبلغ تسویه: <b>{money(settings.min_payout_amount || 500000)}</b>
                    </div>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                      مبلغ تسویه (تومان — خالی بماند = کل مبلغ قابل تسویه)
                      <input
                        type="number"
                        className="form-input"
                        value={payoutAmount}
                        onChange={(e) => setPayoutAmount(e.target.value)}
                      />
                    </label>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '12px' }}>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                        روش پرداخت
                        <input
                          type="text"
                          className="form-input"
                          value={payoutMethod}
                          onChange={(e) => setPayoutMethod(e.target.value)}
                        />
                      </label>
                      <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                        کد پیگیری بانکی
                        <input
                          type="text"
                          dir="ltr"
                          className="form-input"
                          value={payoutTracking}
                          onChange={(e) => setPayoutTracking(e.target.value)}
                          placeholder="شماره ارجاع / پیگیری"
                        />
                      </label>
                    </div>
                    <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                      توضیحات
                      <textarea
                        className="form-textarea"
                        rows={2}
                        value={payoutNotes}
                        onChange={(e) => setPayoutNotes(e.target.value)}
                      />
                    </label>
                    <div>
                      <button
                        type="submit"
                        className="btn-primary"
                        disabled={creatingPayout || !payoutBankOk || Number(detailData.summary?.available_for_payout || 0) <= 0}
                      >
                        {creatingPayout
                          ? 'در حال ثبت...'
                          : payoutBankOk
                            ? 'ثبت تسویه و تغییر وضعیت پورسانت‌ها به تسویه‌شده'
                            : 'ابتدا اطلاعات بانکی نماینده را کامل کنید'}
                      </button>
                    </div>
                  </form>
                )}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
