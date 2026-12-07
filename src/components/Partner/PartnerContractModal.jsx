import React, { useState, useEffect } from 'react';
import {
  X,
  ShieldCheck,
  ScrollText,
  Building2,
  UserRound,
  CheckCircle2,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => Number(n || 0).toLocaleString('fa-IR');

/**
 * پاپ‌آپ مطالعه و پذیرش «قرارداد همکاری در فروش و نمایندگی کارویتا».
 * متن قرارداد و اطلاعات طرفین از سرور خوانده می‌شود (قابل دست‌کاری از سمت کاربر نیست)
 * و در لحظه پذیرش، سرور نسخه/هش/زمان/IP را به عنوان سند امضای الکترونیکی ثبت می‌کند.
 */
export function PartnerContractModal({ onClose, onAccepted, viewOnly = false }) {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [contract, setContract] = useState(null);
  const [acceptance, setAcceptance] = useState(null);

  const [agreed, setAgreed] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api('/partner/contract')
      .then((res) => {
        if (!alive) return;
        setContract(res?.contract || null);
        setAcceptance(res?.acceptance || null);
      })
      .catch((err) => {
        if (!alive) return;
        setLoadError(err.message || 'خطا در دریافت متن قرارداد');
      })
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, []);

  const handleAccept = async () => {
    if (!contract || !agreed) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await api('/partner/register', {
        method: 'POST',
        body: JSON.stringify({
          contract_accepted: true,
          contract_version: contract.version,
        }),
      });
      onAccepted?.(res);
    } catch (err) {
      setError(err.message || 'خطا در ثبت پذیرش قرارداد و ارسال درخواست نمایندگی');
      setSubmitting(false);
    }
  };

  const party2 = contract?.party_two || {};
  const p1 = contract?.party_one || {};

  return (
    <div
      className="erp-sub-modal-backdrop"
      style={{ direction: 'rtl' }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose?.();
      }}
    >
      <div
        className="erp-sub-modal-card"
        style={{
          maxWidth: '860px',
          background: 'var(--bg-surface)',
          border: '1px solid var(--border-color)',
        }}
      >
        {/* Header */}
        <div className="erp-sub-modal-header" style={{ background: 'var(--bg-surface)' }}>
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '12px' }}>
            <div
              style={{
                width: '44px',
                height: '44px',
                borderRadius: '12px',
                background: 'rgba(8, 112, 209, 0.12)',
                color: 'var(--blue-600, #0870d1)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <ScrollText size={22} />
            </div>
            <div>
              <h3 className="erp-sub-modal-title" style={{ color: 'var(--text-main)', fontSize: '17px' }}>
                {contract?.title || 'قرارداد همکاری در فروش و نمایندگی کارویتا'}
              </h3>
              <div style={{ fontSize: '12.5px', color: 'var(--text-muted)', marginTop: '4px' }}>
                {contract?.subtitle || 'لطفاً پیش از ارسال درخواست نمایندگی، متن را کامل مطالعه و تأیید کنید.'}
              </div>
            </div>
          </div>
          <button
            type="button"
            className="erp-sub-modal-close-btn"
            onClick={onClose}
            disabled={submitting}
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <div className="erp-sub-modal-body" style={{ gap: '16px' }}>
          {loading && (
            <div style={{ padding: '50px', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Loader2 size={26} className="spin-animate" style={{ marginBottom: '10px' }} />
              <div>در حال دریافت متن قرارداد…</div>
            </div>
          )}

          {loadError && (
            <div className="alert error" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <AlertCircle size={18} />
              <span>{loadError}</span>
            </div>
          )}

          {!loading && contract && (
            <>
              {/* Parties */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
                  gap: '12px',
                }}
              >
                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-surface-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <Building2 size={17} color="var(--blue-600, #0870d1)" />
                    <b style={{ color: 'var(--text-main)', fontSize: '0.9rem' }}>طرف اول (ارائه‌دهنده خدمت)</b>
                  </div>
                  <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.9 }}>
                    <div>{p1.company_name}</div>
                    <div>شناسه ملی: <span style={{ fontFamily: 'monospace' }} dir="ltr">{p1.national_id}</span></div>
                    <div>شماره ثبت: <span style={{ fontFamily: 'monospace' }} dir="ltr">{p1.registration_number}</span></div>
                    <div>نشانی: {p1.address}</div>
                  </div>
                </div>

                <div
                  style={{
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: '1px solid var(--border-color)',
                    background: 'var(--bg-surface-subtle)',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
                    <UserRound size={17} color="#059669" />
                    <b style={{ color: 'var(--text-main)', fontSize: '0.9rem' }}>طرف دوم (نماینده — اطلاعات ثبت‌نام شما)</b>
                  </div>
                  <div style={{ fontSize: '0.83rem', color: 'var(--text-secondary)', lineHeight: 1.9 }}>
                    <div>نام و نام خانوادگی: <b style={{ color: 'var(--text-main)' }}>{party2.full_name}</b></div>
                    <div>شماره موبایل: <span style={{ fontFamily: 'monospace' }} dir="ltr">{party2.mobile}</span></div>
                    <div>
                      کد ملی:{' '}
                      {party2.national_code ? (
                        <span style={{ fontFamily: 'monospace' }} dir="ltr">{party2.national_code}</span>
                      ) : (
                        <span style={{ color: 'var(--orange, #ff6542)' }}>ثبت نشده — در پروفایل خود تکمیل کنید</span>
                      )}
                    </div>
                    {party2.company_name && <div>شرکت: {party2.company_name}</div>}
                    {party2.email && <div>ایمیل: <span dir="ltr">{party2.email}</span></div>}
                  </div>
                </div>
              </div>

              <div
                style={{
                  background: 'rgba(8, 112, 209, 0.06)',
                  border: '1px solid rgba(8, 112, 209, 0.2)',
                  borderRadius: '10px',
                  padding: '11px 14px',
                  fontSize: '12.5px',
                  color: 'var(--text-secondary)',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '8px',
                }}
              >
                <ShieldCheck size={18} color="var(--blue-600, #0870d1)" style={{ flexShrink: 0, marginTop: '2px' }} />
                <div>
                  اطلاعات طرف دوم به‌صورت خودکار از حساب ثبت‌نام‌شده‌ی شما استخراج شده است. با پذیرش قرارداد، نسخه‌ی
                  متن، زمان پذیرش و اثر آن به‌عنوان سند امضای الکترونیکی در سامانه ثبت و نگهداری می‌شود.
                </div>
              </div>

              {/* Clauses */}
              <div
                style={{
                  border: '1px solid var(--border-color)',
                  borderRadius: '12px',
                  overflow: 'hidden',
                  // کلید باگ: بدون flexShrink:0 این بلوک در چیدمان فلکس والد
                  // فشرده می‌شد و با overflow:hidden بقیه بندها بریده می‌شدند.
                  flexShrink: 0,
                }}
              >
                {(contract.clauses || []).map((c, idx) => (
                  <div
                    key={c.id}
                    style={{
                      padding: '14px 16px',
                      borderTop: idx === 0 ? 'none' : '1px solid var(--border-color)',
                      background: idx % 2 === 0 ? 'transparent' : 'var(--bg-surface-subtle)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                      <span
                        style={{
                          minWidth: '24px',
                          height: '24px',
                          borderRadius: '7px',
                          background: 'rgba(8, 112, 209, 0.12)',
                          color: 'var(--blue-600, #0870d1)',
                          fontWeight: 800,
                          fontSize: '0.78rem',
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        {faNum(c.id)}
                      </span>
                      <b style={{ color: 'var(--text-main)', fontSize: '0.92rem' }}>{c.title}</b>
                    </div>
                    <p style={{ margin: 0, fontSize: '0.85rem', lineHeight: 2, color: 'var(--text-secondary)' }}>
                      {c.body}
                    </p>
                  </div>
                ))}
              </div>

              {/* Acceptance Box */}
              {!viewOnly && (
              <label
                style={{
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '10px',
                  padding: '14px 16px',
                  borderRadius: '12px',
                  border: `1px solid ${agreed ? 'rgba(16, 185, 129, 0.5)' : 'var(--border-color)'}`,
                  background: agreed ? 'rgba(16, 185, 129, 0.07)' : 'var(--bg-surface-subtle)',
                  cursor: submitting ? 'not-allowed' : 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={agreed}
                  disabled={submitting}
                  onChange={(e) => setAgreed(e.target.checked)}
                  style={{ width: '18px', height: '18px', marginTop: '2px', cursor: 'pointer' }}
                />
                <span style={{ fontSize: '0.86rem', color: 'var(--text-main)', lineHeight: 1.8 }}>
                  متن کامل <b>«قرارداد همکاری در فروش و نمایندگی کارویتا» (نسخه {contract.version})</b> را مطالعه کردم و
                  کلیه بندهای آن را، به‌عنوان امضای الکترونیکی معتبر، می‌پذیرم.
                </span>
              </label>
              )}

              {!party2.national_code && !viewOnly && (
                <div
                  style={{
                    fontSize: '0.8rem',
                    color: 'var(--orange, #ff6542)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                  }}
                >
                  <AlertCircle size={15} />
                  <span>توصیه: پیش از پذیرش، کد ملی خود را در پروفایل تکمیل کنید تا قرارداد با شناسه کامل ثبت شود.</span>
                </div>
              )}

              {error && (
                <div className="alert error" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={18} />
                  <span>{error}</span>
                </div>
              )}

              {acceptance?.accepted_at && (
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  آخرین پذیرش ثبت‌شده: {new Date(acceptance.accepted_at).toLocaleString('fa-IR')} (نسخه{' '}
                  {acceptance.accepted_version})
                </div>
              )}
            </>
          )}
        </div>

        {/* Footer */}
        {!loading && contract && (
          <div
            className="erp-sub-modal-footer"
            style={{
              borderTop: '1px solid var(--border-color)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '12px',
              flexWrap: 'wrap',
              background: 'var(--bg-surface)',
            }}
          >
            <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
              نسخه قرارداد {contract.version} — پذیرش یعنی تعهد کامل
            </span>
            <div style={{ display: 'flex', gap: '10px' }}>
              <button
                type="button"
                className="btn-secondary"
                onClick={onClose}
                disabled={submitting}
                style={{ padding: '10px 18px', borderRadius: '10px', fontSize: '0.88rem' }}
              >
                {viewOnly ? 'بستن' : 'انصراف'}
              </button>
              {!viewOnly && (
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleAccept}
                  disabled={!agreed || submitting}
                  style={{
                    padding: '10px 22px',
                    borderRadius: '10px',
                    fontSize: '0.88rem',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '7px',
                    opacity: !agreed || submitting ? 0.6 : 1,
                    cursor: !agreed || submitting ? 'not-allowed' : 'pointer',
                  }}
                >
                  {submitting ? <Loader2 size={16} className="spin-animate" /> : <CheckCircle2 size={16} />}
                  <span>{submitting ? 'در حال ثبت پذیرش…' : 'می‌پذیرم و درخواست نمایندگی را ارسال کن'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
