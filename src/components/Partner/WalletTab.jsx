import React, { useState, useEffect, useCallback } from 'react';
import { Wallet, RefreshCw, AlertCircle, Clock, Receipt, CreditCard } from 'lucide-react';
import { api } from '../../services/api';
import './WalletTab.css';

const faNum = (n) => Number(n || 0).toLocaleString('fa-IR');
const faMoney = (n) => `${faNum(n)} تومان`;

const btnPrimary = {
  background: '#0870d1',
  color: '#ffffff',
  border: 'none',
  borderRadius: 8,
  padding: '10px 18px',
  fontSize: 13,
  fontWeight: 700,
  cursor: 'pointer',
};

const btnGhost = {
  background: '#ffffff',
  color: '#334155',
  border: '1px solid #cbd5e1',
  borderRadius: 8,
  padding: '8px 14px',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
};

const btnDisabled = { ...btnPrimary, background: '#94a3b8', cursor: 'not-allowed' };

const badgeStyle = {
  display: 'inline-flex',
  alignItems: 'center',
  padding: '4px 10px',
  borderRadius: 16,
  fontSize: 11.5,
  fontWeight: 700,
  whiteSpace: 'nowrap',
};

const inputStyle = {
  width: '100%',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: '9px 12px',
  fontSize: 13,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
  background: '#ffffff',
};

const labelStyle = {
  fontSize: 12.5,
  fontWeight: 600,
  color: '#475569',
  display: 'block',
  marginBottom: 6,
};

const fieldStyle = { marginBottom: 14 };

const TX_TYPES = {
  DIRECT_COMMISSION: 'پورسانت فروش مستقیم نمایندگی',
  MANAGER_COMMISSION: 'پورسانت تیمی مدیر فروش',
  COMMISSION_REVERSAL: 'برگشت پورسانت',
  WITHDRAWAL_LOCK: 'بلوکه‌شده برای تسویه',
  WITHDRAWAL_COMPLETED: 'تسویه پرداخت‌شده',
  WITHDRAWAL_REFUND: 'بازگشت وجه درخواست تسویه',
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
      <div className="wallet-tab wallet-tab__loading" dir="rtl" role="status">
        <RefreshCw size={18} aria-hidden="true" /> در حال بارگذاری کیف پول…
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
    <div className="wallet-tab" dir="rtl">
      <div className="wallet-tab__heading">
        <div>
          <h2><Wallet size={22} color="#0870d1" /> کیف پول من</h2>
          <p>مشاهده موجودی، تراکنش‌ها و درخواست‌های تسویه</p>
        </div>
        <div className="wallet-tab__actions">
          <button type="button" style={canRequest ? btnPrimary : btnDisabled} onClick={() => setShowPayoutModal(true)} disabled={!canRequest}>
            درخواست تسویه حساب
          </button>
          <button type="button" style={btnGhost} onClick={loadWallet}>
            <RefreshCw size={14} /> بروزرسانی
          </button>
        </div>
      </div>

      <div className="wallet-tab__card">
        <h3 className="wallet-tab__section-title">خلاصه کیف پول</h3>
        <div className="wallet-tab__balances">
          <div className="wallet-tab__stat">
            موجودی قابل برداشت
            <strong className="wallet-tab__amount">{faMoney(available)}</strong>
          </div>
          <div className="wallet-tab__stat">
            در انتظار دوره ۱۴ روزه
            <strong>{faMoney(pending)}</strong>
          </div>
          <div className="wallet-tab__stat">
            در انتظار تسویه
            <strong>{faMoney(locked)}</strong>
          </div>
          <div className="wallet-tab__stat">
            کل درآمد کسب‌شده
            <strong>{faMoney(totalEarned)}</strong>
            <small>تسویه‌شده: {faMoney(totalWithdrawn)}</small>
          </div>
        </div>
        <div className="wallet-tab__commission">
          نرخ پورسانت فعلی: نماینده {faNum(commission.agent_commission_rate ?? 0)}٪ | مدیر فروش {faNum(commission.manager_commission_rate ?? 5)}٪ | پاداش تیمی نماینده {faNum(commission.team_incentive_rate ?? 0)}٪ | حداقل برداشت {faMoney(minWithdrawal)}
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px 18px', marginTop: 10, fontSize: 12.5, color: 'var(--text-body, #475569)', lineHeight: 1.9 }}>
          <span>پورسانت مستقیم نمایندگی: <b style={{ color: '#166534' }}>{faMoney(wallet?.direct_commission_total || 0)}</b></span>
          <span>پورسانت تیمی مدیر فروش: <b style={{ color: '#6d28d9' }}>{faMoney(wallet?.team_commission_total || 0)}</b></span>
          {((wallet?.direct_reversal_total || 0) + (wallet?.team_reversal_total || 0)) > 0 && (
            <span>جمع برگشت پورسانت: <b style={{ color: '#991b1b' }}>{faMoney((wallet?.direct_reversal_total || 0) + (wallet?.team_reversal_total || 0))}</b></span>
          )}
        </div>
      </div>

      {!canRequest && available > 0 && (
        <div className="wallet-tab__alert" style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e' }}>
          <AlertCircle size={18} />
          <span>حداقل برداشت {faMoney(minWithdrawal)} است. موجودی قابل برداشت فعلی: {faMoney(available)}</span>
        </div>
      )}

      {msg.text && (
        <div className="wallet-tab__alert" style={{ background: msg.type === 'error' ? '#fef2f2' : '#ecfdf5', borderColor: msg.type === 'error' ? '#fecaca' : '#a7f3d0', color: msg.type === 'error' ? '#991b1b' : '#065f46' }}>
          <span>{msg.text}</span>
        </div>
      )}

      <div className="wallet-tab__card">
        <div className="wallet-tab__section-head">
          <h3 className="wallet-tab__section-title">تاریخچه تراکنش‌ها</h3>
          <span className="wallet-tab__section-meta">{faNum(txs.length)} تراکنش</span>
        </div>
        {txs.length === 0 ? (
          <div className="wallet-tab__empty">
            <Receipt size={36} color="#cbd5e1" />
            <p>هنوز تراکنشی ثبت نشده است.</p>
          </div>
        ) : (
          <div className="wallet-tab__table-wrap">
            <table className="wallet-tab__table">
              <thead>
                <tr>
                  <th>تاریخ</th>
                  <th>نوع</th>
                  <th>مبلغ</th>
                  <th>درصد</th>
                  <th>توضیح</th>
                </tr>
              </thead>
              <tbody>
                {txs.slice(0, 25).map((t) => {
                  const isWithdraw = String(t.type || '').startsWith('WITHDRAWAL');
                  const color = t.type === 'WITHDRAWAL_COMPLETED' ? '#166534' : t.type === 'WITHDRAWAL_REFUND' ? '#dc2626' : isWithdraw ? '#92400e' : '#0870d1';
                  const pendingHold = t.available_at && new Date(t.available_at).getTime() > Date.now() && String(t.type).endsWith('COMMISSION');
                  return (
                    <tr key={t.id}>
                      <td className="wallet-tab__date">
                        {t.created_at ? new Date(t.created_at).toLocaleDateString('fa-IR') : '—'}
                      </td>
                      <td>
                        <span style={{ color }}>{t.type_label || TX_TYPES[t.type] || t.type}</span>
                        {pendingHold && <span title={`قابل برداشت از ${new Date(t.available_at).toLocaleDateString('fa-IR')}`} className="wallet-tab__hold"><Clock size={12} /></span>}
                      </td>
                      <td className="wallet-tab__amount">{faMoney(t.amount)}</td>
                      <td>{t.percentage_applied != null ? `${faNum(t.percentage_applied)}٪` : '—'}</td>
                      <td className="wallet-tab__desc">
                        {t.description || '—'}
                        {t.source_agent_name ? <span className="wallet-tab__muted"> (از فروش {t.source_agent_name})</span> : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="wallet-tab__card">
        <div className="wallet-tab__section-head">
          <h3 className="wallet-tab__section-title">درخواست‌های تسویه من</h3>
          <span className="wallet-tab__section-meta">{faNum(payouts.length)} درخواست</span>
        </div>
        {payouts.length === 0 ? (
          <div className="wallet-tab__empty">
            <CreditCard size={36} color="#cbd5e1" />
            <p>هنوز درخواست تسویه‌ای ثبت نکرده‌اید.</p>
          </div>
        ) : (
          <div className="wallet-tab__table-wrap">
            <table className="wallet-tab__table">
              <thead>
                <tr>
                  <th>تاریخ</th>
                  <th>مبلغ</th>
                  <th>وضعیت</th>
                  <th>کد رهگیری</th>
                  <th>یادداشت</th>
                </tr>
              </thead>
              <tbody>
                {payouts.map((p) => {
                  const st = PAYOUT_STATUS[p.status] || PAYOUT_STATUS.pending;
                  return (
                    <tr key={p.id}>
                      <td className="wallet-tab__date">{p.created_at ? new Date(p.created_at).toLocaleDateString('fa-IR') : '—'}</td>
                      <td className="wallet-tab__amount">{faMoney(p.amount)}</td>
                      <td><span style={{ ...badgeStyle, background: st.bg, color: st.color }}>{st.label}</span></td>
                      <td className="wallet-tab__tracking">{p.tracking_code || '—'}</td>
                      <td className="wallet-tab__desc">{p.admin_note || '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {showPayoutModal && (
        <div className="wallet-tab__overlay" onClick={() => setShowPayoutModal(false)}>
          <div className="wallet-tab__modal" onClick={(e) => e.stopPropagation()}>
            <div className="wallet-tab__modal-head">
              <div className="wallet-tab__modal-icon"><Wallet size={20} /></div>
              <div>
                <h3>درخواست تسویه حساب</h3>
                <p>مبلغ و مشخصات حساب مقصد را وارد کنید</p>
              </div>
            </div>
            <form onSubmit={handlePayoutSubmit}>
              <div style={fieldStyle}>
                <label style={labelStyle}>مبلغ درخواستی (تومان)</label>
                <input type="number" style={inputStyle} value={payoutForm.amount} onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })} required min={minWithdrawal} max={available} />
                <small className="wallet-tab__hint">حداقل {faMoney(minWithdrawal)} | حداکثر {faMoney(available)}</small>
              </div>
              <div style={fieldStyle}>
                <label style={labelStyle}>شماره شبا ۲۴ رقمی (IR...)</label>
                <input dir="ltr" placeholder="IR123456789012345678901234" style={inputStyle} value={payoutForm.iban} onChange={(e) => setPayoutForm({ ...payoutForm, iban: e.target.value })} required />
              </div>
              <div style={fieldStyle}>
                <label style={labelStyle}>نام صاحب حساب</label>
                <input style={inputStyle} value={payoutForm.account_holder_name} onChange={(e) => setPayoutForm({ ...payoutForm, account_holder_name: e.target.value })} required />
              </div>
              <div style={fieldStyle}>
                <label style={labelStyle}>شماره کارت ۱۶ رقمی (اختیاری)</label>
                <input dir="ltr" placeholder="6002123456781234" style={inputStyle} value={payoutForm.card_number} onChange={(e) => setPayoutForm({ ...payoutForm, card_number: e.target.value })} />
              </div>
              <div className="wallet-tab__modal-actions">
                <button type="button" style={btnGhost} onClick={() => setShowPayoutModal(false)}>انصراف</button>
                <button type="submit" style={btnPrimary} disabled={submitting}>{submitting ? 'در حال ارسال…' : 'ثبت درخواست تسویه'}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default WalletTab;
