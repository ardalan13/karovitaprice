import React, { useCallback, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { api } from '../../services/api';

const formatDate = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fa-IR');
  } catch {
    return '—';
  }
};

const card = {
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: 14,
  padding: '18px 20px',
  boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
};

const highlightBox = {
  border: '1px solid #bae6fd',
  background: '#f0f9ff',
  borderRadius: 10,
  padding: '10px 14px',
  fontSize: 13.5,
  color: '#0c4a6e',
};

const alertBox = {
  borderRadius: 10,
  padding: '10px 14px',
  fontSize: 13.5,
  marginBottom: 14,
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

export function AgentRequestForm({ openRequest, onSubmitted }) {
  const [reqForm, setReqForm] = useState({ full_name: '', city: '', activity_field: '', description: '' });
  const [submittingReq, setSubmittingReq] = useState(false);
  const [showReqForm, setShowReqForm] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const flash = useCallback((type, text) => {
    setMsg({ type, text });
    if (text) setTimeout(() => setMsg({ type: '', text: '' }), 6000);
  }, []);

  const submitAgentRequest = async (e) => {
    e.preventDefault();
    setSubmittingReq(true);
    try {
      const res = await api('/requests/agent', { method: 'POST', body: reqForm });
      flash('success', res.message || 'درخواست نمایندگی ثبت شد.');
      setShowReqForm(false);
      setReqForm({ full_name: '', city: '', activity_field: '', description: '' });
      if (onSubmitted) await onSubmitted();
    } catch (err) {
      flash('error', err?.message || 'ثبت درخواست انجام نشد.');
    } finally {
      setSubmittingReq(false);
    }
  };

  return (
    <div style={{ ...card, marginBottom: 16 }}>
      <div style={{ display: 'flex', gap: 12, alignItems: 'flex-start' }}>
        <UserPlus size={22} color="#0284c7" />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 4 }}>درخواست دریافت نمایندگی کارویتا</div>
          <div style={{ fontSize: 13.5, color: '#64748b', lineHeight: 1.9 }}>
            با تایید مدیریت، به شبکه نمایندگان رسمی کارویتا بپیوندید؛ مشتریان خود را معرفی کنید و با تایید هر خرید،
            مسیر ارتقا تا سطح مدیر فروش را طی کنید.
          </div>
          {openRequest ? (
            <div style={{ ...highlightBox, marginTop: 12, borderColor: '#fcd34d', background: '#fffbeb' }}>
              درخواست شما در حال بررسی توسط مدیریت است (ثبت‌شده در {formatDate(openRequest.created_at)}).
            </div>
          ) : (
            !showReqForm && (
              <button style={{ ...btnPrimary, marginTop: 12 }} onClick={() => setShowReqForm(true)}>
                ارسال درخواست نمایندگی
              </button>
            )
          )}
        </div>
      </div>

      {msg.text && (
        <div
          style={{
            ...alertBox,
            marginTop: 12,
            background: msg.type === 'success' ? '#f0fdf4' : '#fef2f2',
            color: msg.type === 'success' ? '#166534' : '#991b1b',
            border: `1px solid ${msg.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
          }}
        >
          {msg.text}
        </div>
      )}

      {showReqForm && !openRequest && (
        <form onSubmit={submitAgentRequest} style={{ marginTop: 16 }}>
          <FormRow label="نام و نام خانوادگی" required>
            <input
              style={inputStyle}
              value={reqForm.full_name}
              onChange={(e) => setReqForm({ ...reqForm, full_name: e.target.value })}
              placeholder="مثلاً: علی رضایی"
              required
            />
          </FormRow>
          <FormRow label="شهر" required>
            <input
              style={inputStyle}
              value={reqForm.city}
              onChange={(e) => setReqForm({ ...reqForm, city: e.target.value })}
              placeholder="مثلاً: بابل"
              required
            />
          </FormRow>
          <FormRow label="حوزه فعالیت" required>
            <input
              style={inputStyle}
              value={reqForm.activity_field}
              onChange={(e) => setReqForm({ ...reqForm, activity_field: e.target.value })}
              placeholder="مثلاً: فروش نرم‌افزار و خدمات IT"
              required
            />
          </FormRow>
          <FormRow label="توضیحات (اختیاری)">
            <textarea
              style={{ ...inputStyle, minHeight: 70 }}
              value={reqForm.description}
              onChange={(e) => setReqForm({ ...reqForm, description: e.target.value })}
              placeholder="توضیح کوتاه درباره سابقه یا شبکه فروش خود"
            />
          </FormRow>
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" style={btnPrimary} disabled={submittingReq}>
              {submittingReq ? 'در حال ارسال…' : 'ثبت درخواست'}
            </button>
            <button type="button" style={btnGhost} onClick={() => setShowReqForm(false)}>انصراف</button>
          </div>
        </form>
      )}
    </div>
  );
}

export default AgentRequestForm;
