import React, { useState, useEffect, useCallback } from 'react';
import { Wallet, RefreshCw, AlertCircle, Clock } from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => Number(n || 0).toLocaleString('fa-IR');
const faMoney = (n) => `${faNum(n)} تومان`;

const card = {
  background: '#ffffff',
  border: '1px solid #e2e8f0',
  borderRadius: 14,
  padding: '18px 20px',
  boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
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

const btnSuccess = { ...btnPrimary, background: '#16a34a' };
const btnDisabled = { ...btnPrimary, background: '#94a3b8', cursor: 'not-allowed' };

const badgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '5px 12px',
  borderRadius: 999,
  fontSize: 12.5,
  fontWeight: 700,
  whiteSpace: 'nowrap',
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

const TX_TYPES = {
  DIRECT_COMMISSION: 'پورسانت فروش مستقیم',
  MANAGER_COMMISSION: 'پورسانت مدیریت شبکه',
  WITHDRAWAL_LOCK: 'بلوکه برای تسویه',
  WITHDRAWAL_COMPLETED: 'تسویه پرداخت‌شده',
  WITHDRAWAL_REFUND: 'بازگشت وجه ردشده',
  MANUAL_ADJUSTMENT: 'تنظیم دستی',
};

const PAYOUT_STATUS = {
  pending: { label: 'در انتظار بررسی', bg: '#fef9c3', color: '#854d0e' },
  paid: { label: 'پرداخت شد', bg: '#dcfce7', color: '#166534' },
  rejected: { label: 'رد شد', bg: '#fee2e2', color: '#991b1b' },
};

export function WalletTab() {
  const [wallet, setWallet] = useState(null);
  const [txs, setTxs] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [showPayoutModal, setShowPayoutModal] = useState(false);
  const [payoutForm, setPayoutForm] = useState({ amount: '', iban: '', card_number: '', account_holder_name: '' });
  const [submitting, setSubmitting] = useState(false);

  const flash = (t, text) => {
    setMsg({ type: t, text });
    if (text) setTimeout(() => setMsg({ type: '', text: '' }), 6000);
  };

  const loadWallet = useCallback(async () => {
    setLoading(true);
    try {
      const data = await api('/wallet/me');
      setWallet(data.wallet || null);
      setTxs(Array.isArray(data.transactions) ? data.transactions : []);
      setPayouts(Array.isArray(data.payouts) ? data.payouts : []);
      const dest = data.last_destination;
      if (dest) {
        setPayoutForm((f) => ({
          ...f,
          iban: f.iban || dest.iban || '',
          card_number: f.card_number || dest.card_number || '',
          account_holder_name: f.account_holder_name || dest.account_holder_name || '',
        }));
      }
    } catch (e) {
      flash('error', e.message || 'خطا در دریافت کیف پول');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadWallet(); }, [loadWallet]);

  const handlePayoutSubmit = async (e) => {
    e.preventDefault();
    const amount = Number(payoutForm.amount || 0);
    const min = Number(wallet?.commission?.min_withdrawal_amount || 100000);
    if (amount < min) return flash('error', `حداقل برداشت ${faNum(min)} تومان است.`);
    if (!/^IR\d{24}$/i.test(payoutForm.iban.trim().replace(/\s/g, ''))) return flash('error', 'شماره شبا باید با IR شروع شود و ۲۴ رقم داشته باشد.');
    if (!payoutForm.account_holder_name.trim()) return flash('error', 'نام صاحب حساب را وارد کنید.');
    setSubmitting(true);
    try {
      const res = await api('/wallet/payouts', {
        method: 'POST',
        body: {
          amount,
          iban: payoutForm.iban.trim().replace(/\s/g, '').toUpperCase(),
          card_number: payoutForm.card_number.trim() || null,
          account_holder_name: payoutForm.account_holder_name.trim(),
        },
      });
      flash('success', res.message || 'درخواست تسویه ثبت شد.');
      setShowPayoutModal(false);
      setPayoutForm((f) => ({ ...f, amount: '' }));
      loadWallet();
    } catch (e2) {
      flash('error', e2.message || 'ثبت درخواست تسویه انجام نشد');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ textAlign: 'center', padding: 40, color: '#64748b' }}>
        <RefreshCw size={18} /> در حال بارگذاری کیف پول…
      </div>
    );
  }

  const available = Number(wallet?.available_balance || 0);
  const pending = Number(wallet?.pending_balance || 0);
  const locked = Number(wallet?.locked_balance || 0);
  const totalEarned = Number(wallet?.total_earned || 0);
  const totalWithdrawn = Number(wallet?.total_withdrawn || 0);
  const commission = wallet?.commission || {};
  const minWithdrawal = Number(commission.min_withdrawal_amount || 100000);
  const canRequest = available >= minWithdrawal;

  return (
    <div style={{ maxWidth: 900, margin: '0 auto' }}>
      <div style={{ ...card, marginBottom: 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
          <Wallet size={24} color="#0284c7" />
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 700, color: '#1e293b' }}>کیف پول من</h3>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 10 }}>
          <div style={{ ...card, background: '#f0fdf4', borderColor: '#bbf7d0' }}>
            <div style={{ fontSize: 12, color: '#166534', marginBottom: 4 }}>موجودی قابل برداشت</div>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#166534' }}>{faMoney(available)}</div>
          </div>
          <div style={{ ...card, background: '#fef3c7', borderColor: '#fcd34d' }}>
            <div style={{ fontSize: 12, color: '#92400e', marginBottom: 4 }}>در انتظار دوره ۱۴ روزه</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: '#92400e' }}>{faMoney(pending)}</div>
          </div>
          <div style={{ ...card, background: '#e0e7ff', borderColor: '#c7d2fe' }}>
            <div style={{ fontSize: 12, color: '#3730a3', marginBottom: 4 }}>در انتظار تسویه</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: '#3730a3' }}>{faMoney(locked)}</div>
          </div>
          <div style={{ ...card, background: '#f1f5f9', borderColor: '#cbd5e1' }}>
            <div style={{ fontSize: 12, color: '#475569', marginBottom: 4 }}>کل درآمد کسب‌شده</div>
            <div style={{ fontSize: 18, fontWeight: 600, color: '#475569' }}>{faMoney(totalEarned)}</div>
            <div style={{ fontSize: 11.5, color: '#64748b', marginTop: 4 }}>تسویه‌شده: {faMoney(totalWithdrawn)}</div>
          </div>
        </div>
        <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 10 }}>
          نرخ پورسانت فعلی: نماینده {faNum(commission.agent_commission_rate ?? 0)}٪ | مدیر فروش {faNum(commission.manager_commission_rate ?? 0)}٪ | حداقل برداشت {faMoney(minWithdrawal)}
        </div>
      </div>

      <div style={{ display: 'flex', gap: 8, marginBottom: 14, flexWrap: 'wrap' }}>
        <button style={canRequest ? btnSuccess : btnDisabled} onClick={() => setShowPayoutModal(true)} disabled={!canRequest}>
          درخواست تسویه حساب
        </button>
        <button style={btnGhost} onClick={loadWallet}>
          <RefreshCw size={14} /> بروزرسانی
        </button>
      </div>

      {!canRequest && available > 0 && (
        <div style={{ ...card, marginBottom: 12, background: '#fffbeb', borderColor: '#fcd34d' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <AlertCircle size={18} color="#92400e" />
            <span style={{ color: '#92400e', fontSize: 14 }}>حداقل برداشت {faMoney(minWithdrawal)} است. موجودی قابل برداشت فعلی: {faMoney(available)}</span>
          </div>
        </div>
      )}

      {msg.text && (
        <div style={{ ...card, marginBottom: 12, background: msg.type === 'error' ? '#fef2f2' : '#f0fdf4', borderColor: msg.type === 'error' ? '#fecaca' : '#bbf7d0', color: msg.type === 'error' ? '#991b1b' : '#166534' }}>
          {msg.text}
        </div>
      )}

      <div style={{ ...card, marginBottom: 16 }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, color: '#1e293b' }}>تاریخچه تراکنش‌ها</h4>
        {txs.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 20, color: '#64748b' }}>هنوز تراکنشی ثبت نشده است.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>تاریخ</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>نوع</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>مبلغ</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>درصد</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>توضیح</th>
                </tr>
              </thead>
              <tbody>
                {txs.slice(0, 25).map((t) => {
                  const isWithdraw = String(t.type || '').startsWith('WITHDRAWAL');
                  const color = t.type === 'WITHDRAWAL_COMPLETED' ? '#166534' : t.type === 'WITHDRAWAL_REFUND' ? '#dc2626' : isWithdraw ? '#92400e' : '#0284c7';
                  const pendingHold = t.available_at && new Date(t.available_at).getTime() > Date.now() && String(t.type).endsWith('COMMISSION');
                  return (
                    <tr key={t.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px 10px', fontSize: 12, color: '#64748b', textAlign: 'right' }}>
                        {t.created_at ? new Date(t.created_at).toLocaleDateString('fa-IR') : '—'}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>
                        <span style={{ color }}>{TX_TYPES[t.type] || t.type}</span>
                        {pendingHold && <span title={`قابل برداشت از ${new Date(t.available_at).toLocaleDateString('fa-IR')}`} style={{ marginRight: 6, color: '#92400e' }}><Clock size={12} /></span>}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 500 }}>{faMoney(t.amount)}</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}>{t.percentage_applied != null ? `${faNum(t.percentage_applied)}٪` : '—'}</td>
                      <td style={{ padding: '8px 10px', fontSize: 12, color: '#475569' }}>
                        {t.description || '—'}
                        {t.source_agent_name ? <span style={{ color: '#64748b' }}> (از فروش {t.source_agent_name})</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div style={{ ...card }}>
        <h4 style={{ margin: '0 0 10px', fontSize: 15, fontWeight: 600, color: '#1e293b' }}>درخواست‌های تسویه من</h4>
        {payouts.length === 0 ? (
          <div style={{ textAlign: 'center', padding: 16, color: '#64748b' }}>هنوز درخواست تسویه‌ای ثبت نکرده‌اید.</div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ background: '#f8fafc' }}>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>تاریخ</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>مبلغ</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>وضعیت</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>کد رهگیری</th>
                  <th style={{ padding: '8px 10px', textAlign: 'right', borderBottom: '1px solid #e2e8f0' }}>یادداشت</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => {
                  const st = PAYOUT_STATUS[p.status] || PAYOUT_STATUS.pending;
                  return (
                    <tr key={p.id} style={{ borderBottom: '1px solid #f1f5f9' }}>
                      <td style={{ padding: '8px 10px', fontSize: 12, color: '#64748b', textAlign: 'right' }}>{p.created_at ? new Date(p.created_at).toLocaleDateString('fa-IR') : '—'}</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 500 }}>{faMoney(p.amount)}</td>
                      <td style={{ padding: '8px 10px', textAlign: 'right' }}><span style={{ ...badgeStyle, background: st.bg, color: st.color }}>{st.label}</span></td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', direction: 'ltr' }}>{p.tracking_code || '—'}</td>
                      <td style={{ padding: '8px 10px', fontSize: 12, color: '#475569' }}>{p.admin_note || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showPayoutModal && (
        <div style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100 }} onClick={() => setShowPayoutModal(false)}>
          <div onClick={(e) => e.stopPropagation()} style={{ background: '#fff', borderRadius: 14, padding: 20, maxWidth: 480, width: '90%', maxHeight: '90vh', overflowY: 'auto' }}>
            <h3 style={{ margin: '0 0 14px', fontSize: 16, fontWeight: 700, color: '#1e293b' }}>درخواست تسویه حساب</h3>
            <form onSubmit={handlePayoutSubmit}>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, color: '#475569', display: 'block', marginBottom: 4 }}>مبلغ درخواستی (تومان)</label>
                <input type="number" style={inputStyle} value={payoutForm.amount} onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })} required min={minWithdrawal} max={available} />
                <small style={{ color: '#64748b' }}>حداقل {faMoney(minWithdrawal)} | حداکثر {faMoney(available)}</small>
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, color: '#475569', display: 'block', marginBottom: 4 }}>شماره شبا ۲۴ رقمی (IR...)</label>
                <input dir="ltr" placeholder="IR123456789012345678901234" style={inputStyle} value={payoutForm.iban} onChange={(e) => setPayoutForm({ ...payoutForm, iban: e.target.value })} required />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, color: '#475569', display: 'block', marginBottom: 4 }}>نام صاحب حساب</label>
                <input style={inputStyle} value={payoutForm.account_holder_name} onChange={(e) => setPayoutForm({ ...payoutForm, account_holder_name: e.target.value })} required />
              </div>
              <div style={{ marginBottom: 14 }}>
                <label style={{ fontSize: 12, color: '#475569', display: 'block', marginBottom: 4 }}>شماره کارت ۱۶ رقمی (اختیاری)</label>
                <input dir="ltr" placeholder="6002123456781234" style={inputStyle} value={payoutForm.card_number} onChange={(e) => setPayoutForm({ ...payoutForm, card_number: e.target.value })} />
              </div>
              <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
                <button type="button" style={btnGhost} onClick={() => setShowPayoutModal(false)}>انصراف</button>
                <button type="submit" style={btnSuccess} disabled={submitting}>{submitting ? 'در حال ارسال…' : 'ثبت درخواست تسویه'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default WalletTab;
