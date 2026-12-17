import React, { useCallback, useState } from 'react';
import { AlertCircle, Lock, Star } from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

const card = {
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: 16,
  padding: 'clamp(16px, 3vw, 24px)',
  margin: '0 0 16px',
  minWidth: 0,
  boxSizing: 'border-box',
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

const progressTrack = {
  width: '100%',
  height: 10,
  borderRadius: 999,
  background: '#e2e8f0',
  overflow: 'hidden',
};

const progressFill = {
  height: '100%',
  borderRadius: 999,
  transition: 'width 0.4s ease',
};

const btnPrimary = {
  background: '#0870d1',
  color: '#ffffff',
  border: 'none',
  borderRadius: 10,
  padding: '9px 18px',
  fontSize: 13.5,
  fontWeight: 700,
  cursor: 'pointer',
};

const btnSuccess = {
  ...btnPrimary,
  background: '#16a34a',
};

const btnDisabled = {
  ...btnPrimary,
  background: '#94a3b8',
  cursor: 'not-allowed',
};

export function ManagerUpgradeCard({ progress, openRequest, rejectedRequest, onSubmitted, className }) {
  const [upgrading, setUpgrading] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const verifiedCount = progress?.verified_customers_count || 0;
  const required = progress?.required_for_manager ?? 1;
  const pct = Math.min(100, Math.round((verifiedCount / required) * 100));
  const upgradeEligible = Boolean(progress?.eligible_for_manager_upgrade);
  const isRejected = Boolean(rejectedRequest && rejectedRequest.status === 'rejected');
  const rejectionReason = String(
    rejectedRequest?.rejectionReason || rejectedRequest?.admin_note || rejectedRequest?.rejection_reason || ''
  ).trim();

  const flash = useCallback((type, text) => {
    setMsg({ type, text });
    if (text) setTimeout(() => setMsg({ type: '', text: '' }), 6000);
  }, []);

  const requestManagerUpgrade = async () => {
    setUpgrading(true);
    try {
      const res = await api('/requests/manager', { method: 'POST', body: {} });
      flash('success', res.message || 'درخواست ارتقا ثبت شد.');
      if (onSubmitted) await onSubmitted();
    } catch (err) {
      flash('error', err?.message || 'ثبت درخواست ارتقا انجام نشد.');
    } finally {
      setUpgrading(false);
    }
  };

  const progressText = `${faNum(verifiedCount)} از ${faNum(required)} مشتری با خرید واقعی تاییدشده`;

  return (
    <div className={className} style={{ ...card, margin: className ? 0 : card.margin }}>
      <h3 style={{ display: 'flex', alignItems: 'center', gap: 10, margin: '0 0 12px', fontSize: 16, fontWeight: 800, color: '#0f172a' }}>
        <Star size={20} color="#0870d1" aria-hidden="true" />
        مسیر ارتقا به مدیر فروش
      </h3>
      <div style={{ fontSize: 14, color: '#64748b', margin: '0 0 8px' }}>
        {progressText}
      </div>
      <div
        style={progressTrack}
        role="progressbar"
        aria-label="پیشرفت ارتقا به مدیر فروش"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        aria-valuetext={progressText}
      >
        <div style={{ ...progressFill, width: `${pct}%`, background: '#0870d1' }} />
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
      {isRejected && !openRequest && (
        <div
          role="alert"
          style={{
            ...alertBox,
            marginTop: 12,
            marginBottom: 0,
            background: '#fef2f2',
            color: '#991b1b',
            border: '1px solid #fecaca',
            lineHeight: 1.9,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
            <AlertCircle size={16} aria-hidden="true" />
            درخواست ارتقای شما رد شد
          </div>
          <div style={{ marginTop: 4 }}>
            <span style={{ fontWeight: 600 }}>دلیل رد درخواست: </span>
            {rejectionReason || 'دلیل توسط مدیریت اعلام نشده است.'}
          </div>
        </div>
      )}
      {openRequest ? (
        <div style={{ ...highlightBox, marginTop: 12, borderColor: '#fcd34d', background: '#fffbeb' }}>
          درخواست ارتقای شما در انتظار تایید مدیریت است.
        </div>
      ) : (
        <button
          style={{ ...(upgradeEligible ? btnSuccess : btnDisabled), marginTop: 12, width: '100%' }}
          disabled={!upgradeEligible || upgrading}
          onClick={requestManagerUpgrade}
          title={upgradeEligible ? '' : `برای فعال شدن این دکمه به ${required} مشتری تاییدشده نیاز دارید`}
        >
          <Lock size={15} style={{ verticalAlign: 'middle', marginLeft: 6 }} />
          {upgradeEligible ? 'ارسال درخواست ارتقا به مدیر فروش' : `قفل: ${verifiedCount} از ${required} مشتری تاییدشده`}
        </button>
      )}
    </div>
  );
}

export default ManagerUpgradeCard;
