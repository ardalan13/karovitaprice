import React, { useState, useEffect, useCallback } from 'react';
import {
  Users,
  Copy,
  Check,
  Wallet,
  CreditCard,
  Award,
  Clock,
  CheckCircle2,
  UserPlus,
  RefreshCw,
  AlertCircle,
  Link as LinkIcon,
  Banknote,
  Sparkles,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../../services/api';
import { PartnerContractModal } from './PartnerContractModal';

const money = (n) => Number(n || 0).toLocaleString('fa-IR') + ' تومان';
const formatDate = (d) => (d ? new Date(d).toLocaleDateString('fa-IR') : '—');

const COMMISSION_STATUS_MAP = {
  pending: { label: 'در انتظار تایید', bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706' },
  approved: { label: 'تایید شده (قابل تسویه)', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  paid: { label: 'تسویه شده', bg: 'rgba(59, 130, 246, 0.14)', color: '#2563eb' },
  cancelled: { label: 'لغو شده', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
};

const PAYOUT_STATUS_MAP = {
  pending: { label: 'در حال بررسی', bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706' },
  paid: { label: 'پرداخت شده', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  rejected: { label: 'رد شده', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
};

const PARTNER_STATUS_MAP = {
  pending: { label: 'در انتظار تایید', bg: 'rgba(245, 158, 11, 0.14)', color: '#d97706' },
  active: { label: 'نماینده رسمی (فعال)', bg: 'rgba(16, 185, 129, 0.14)', color: '#059669' },
  inactive: { label: 'غیرفعال', bg: 'rgba(100, 116, 139, 0.14)', color: '#64748b' },
  suspended: { label: 'معلق', bg: 'rgba(239, 68, 68, 0.14)', color: '#dc2626' },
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
        fontSize: '0.78rem',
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

export function UserPartnerView() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState(null);

  const [me, setMe] = useState(null);
  const [referrals, setReferrals] = useState([]);
  const [commissions, setCommissions] = useState([]);
  const [payouts, setPayouts] = useState([]);

  const [activeSubTab, setActiveSubTab] = useState('commissions'); // commissions | referrals | payouts | bank
  const [commissionFilter, setCommissionFilter] = useState('all');

  const [copiedKey, setCopiedKey] = useState('');
  const [showContractModal, setShowContractModal] = useState(false);
  const [contractViewOnly, setContractViewOnly] = useState(false);

  const openContract = (viewOnly = false) => {
    setContractViewOnly(viewOnly);
    setShowContractModal(true);
  };

  // Bank form
  const [bankCard, setBankCard] = useState('');
  const [iban, setIban] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [savingBank, setSavingBank] = useState(false);

  // Apply referral code form (for users who haven't set referredBy yet)
  const [referralInput, setReferralInput] = useState(() => {
    try {
      return localStorage.getItem('karovita_pending_ref') || '';
    } catch {
      return '';
    }
  });
  const [applyingReferral, setApplyingReferral] = useState(false);

  const showToast = (text, type = 'success') => {
    setToast({ text, type });
    setTimeout(() => setToast(null), 4000);
  };

  const loadPartnerData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const profileRes = await api('/partner/me');
      setMe(profileRes);

      if (
        profileRes?.registered &&
        profileRes?.partner &&
        profileRes.partner.status !== 'pending' &&
        profileRes.partner.status !== 'rejected'
      ) {
        setBankCard(profileRes.partner.bank_card_number || '');
        setIban(profileRes.partner.iban || '');
        setAccountHolder(profileRes.partner.account_holder || '');

        const [refRes, commRes, payRes] = await Promise.all([
          api('/partner/referrals').catch(() => ({ referrals: [] })),
          api('/partner/commissions').catch(() => ({ commissions: [] })),
          api('/partner/payouts').catch(() => ({ payouts: [] })),
        ]);
        setReferrals(refRes?.referrals || []);
        setCommissions(commRes?.commissions || []);
        setPayouts(payRes?.payouts || []);
      } else {
        setReferrals([]);
        setCommissions([]);
        setPayouts([]);
      }
    } catch (err) {
      setError(err.message || 'خطا در دریافت اطلاعات نمایندگی');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadPartnerData();
  }, [loadPartnerData]);

  // نمایش یک‌بارهٔ پیام «کد معرف خودکار ثبت شد» (بعد از ثبت‌نام با لینک رفرال)
  useEffect(() => {
    try {
      const notice = localStorage.getItem('karovita_referral_notice');
      if (notice) {
        localStorage.removeItem('karovita_referral_notice');
        showToast(notice);
      }
    } catch {}
  }, []);

  // ارسال درخواست نمایندگی: ابتدا متن قرارداد در پاپ‌آپ نمایش داده می‌شود و
  // فقط پس از پذیرش صریح کاربر، درخواست به سرور ارسال می‌گردد.
  const handleRegisterPartner = () => {
    setError('');
    openContract(false);
  };

  const handleContractAccepted = async (res) => {
    setShowContractModal(false);
    showToast(res?.message || 'قرارداد پذیرفته شد و درخواست نمایندگی شما ثبت گردید.');
    await loadPartnerData();
  };

  const handleSaveBankInfo = async (e) => {
    e.preventDefault();
    setSavingBank(true);
    try {
      const res = await api('/partner/bank-info', {
        method: 'PUT',
        body: JSON.stringify({
          bank_card_number: bankCard.trim(),
          iban: iban.trim(),
          account_holder: accountHolder.trim(),
        }),
      });
      showToast(res?.message || 'اطلاعات بانکی با موفقیت ذخیره شد.');
      await loadPartnerData();
    } catch (err) {
      showToast(err.message || 'خطا در ذخیره اطلاعات بانکی', 'error');
    } finally {
      setSavingBank(false);
    }
  };

  const handleApplyReferral = async (e) => {
    e.preventDefault();
    const code = referralInput.trim();
    if (!code) {
      return showToast('لطفاً کد معرف را وارد کنید.', 'error');
    }
    setApplyingReferral(true);
    try {
      const res = await api('/partner/apply-referral', {
        method: 'POST',
        body: JSON.stringify({ referral_code: code }),
      });
      try {
        localStorage.removeItem('karovita_pending_ref');
      } catch {}
      showToast(res?.message || 'کد معرف با موفقیت ثبت شد.');
      setReferralInput('');
      await loadPartnerData();
    } catch (err) {
      showToast(err.message || 'کد معرف نامعتبر است یا امکان ثبت آن وجود ندارد.', 'error');
    } finally {
      setApplyingReferral(false);
    }
  };

  const copyText = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 2000);
    } catch {
      showToast('کپی خودکار انجام نشد؛ لطفاً دستی کپی کنید.', 'error');
    }
  };

  const settings = me?.settings || {};
  const partner = me?.partner;
  const summary = me?.summary;
  const effectiveRate =
    partner?.custom_commission_rate !== null && partner?.custom_commission_rate !== undefined
      ? partner.custom_commission_rate
      : settings.default_commission_rate ?? 10;

  const referralLink =
    partner?.referral_code && typeof window !== 'undefined'
      ? `${window.location.origin}/?ref=${encodeURIComponent(partner.referral_code)}`
      : '';

  const filteredCommissions =
    commissionFilter === 'all'
      ? commissions
      : commissions.filter((c) => c.status === commissionFilter);

  // اطلاعات بانکی کامل است فقط وقتی شماره کارت و شبا هر دو ثبت شده باشند
  // (صاحب حساب معیار نیست چون هنگام ساخت نماینده از روی نام کاربر پر می‌شود)
  const bankInfoComplete = Boolean(
    String(partner?.bank_card_number || '').trim() && String(partner?.iban || '').trim()
  );
  const showBankWarning = Boolean(partner) && partner.status === 'active' && !bankInfoComplete;

  if (loading) {
    return (
      <div className="panel" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>
        در حال بارگذاری پنل نمایندگی و همکاری در فروش...
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {toast && (
        <div
          className={`alert ${toast.type === 'error' ? 'error' : 'success'}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            borderRadius: '12px',
          }}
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

      {showContractModal && (
        <PartnerContractModal
          viewOnly={contractViewOnly}
          onClose={() => setShowContractModal(false)}
          onAccepted={handleContractAccepted}
        />
      )}

      {/* Referral Application Box (only if user has no referredBy yet) */}
      {!me?.referred_by && settings.enabled !== false && (
        <div
          className="panel"
          style={{
            padding: '18px 20px',
            borderRadius: '14px',
            border: '1px solid var(--line)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '10px',
                background: 'rgba(59, 130, 246, 0.12)',
                color: '#2563eb',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <UserPlus size={20} />
            </div>
            <div>
              <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.95rem' }}>
                کد معرف دارید؟
              </div>
              <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                اگر از طرف یکی از نمایندگان کارویتا معرفی شده‌اید، کد معرف را یک‌بار ثبت کنید.
              </div>
            </div>
          </div>

          <form
            onSubmit={handleApplyReferral}
            style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}
          >
            <input
              type="text"
              value={referralInput}
              onChange={(e) => setReferralInput(e.target.value.toUpperCase())}
              placeholder="مثلاً KV1A2B3C"
              dir="ltr"
              style={{
                padding: '9px 12px',
                borderRadius: '10px',
                border: '1px solid var(--line)',
                background: 'var(--bg-surface)',
                color: 'var(--text-main)',
                fontFamily: 'monospace',
                minWidth: '170px',
              }}
            />
            <button
              type="submit"
              className="btn-primary"
              disabled={applyingReferral}
              style={{ padding: '9px 16px', borderRadius: '10px', fontSize: '0.88rem' }}
            >
              {applyingReferral ? 'در حال ثبت...' : 'ثبت کد معرف'}
            </button>
          </form>
        </div>
      )}

      {/* Not yet registered as Partner */}
      {!me?.registered || !partner ? (
        <div
          className="panel"
          style={{
            padding: '36px 28px',
            borderRadius: '16px',
            border: '1px solid var(--line)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '60px',
              height: '60px',
              margin: '0 auto 16px',
              borderRadius: '16px',
              background: 'rgba(16, 185, 129, 0.14)',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Award size={30} />
          </div>
          <h2 style={{ margin: '0 0 10px', color: 'var(--text-main)', fontSize: '1.25rem' }}>
            برنامه نمایندگی و همکاری در فروش کارویتا
          </h2>
          <p style={{ margin: '0 auto 20px', maxWidth: '560px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
            با ثبت درخواست نمایندگی و تایید مدیریت، تگ نماینده رسمی و کد معرف اختصاصی دریافت می‌کنید و روی هر خرید موفق
            زیرمجموعه‌هایتان به میزان <b>{Number(settings.default_commission_rate ?? 10).toLocaleString('fa-IR')}٪</b> از مبلغ خالص
            (بدون مالیات بر ارزش افزوده) پورسانت می‌گیرید.
          </p>

          {settings.enabled === false ? (
            <div className="alert error" style={{ maxWidth: '420px', margin: '0 auto' }}>
              سیستم نمایندگی در حال حاضر توسط مدیریت غیرفعال شده است.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '10px' }}>
              <button
                type="button"
                className="btn-primary"
                onClick={handleRegisterPartner}
                style={{
                  padding: '12px 26px',
                  borderRadius: '12px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.95rem',
                }}
              >
                <Sparkles size={18} />
                <span>مطالعه قرارداد و ارسال درخواست نمایندگی</span>
              </button>
              <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                پیش از ثبت درخواست، متن قرارداد همکاری در فروش نمایش داده می‌شود و باید آن را بپذیرید.
              </span>
            </div>
          )}
        </div>
      ) : partner.status === 'pending' ? (
        <div
          className="panel"
          style={{
            padding: '36px 28px',
            borderRadius: '16px',
            border: '1px solid rgba(245, 158, 11, 0.35)',
            background: 'rgba(245, 158, 11, 0.04)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '60px',
              height: '60px',
              margin: '0 auto 16px',
              borderRadius: '16px',
              background: 'rgba(245, 158, 11, 0.16)',
              color: '#d97706',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Clock size={30} />
          </div>
          <h2 style={{ margin: '0 0 10px', color: 'var(--text-main)', fontSize: '1.2rem' }}>
            درخواست نمایندگی شما در انتظار تایید مدیریت است
          </h2>
          <p style={{ margin: '0 auto 18px', maxWidth: '540px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
            پیام درخواست شما برای مدیر سیستم ارسال شده است. پس از تایید مدیریت، تگ <b>«نماینده رسمی»</b> در داشبورد شما
            نمایش داده می‌شود و کد معرف اختصاصی‌تان فعال خواهد شد.
          </p>
          <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginBottom: '18px' }}>
            تاریخ ثبت درخواست: <b>{formatDate(partner.applied_at || partner.created_at)}</b>
            {partner.contract_accepted_at && (
              <>
                <br />
                قرارداد همکاری در فروش (نسخه {partner.contract_version || me?.contract?.current_version}) در تاریخ{' '}
                <b>{formatDate(partner.contract_accepted_at)}</b> توسط شما پذیرفته و ثبت شده است.
              </>
            )}
          </div>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center', flexWrap: 'wrap', marginBottom: '18px' }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={() => openContract(true)}
              style={{
                padding: '9px 18px',
                borderRadius: '10px',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                fontSize: '0.86rem',
              }}
            >
              <ShieldCheck size={15} />
              <span>مشاهده قرارداد پذیرفته‌شده</span>
            </button>
          </div>
          <button
            type="button"
            className="btn-secondary"
            onClick={loadPartnerData}
            style={{
              padding: '9px 18px',
              borderRadius: '10px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              fontSize: '0.88rem',
            }}
          >
            <RefreshCw size={15} />
            <span>بررسی وضعیت تایید</span>
          </button>
        </div>
      ) : partner.status === 'rejected' ? (
        <div
          className="panel"
          style={{
            padding: '36px 28px',
            borderRadius: '16px',
            border: '1px solid rgba(239, 68, 68, 0.35)',
            background: 'rgba(239, 68, 68, 0.04)',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '60px',
              height: '60px',
              margin: '0 auto 16px',
              borderRadius: '16px',
              background: 'rgba(239, 68, 68, 0.14)',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <AlertCircle size={30} />
          </div>
          <h2 style={{ margin: '0 0 10px', color: 'var(--text-main)', fontSize: '1.2rem' }}>
            درخواست نمایندگی شما تایید نشد
          </h2>
          {partner.rejection_reason && (
            <p style={{ margin: '0 auto 14px', maxWidth: '520px', color: '#dc2626', fontSize: '0.9rem', fontWeight: 600 }}>
              توضیح مدیریت: {partner.rejection_reason}
            </p>
          )}
          <p style={{ margin: '0 auto 20px', maxWidth: '520px', color: 'var(--text-muted)', lineHeight: 1.7 }}>
            در صورت رفع مورد یا نیاز به بررسی مجدد، می‌توانید درخواست خود را دوباره ارسال کنید.
          </p>
          <button
            type="button"
            className="btn-primary"
            onClick={handleRegisterPartner}
            style={{
              padding: '10px 22px',
              borderRadius: '10px',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              fontSize: '0.9rem',
            }}
          >
            <RefreshCw size={16} />
            <span>مطالعه قرارداد و ارسال مجدد درخواست نمایندگی</span>
          </button>
        </div>
      ) : (
        <>
          {/* وضعیت پذیرش قرارداد نمایندگی */}
          {me?.contract?.up_to_date ? (
            <div
              className="panel"
              style={{
                padding: '12px 16px',
                borderRadius: '12px',
                border: '1px solid var(--line)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.84rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                <ShieldCheck size={16} color="#059669" />
                <span>
                  قرارداد همکاری در فروش (نسخه <b>{me.contract.accepted_version}</b>) در تاریخ{' '}
                  <b>{formatDate(me.contract.accepted_at)}</b> پذیرفته و ثبت شده است.
                </span>
              </span>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => openContract(true)}
                style={{ padding: '7px 14px', borderRadius: '9px', fontSize: '0.84rem' }}
              >
                مشاهده متن قرارداد
              </button>
            </div>
          ) : (
            <div
              className="panel"
              style={{
                padding: '14px 16px',
                borderRadius: '12px',
                border: '1px solid rgba(245, 158, 11, 0.35)',
                background: 'rgba(245, 158, 11, 0.05)',
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <span style={{ fontSize: '0.86rem', color: 'var(--text-main)', display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                <AlertCircle size={16} color="#d97706" />
                <span>
                  متن قرارداد همکاری در فروش به‌روزرسانی شده است؛ برای تداوم فعالیت نمایندگی، نسخه جدید را مطالعه و تأیید
                  کنید.
                </span>
              </span>
              <button
                type="button"
                className="btn-primary"
                onClick={() => openContract(false)}
                style={{ padding: '8px 16px', borderRadius: '9px', fontSize: '0.85rem' }}
              >
                مشاهده و پذیرش قرارداد
              </button>
            </div>
          )}

          {/* Header Card: Referral Code & Link */}
          <div
            className="panel"
            style={{
              padding: '22px',
              borderRadius: '16px',
              border: '1px solid var(--line)',
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: '12px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                <div
                  style={{
                    width: '44px',
                    height: '44px',
                    borderRadius: '12px',
                    background: 'rgba(16, 185, 129, 0.14)',
                    color: '#059669',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <ShieldCheck size={22} />
                </div>
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <h3 style={{ margin: 0, color: 'var(--text-main)', fontSize: '1.05rem' }}>
                      پنل نمایندگی شما
                    </h3>
                    <StatusPill status={partner.status} map={PARTNER_STATUS_MAP} />
                  </div>
                  <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                    نرخ پورسانت فعلی: <b>{Number(effectiveRate).toLocaleString('fa-IR')}٪</b> روی مبلغ خالص (بدون ارزش افزوده)
                    {partner.custom_commission_rate !== null && partner.custom_commission_rate !== undefined
                      ? ' (نرخ اختصاصی)'
                      : ' (نرخ استاندارد)'}
                  </div>
                </div>
              </div>

              <button
                type="button"
                className="btn-secondary"
                onClick={loadPartnerData}
                style={{
                  padding: '8px 14px',
                  borderRadius: '10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  fontSize: '0.85rem',
                }}
              >
                <RefreshCw size={15} />
                <span>بروزرسانی</span>
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
                gap: '12px',
              }}
            >
              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  border: '1px solid var(--line)',
                  background: 'var(--stat-bg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>کد معرف اختصاصی</div>
                  <div
                    dir="ltr"
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '1.15rem',
                      fontWeight: 800,
                      color: 'var(--text-main)',
                      marginTop: '2px',
                    }}
                  >
                    {partner.referral_code}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => copyText(partner.referral_code, 'code')}
                  style={{ padding: '7px 12px', borderRadius: '9px', display: 'flex', alignItems: 'center', gap: '5px' }}
                >
                  {copiedKey === 'code' ? <Check size={15} color="#059669" /> : <Copy size={15} />}
                  <span style={{ fontSize: '0.82rem' }}>{copiedKey === 'code' ? 'کپی شد' : 'کپی کد'}</span>
                </button>
              </div>

              <div
                style={{
                  padding: '12px 14px',
                  borderRadius: '12px',
                  border: '1px solid var(--line)',
                  background: 'var(--stat-bg)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                }}
              >
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>لینک دعوت مستقیم</div>
                  <div
                    dir="ltr"
                    style={{
                      fontFamily: 'monospace',
                      fontSize: '0.82rem',
                      color: 'var(--text-main)',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                      marginTop: '4px',
                    }}
                    title={referralLink}
                  >
                    {referralLink}
                  </div>
                </div>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => copyText(referralLink, 'link')}
                  style={{ padding: '7px 12px', borderRadius: '9px', display: 'flex', alignItems: 'center', gap: '5px' }}
                >
                  {copiedKey === 'link' ? <Check size={15} color="#059669" /> : <LinkIcon size={15} />}
                  <span style={{ fontSize: '0.82rem' }}>{copiedKey === 'link' ? 'کپی شد' : 'کپی لینک'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Stats Grid */}
          <div className="stats admin-stats">
            <div className="stat">
              <span><Users /></span>
              <div>
                <b>{Number(summary?.referred_users_count || 0).toLocaleString('fa-IR')}</b>
                <small>زیرمجموعه‌ها</small>
              </div>
            </div>
            <div className="stat">
              <span><Wallet /></span>
              <div>
                <b>{money(summary?.available_for_payout || 0)}</b>
                <small>قابل تسویه</small>
              </div>
            </div>
            <div className="stat">
              <span><Clock /></span>
              <div>
                <b>{money(summary?.pending_commission || 0)}</b>
                <small>در انتظار تایید</small>
              </div>
            </div>
            <div className="stat">
              <span><Banknote /></span>
              <div>
                <b>{money(summary?.total_paid_out || 0)}</b>
                <small>کل تسویه‌شده</small>
              </div>
            </div>
          </div>

          {/* هشدار ناقص‌بودن اطلاعات بانکی — تا تکمیل نشود پورسانت واریز نمی‌شود */}
          {showBankWarning && (
            <div
              style={{
                border: '1px solid #f59e0b',
                background: 'rgba(245, 158, 11, 0.12)',
                borderRadius: '12px',
                padding: '14px 16px',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '12px',
                flexWrap: 'wrap',
              }}
            >
              <AlertCircle size={20} color="#d97706" style={{ flexShrink: 0, marginTop: '2px' }} />
              <div style={{ flex: 1, minWidth: '240px' }}>
                <div style={{ fontWeight: 700, color: 'var(--text-main)', fontSize: '0.92rem' }}>
                  اطلاعات حساب بانکی شما کامل نیست
                </div>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)', marginTop: '4px' }}>
                  تا زمانی که شماره کارت و شبا را ثبت و ذخیره نکنید، پورسانت شما قابل تسویه و واریز نیست.
                  {!String(partner?.bank_card_number || '').trim() && ' شماره کارت ثبت نشده است.'}
                  {!String(partner?.iban || '').trim() && ' شبا ثبت نشده است.'}
                </div>
              </div>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setActiveSubTab('bank')}
                style={{ padding: '8px 16px', borderRadius: '10px', fontSize: '0.86rem' }}
              >
                ثبت اطلاعات بانکی
              </button>
            </div>
          )}

          {/* Sub-tabs */}
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            {[
              ['commissions', `پورسانت‌ها (${commissions.length.toLocaleString('fa-IR')})`],
              ['referrals', `زیرمجموعه‌ها (${referrals.length.toLocaleString('fa-IR')})`],
              ['payouts', `تسویه‌ها (${payouts.length.toLocaleString('fa-IR')})`],
              ['bank', 'اطلاعات حساب بانکی'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={activeSubTab === id ? 'btn-primary' : 'btn-secondary'}
                onClick={() => setActiveSubTab(id)}
                style={{ padding: '8px 16px', borderRadius: '10px', fontSize: '0.86rem' }}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Sub-tab: Commissions */}
          {activeSubTab === 'commissions' && (
            <div className="panel" style={{ padding: '20px', borderRadius: '14px', border: '1px solid var(--line)' }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '10px',
                  marginBottom: '14px',
                }}
              >
                <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-main)' }}>تاریخچه پورسانت‌ها</h3>
                <select
                  value={commissionFilter}
                  onChange={(e) => setCommissionFilter(e.target.value)}
                  style={{
                    padding: '7px 12px',
                    borderRadius: '9px',
                    border: '1px solid var(--line)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                  }}
                >
                  <option value="all">همه وضعیت‌ها</option>
                  <option value="approved">تایید شده</option>
                  <option value="pending">در انتظار تایید</option>
                  <option value="paid">تسویه شده</option>
                  <option value="cancelled">لغو شده</option>
                </select>
              </div>

              {filteredCommissions.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  هنوز پورسانتی در این وضعیت ثبت نشده است.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                        <th style={{ padding: '10px 8px' }}>سفارش</th>
                        <th style={{ padding: '10px 8px' }}>ایجادشده توسط</th>
                        <th style={{ padding: '10px 8px' }}>مبلغ خالص</th>
                        <th style={{ padding: '10px 8px' }}>نرخ</th>
                        <th style={{ padding: '10px 8px' }}>پورسانت</th>
                        <th style={{ padding: '10px 8px' }}>وضعیت</th>
                        <th style={{ padding: '10px 8px' }}>تاریخ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredCommissions.map((c) => (
                        <tr key={c.id} style={{ borderBottom: '1px solid var(--line)' }}>
                          <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                            {c.order_number || c.order_id ? `#${c.order_number || c.order_id}` : '—'}
                          </td>
                          <td style={{ padding: '10px 8px' }}>
                            <div style={{ color: 'var(--text-main)', fontWeight: 600 }}>
                              {c.referred_user_name || (c.referred_user_id ? `کاربر #${c.referred_user_id}` : '—')}
                            </div>
                            <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'monospace' }} dir="ltr">
                              {c.referred_user_mobile_masked || ''}
                            </div>
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                            {money(c.net_amount)}
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                            {Number(c.commission_rate).toLocaleString('fa-IR')}٪
                          </td>
                          <td style={{ padding: '10px 8px', fontWeight: 700, color: '#059669' }}>
                            {money(c.commission_amount)}
                          </td>
                          <td style={{ padding: '10px 8px' }}>
                            <StatusPill status={c.status} map={COMMISSION_STATUS_MAP} />
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                            {formatDate(c.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Sub-tab: Referrals */}
          {activeSubTab === 'referrals' && (
            <div className="panel" style={{ padding: '20px', borderRadius: '14px', border: '1px solid var(--line)' }}>
              <h3 style={{ margin: '0 0 14px', fontSize: '1rem', color: 'var(--text-main)' }}>لیست زیرمجموعه‌ها</h3>
              {referrals.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  هنوز کاربری با کد معرف شما ثبت‌نام نکرده است.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                        <th style={{ padding: '10px 8px' }}>نام</th>
                        <th style={{ padding: '10px 8px' }}>موبایل</th>
                        <th style={{ padding: '10px 8px' }}>سفارش‌های موفق</th>
                        <th style={{ padding: '10px 8px' }}>تاریخ عضویت</th>
                      </tr>
                    </thead>
                    <tbody>
                      {referrals.map((r) => (
                        <tr key={r.id} style={{ borderBottom: '1px solid var(--line)' }}>
                          <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                            {[r.first_name, r.last_name].filter(Boolean).join(' ') || `کاربر #${r.id}`}
                          </td>
                          <td style={{ padding: '10px 8px', fontFamily: 'monospace', color: 'var(--text-muted)' }} dir="ltr">
                            {r.mobile_masked || '—'}
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>
                            {Number(r.paid_orders_count || 0).toLocaleString('fa-IR')}
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                            {formatDate(r.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Sub-tab: Payouts */}
          {activeSubTab === 'payouts' && (
            <div className="panel" style={{ padding: '20px', borderRadius: '14px', border: '1px solid var(--line)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '14px', flexWrap: 'wrap', gap: '8px' }}>
                <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-main)' }}>تاریخچه تسویه‌ها</h3>
                <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  حداقل مبلغ تسویه: {money(settings.min_payout_amount || 500000)}
                </span>
              </div>
              {payouts.length === 0 ? (
                <div style={{ padding: '28px', textAlign: 'center', color: 'var(--text-muted)' }}>
                  تاکنون تسویه‌ای برای شما ثبت نشده است.
                </div>
              ) : (
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.86rem' }}>
                    <thead>
                      <tr style={{ borderBottom: '1px solid var(--line)', color: 'var(--text-muted)', textAlign: 'right' }}>
                        <th style={{ padding: '10px 8px' }}>شناسه</th>
                        <th style={{ padding: '10px 8px' }}>مبلغ</th>
                        <th style={{ padding: '10px 8px' }}>کد پیگیری</th>
                        <th style={{ padding: '10px 8px' }}>وضعیت</th>
                        <th style={{ padding: '10px 8px' }}>تاریخ</th>
                      </tr>
                    </thead>
                    <tbody>
                      {payouts.map((p) => (
                        <tr key={p.id} style={{ borderBottom: '1px solid var(--line)' }}>
                          <td style={{ padding: '10px 8px', color: 'var(--text-main)' }}>#{p.id}</td>
                          <td style={{ padding: '10px 8px', fontWeight: 700, color: 'var(--text-main)' }}>
                            {money(p.amount)}
                          </td>
                          <td style={{ padding: '10px 8px', fontFamily: 'monospace', color: 'var(--text-muted)' }}>
                            {p.tracking_code || '—'}
                          </td>
                          <td style={{ padding: '10px 8px' }}>
                            <StatusPill status={p.status} map={PAYOUT_STATUS_MAP} />
                          </td>
                          <td style={{ padding: '10px 8px', color: 'var(--text-muted)' }}>
                            {formatDate(p.paid_at || p.created_at)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* Sub-tab: Bank Info */}
          {activeSubTab === 'bank' && (
            <form
              onSubmit={handleSaveBankInfo}
              className="panel"
              style={{
                padding: '22px',
                borderRadius: '14px',
                border: '1px solid var(--line)',
                display: 'flex',
                flexDirection: 'column',
                gap: '14px',
                maxWidth: '560px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CreditCard size={18} color="#2563eb" />
                <h3 style={{ margin: 0, fontSize: '1rem', color: 'var(--text-main)' }}>
                  اطلاعات بانکی جهت واریز پورسانت
                </h3>
              </div>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                نام صاحب حساب
                <input
                  type="text"
                  value={accountHolder}
                  onChange={(e) => setAccountHolder(e.target.value)}
                  placeholder="نام و نام خانوادگی مطابق کارت"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--line)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                شماره کارت ۱۶ رقمی
                <input
                  type="text"
                  dir="ltr"
                  value={bankCard}
                  onChange={(e) => setBankCard(e.target.value)}
                  placeholder="6037-99**-****-****"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--line)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontFamily: 'monospace',
                  }}
                />
              </label>

              <label style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '0.86rem', color: 'var(--text-main)' }}>
                شماره شبا (IR)
                <input
                  type="text"
                  dir="ltr"
                  value={iban}
                  onChange={(e) => setIban(e.target.value)}
                  placeholder="IR000000000000000000000000"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--line)',
                    background: 'var(--bg-surface)',
                    color: 'var(--text-main)',
                    fontFamily: 'monospace',
                  }}
                />
              </label>

              <div>
                <button
                  type="submit"
                  className="btn-primary"
                  disabled={savingBank}
                  style={{ padding: '10px 20px', borderRadius: '10px' }}
                >
                  {savingBank ? 'در حال ذخیره...' : 'ذخیره اطلاعات بانکی'}
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
