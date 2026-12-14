import React, { useCallback, useState } from 'react';
import { Lock, Star } from 'lucide-react';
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
  background: '#0284c7',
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

export function ManagerUpgradeCard({ progress, openRequest, onSubmitted }) {
  const [upgrading, setUpgrading] = useState(false);
  const [msg, setMsg] = useState({ type: '', text: '' });

  const verifiedCount = progress?.verified_customers_count || 0;
  const required = progress?.required_for_manager || 3;
  const pct = Math.min(100, Math.round((verifiedCount / required) * 100));
  const upgradeEligible = Boolean(progress?.eligible_for_manager_upgrade);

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

  return (
    <div style={{ ...card, marginBottom: 16 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
        <Star size={20} color="#b45309" />
        <div style={{ fontWeight: 700, color: '#1e293b' }}>مسیر ارتقا به مدیر فروش</div>
      </div>
      <div style={{ fontSize: 13.5, color: '#475569', marginBottom: 8 }}>
        {faNum(verifiedCount)} از {faNum(required)} مشتری با خرید واقعی تاییدشده
      </div>
      <div style={progressTrack}>
        <div
          style={{
            ...progressFill,
            width: `${pct}%`,
            background: upgradeEligible ? '#16a34a' : '#0284c7',
          }}
        />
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
