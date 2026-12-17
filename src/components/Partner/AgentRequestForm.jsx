import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Lock, UserPlus, X, Info } from 'lucide-react';
import { api } from '../../services/api';
import './AffiliatePanelView.css';

const formatDate = (d) => {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fa-IR'); } catch { return '—'; }
};

const card = { background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: 14, padding: '18px 20px', boxShadow: '0 1px 2px rgba(15,23,42,0.04)' };
const highlightBox = { border: '1px solid #bae6fd', background: '#f0f9ff', borderRadius: 10, padding: '10px 14px', fontSize: 13.5, color: '#0c4a6e' };
const alertBox = { borderRadius: 10, padding: '10px 14px', fontSize: 13.5, marginBottom: 14 };
const btnPrimary = { background: '#0284c7', color: '#ffffff', border: 'none', borderRadius: 10, padding: '9px 18px', fontSize: 13.5, fontWeight: 700, cursor: 'pointer' };
const btnGhost = { background: 'transparent', color: '#334155', border: '1px solid #e2e8f0', borderRadius: 10, padding: '7px 14px', fontSize: 13, cursor: 'pointer' };
const btnLocked = { ...btnPrimary, background: '#94a3b8', cursor: 'not-allowed' };
const faNum = (n) => Number(n || 0).toLocaleString('fa-IR');
const MAX_NATIONAL_CARD_BYTES = 2 * 1024 * 1024;
const emptyReqForm = { full_name: '', phone: '', email: '', national_code: '', city: '', activity_field: '', description: '', sales_manager_code: '' };

function normalizeDigits(value) {
  return String(value || '').replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d))).replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/\D/g, '');
}
function isValidIranianNationalCode(code) {
  if (!/^\d{10}$/.test(code)) return false;
  if (/^(\d)\1{9}$/.test(code)) return false;
  const sum = code.slice(0, 9).split('').reduce((acc, digit, idx) => acc + Number(digit) * (10 - idx), 0);
  const remainder = sum % 11; const checkDigit = Number(code[9]);
  return remainder < 2 ? checkDigit === remainder : checkDigit === 11 - remainder;
}
function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result); reader.onerror = () => reject(new Error('خواندن فایل انجام نشد.')); reader.readAsDataURL(file); });
}
function FormRow({ label, required, hint, children }) {
  const labelContent = (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
      {label}{required && <span style={{ color: '#dc2626' }}> *</span>}
      {hint && (
        <span className="affiliate-panel__tooltip" role="tooltip" tabIndex={0} aria-label={hint}>
          <Info size={13} style={{ flexShrink: 0 }} />
          <span className="affiliate-panel__tooltip-text">{hint}</span>
        </span>
      )}
    </span>
  );
  return (<label style={{ display: 'grid', gap: 6, minWidth: 0, alignContent: 'start' }}><span>{labelContent}</span>{children}</label>);
}

export function AgentRequestForm({ openRequest, rejectedRequest, purchaseCount = 0, requiredPurchases = 0, eligible, onSubmitted, initialSalesManagerCode = '' }) {
  const parsedRequired = Number(requiredPurchases);
  const required = Number.isFinite(parsedRequired) && parsedRequired > 0 ? parsedRequired : 0;
  const count = Number(purchaseCount) || 0;
  const canRequest = typeof eligible === 'boolean' ? eligible : count >= required;
  const [reqForm, setReqForm] = useState(emptyReqForm);
  const [nationalCard, setNationalCard] = useState(null);
  const [hasSavedCard, setHasSavedCard] = useState(false);
  const [submittingReq, setSubmittingReq] = useState(false);
  const [loadingPrefill, setLoadingPrefill] = useState(false);
  const [showReqForm, setShowReqForm] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [managerCodeState, setManagerCodeState] = useState({ checking: false, valid: null, message: '', managerName: '' });
  const fileInputRef = useRef(null);
  const managerCodeTimer = useRef(null);
  const flash = useCallback((type, text) => { setMsg({ type, text }); if (text) setTimeout(() => setMsg({ type: '', text: '' }), 6000); }, []);

  const checkManagerCode = useCallback(async (rawCode) => {
    const code = String(rawCode || '').trim();
    if (!code) { setManagerCodeState({ checking: false, valid: null, message: '', managerName: '' }); return; }
    setManagerCodeState((prev) => ({ ...prev, checking: true }));
    try {
      const res = await api(`/requests/agent/validate-manager-code?code=${encodeURIComponent(code)}`);
      if (res?.valid) {
        setManagerCodeState({ checking: false, valid: true, message: '', managerName: res.manager?.full_name || '' });
      } else {
        setManagerCodeState({ checking: false, valid: false, message: res?.message || 'کد معرف مدیر فروش معتبر نیست.', managerName: '' });
      }
    } catch (err) {
      setManagerCodeState({ checking: false, valid: false, message: err?.message || 'بررسی کد انجام نشد.', managerName: '' });
    }
  }, []);

  const onManagerCodeChange = (value) => {
    setReqForm((prev) => ({ ...prev, sales_manager_code: value }));
    setManagerCodeState({ checking: false, valid: null, message: '', managerName: '' });
    if (managerCodeTimer.current) clearTimeout(managerCodeTimer.current);
    managerCodeTimer.current = setTimeout(() => checkManagerCode(value), 500);
  };

  useEffect(() => () => { if (managerCodeTimer.current) clearTimeout(managerCodeTimer.current); }, []);

  const openFormWithPrefill = async () => {
    if (!canRequest) return;
    setShowReqForm(true); setLoadingPrefill(true);
    try {
      const res = await api('/requests/agent/prefill'); const prefill = res?.prefill || {};
      setReqForm((prev) => ({ ...prev, full_name: prefill.full_name || prev.full_name || '', phone: prefill.phone || prev.phone || '', email: prefill.email || prev.email || '', national_code: prefill.national_code || prev.national_code || '', city: prefill.city || prev.city || '', activity_field: prefill.activity_field || prev.activity_field || '' }));
      setHasSavedCard(Boolean(prefill.has_national_id_card));
    } catch { /* فرم دستی باز می‌شود */ } finally { setLoadingPrefill(false); }
    if (initialSalesManagerCode && !reqForm.sales_manager_code) {
      setReqForm((prev) => ({ ...prev, sales_manager_code: initialSalesManagerCode }));
      checkManagerCode(initialSalesManagerCode);
    }
  };

  const closeForm = useCallback(() => {
    if (submittingReq) return;
    setShowReqForm(false);
  }, [submittingReq]);

  useEffect(() => { if (!showReqForm) { setNationalCard(null); if (fileInputRef.current) fileInputRef.current.value = ''; } }, [showReqForm]);

  useEffect(() => {
    if (!showReqForm) return;
    const onKeyDown = (e) => { if (e.key === 'Escape' && !submittingReq) setShowReqForm(false); };
    document.addEventListener('keydown', onKeyDown);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [showReqForm, submittingReq]);

  const onNationalCardChange = async (e) => {
    const file = e.target.files?.[0]; if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) { flash('error', 'عکس کارت ملی باید JPG یا PNG باشد.'); e.target.value = ''; return; }
    if (file.size > MAX_NATIONAL_CARD_BYTES) { flash('error', 'حجم عکس کارت ملی نباید بیشتر از ۲ مگابایت باشد.'); e.target.value = ''; return; }
    try { const dataUrl = await readFileAsDataUrl(file); setNationalCard({ name: file.name, size: file.size, data_url: dataUrl }); setMsg({ type: '', text: '' }); } catch (err) { flash('error', err?.message || 'انتخاب عکس انجام نشد.'); }
  };

  const submitAgentRequest = async (e) => {
    e.preventDefault();
    if (!canRequest) { flash('error', `برای ثبت درخواست نمایندگی حداقل ${faNum(required)} خرید تاییدشده از معرفی\u200cشده\u200cهای شما نیاز دارید.`); return; }
    const nationalCode = normalizeDigits(reqForm.national_code);
    if (!isValidIranianNationalCode(nationalCode)) { flash('error', 'کد ملی معتبر ۱۰ رقمی وارد کنید.'); return; }
    if (!nationalCard?.data_url) { flash('error', 'آپلود عکس کارت ملی الزامی است.'); return; }
    const salesManagerCode = String(reqForm.sales_manager_code || '').trim();
    if (salesManagerCode && managerCodeState.valid === false) { flash('error', managerCodeState.message || 'کد معرف مدیر فروش معتبر نیست.'); return; }
    setSubmittingReq(true);
    try {
      const res = await api('/requests/agent', { method: 'POST', body: { ...reqForm, national_code: nationalCode, national_id_card_data_url: nationalCard.data_url, sales_manager_code: salesManagerCode || undefined } });
      flash('success', res.message || 'درخواست نمایندگی ثبت شد.'); setShowReqForm(false); setReqForm(emptyReqForm); setNationalCard(null); if (fileInputRef.current) fileInputRef.current.value = ''; if (onSubmitted) await onSubmitted();
    } catch (err) { flash('error', err?.message || 'ثبت درخواست انجام نشد.'); } finally { setSubmittingReq(false); }
  };

  const msgBox = msg.text ? (
    <div style={{ ...alertBox, marginTop: showReqForm ? 0 : 12, marginBottom: showReqForm ? 12 : 14, background: msg.type === 'success' ? '#f0fdf4' : '#fef2f2', color: msg.type === 'success' ? '#166534' : '#991b1b', border: `1px solid ${msg.type === 'success' ? '#bbf7d0' : '#fecaca'}` }}>{msg.text}</div>
  ) : null;

  return (
    <div style={{ ...card, marginBottom: 16 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}><UserPlus size={22} color="#0284c7" /><div style={{ flex: 1 }}>
        <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>درخواست دریافت نمایندگی کارویتا</div>
        <div style={{ fontSize: 13.5, color: '#64748b', lineHeight: 1.9 }}>با تایید مدیریت، به شبکه نمایندگان رسمی کارویتا بپیوندید؛ مشتریان خود را معرفی کنید و با تایید هر خرید، مسیر ارتقا تا سطح مدیر فروش را طی کنید.</div>
        {openRequest ? (<div style={{ ...highlightBox, marginTop: 12, borderColor: '#fcd34d', background: '#fffbeb' }}>درخواست شما در حال بررسی توسط مدیریت است (ثبت‌شده در {formatDate(openRequest.created_at)}).</div>) : (<>
          {rejectedRequest ? (<div style={{ ...highlightBox, marginTop: 12, borderColor: '#fecaca', background: '#fef2f2', color: '#991b1b' }}>درخواست قبلی شما رد شد (ثبت‌شده در {formatDate(rejectedRequest.created_at)}).{rejectedRequest.admin_note ? <> دلیل: <b>{rejectedRequest.admin_note}</b></> : null}</div>) : null}
          {!canRequest && (<div style={{ ...highlightBox, marginTop: 12, borderColor: '#fcd34d', background: '#fffbeb', color: '#92400e' }}>برای فعال شدن دکمه درخواست نمایندگی، حداقل {faNum(required)} خرید تاییدشده از معرفی‌شده‌های شما نیاز است (تعداد فعلی: {faNum(count)}).</div>)}
          {!showReqForm && msgBox}
          <button style={{ ...(canRequest ? btnPrimary : btnLocked), marginTop: 12 }} disabled={!canRequest} onClick={canRequest ? openFormWithPrefill : undefined} title={canRequest ? '' : `برای فعال شدن این دکمه به ${faNum(required)} خرید تاییدشده نیاز دارید`}>{!canRequest && <Lock size={15} style={{ verticalAlign: 'middle', marginLeft: 6 }} />}{canRequest ? (rejectedRequest ? 'ثبت درخواست مجدد' : 'ارسال درخواست نمایندگی') : `قفل: ${faNum(count)} از ${faNum(required)} خرید تاییدشده`}</button>
        </>)}
      </div></div>

      {showReqForm && !openRequest && (
        <div className="affiliate-panel__overlay" onClick={closeForm}>
          <div
            className="affiliate-panel__modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="agent-request-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="affiliate-panel__modal-head">
              <div className="affiliate-panel__modal-icon"><UserPlus size={20} /></div>
              <div>
                <h3 id="agent-request-modal-title">درخواست دریافت نمایندگی کارویتا</h3>
                <p>اطلاعات زیر را تکمیل کنید؛ پس از بررسی مدیریت، سطح نماینده و کد معرف اختصاصی شما فعال می‌شود.</p>
              </div>
              <button type="button" className="affiliate-panel__modal-close" aria-label="بستن" onClick={closeForm} disabled={submittingReq}>
                <X size={18} />
              </button>
            </div>

            {msgBox}

            <form className="affiliate-panel__form" onSubmit={submitAgentRequest}>
              <div style={{ gridColumn: '1 / -1', fontSize: 12.5, color: '#64748b', lineHeight: 1.9 }}>اطلاعات پروفایل شما به‌صورت خودکار پر شد؛ اگر موردی اشتباه است، همان‌جا اصلاح کنید.{loadingPrefill ? ' در حال دریافت اطلاعات پروفایل…' : ''}</div>
              <FormRow label="نام و نام خانوادگی" required><input value={reqForm.full_name} onChange={(e) => setReqForm({ ...reqForm, full_name: e.target.value })} placeholder="مثلاً: علی رضایی" required /></FormRow>
              <FormRow label="شماره موبایل" required hint="این شماره در فرم ذخیره می‌شود؛ ورود به حساب کاربری با موبایل ثبت‌شده در پروفایل انجام می‌شود."><input style={{ direction: 'ltr', textAlign: 'left' }} inputMode="tel" value={reqForm.phone} onChange={(e) => setReqForm({ ...reqForm, phone: e.target.value })} placeholder="09XXXXXXXXX" required /></FormRow>
              <FormRow label="ایمیل (اختیاری)"><input style={{ direction: 'ltr', textAlign: 'left' }} type="email" value={reqForm.email} onChange={(e) => setReqForm({ ...reqForm, email: e.target.value })} placeholder="name@example.com" /></FormRow>
              <FormRow label="کد ملی" required hint="کد ملی را دستی وارد کنید؛ مدیریت آن را با عکس کارت ملی تطبیق می‌دهد."><input style={{ direction: 'ltr', textAlign: 'left' }} inputMode="numeric" maxLength={10} value={reqForm.national_code} onChange={(e) => setReqForm({ ...reqForm, national_code: normalizeDigits(e.target.value) })} placeholder="۱۰ رقمی" required /></FormRow>
              <FormRow label="عکس کارت ملی" required hint={hasSavedCard && !nationalCard ? 'برای این درخواست، عکس جدید کارت ملی آپلود کنید.' : 'فقط JPG یا PNG، حداکثر ۲ مگابایت.'}><input ref={fileInputRef} type="file" accept="image/jpeg,image/png" onChange={onNationalCardChange} required={!nationalCard} />{nationalCard && (<span style={{ fontSize: 12.5, color: '#166534', lineHeight: 1.8 }}>{nationalCard.name} انتخاب شد.</span>)}</FormRow>
              <FormRow label="شهر" required><input value={reqForm.city} onChange={(e) => setReqForm({ ...reqForm, city: e.target.value })} placeholder="مثلاً: بابل" required /></FormRow>
              <FormRow label="حوزه فعالیت" required><input value={reqForm.activity_field} onChange={(e) => setReqForm({ ...reqForm, activity_field: e.target.value })} placeholder="مثلاً: فروش نرم‌افزار و خدمات IT" required /></FormRow>
              <FormRow label="توضیحات (اختیاری)"><textarea value={reqForm.description} onChange={(e) => setReqForm({ ...reqForm, description: e.target.value })} placeholder="توضیح کوتاه درباره سابقه یا شبکه فروش خود" /></FormRow>
              <FormRow label="کد معرف مدیر فروش (اختیاری)" hint="اگر با معرفی یکی از مدیران فروش کارویتا اینجا را ثبت می‌کنید، کد ۵ کاراکتری اختصاصی او را وارد کنید تا پس از تایید، به تیم همان مدیر متصل شوید.">
                <input
                  style={{ direction: 'ltr', textAlign: 'left' }}
                  value={reqForm.sales_manager_code}
                  onChange={(e) => onManagerCodeChange(e.target.value.toUpperCase())}
                  onBlur={(e) => checkManagerCode(e.target.value)}
                  placeholder="مثلاً: ALIRZ"
                  maxLength={5}
                  autoCapitalize="characters"
                />
                {managerCodeState.checking ? (<span style={{ fontSize: 12, color: '#64748b' }}>در حال بررسی کد…</span>) : null}
                {managerCodeState.valid === true ? (<span style={{ fontSize: 12, color: '#166534' }}>✓ معتبر — مدیر فروش: {managerCodeState.managerName}</span>) : null}
                {managerCodeState.valid === false ? (<span style={{ fontSize: 12, color: '#991b1b' }}>{managerCodeState.message || 'کد معرف مدیر فروش معتبر نیست.'}</span>) : null}
              </FormRow>
              <div className="affiliate-panel__form-actions" style={{ display: 'flex', gap: 8 }}>
                <button type="submit" style={btnPrimary} disabled={submittingReq || loadingPrefill}>{submittingReq ? 'در حال ارسال…' : 'ثبت درخواست'}</button>
                <button type="button" style={btnGhost} onClick={closeForm} disabled={submittingReq}>انصراف</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
export default AgentRequestForm;
