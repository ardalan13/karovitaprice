import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Wallet,
  RefreshCw,
  AlertCircle,
  Clock,
  Receipt,
  CreditCard,
  Percent,
  Banknote,
  Filter,
  CheckCircle2,
  XCircle,
  Hourglass,
} from 'lucide-react';
import { api } from '../../services/api';
import './FinancialReportView.css';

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
  background: 'var(--bg-surface, #ffffff)',
  color: 'var(--text-secondary, #334155)',
  border: '1px solid var(--border-color, #cbd5e1)',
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
  border: '1px solid var(--border-color, #e2e8f0)',
  borderRadius: 8,
  padding: '9px 12px',
  fontSize: 13,
  fontFamily: 'inherit',
  boxSizing: 'border-box',
  background: 'var(--bg-input, #ffffff)',
  color: 'var(--text-body, #1e293b)',
};

const labelStyle = {
  fontSize: 12.5,
  fontWeight: 600,
  color: 'var(--text-secondary, #475569)',
  display: 'block',
  marginBottom: 6,
};

const fieldStyle = { marginBottom: 14 };

const TX_TYPES = {
  DIRECT_COMMISSION: 'پورسانت فروش مستقیم',
  MANAGER_COMMISSION: 'پورسانت مدیریت شبکه',
  COMMISSION_REVERSAL: 'برگشت پورسانت',
  WITHDRAWAL_LOCK: 'بلوکه برای تسویه',
  WITHDRAWAL_COMPLETED: 'تسویه پرداخت‌شده',
  WITHDRAWAL_REFUND: 'بازگشت وجه ردشده',
  MANUAL_ADJUSTMENT: 'تنظیم دستی',
};

// منبع درآمد: تفکیک پورسانت شخصی (نقش نماینده) از پورسانت تیمی (نقش مدیر فروش)
const TX_SOURCE = {
  personal: { label: 'شخصی (نماینده)', bg: '#dbeafe', color: '#1d4ed8' },
  team: { label: 'تیمی (مدیر فروش)', bg: '#ede9fe', color: '#6d28d9' },
  other: { label: 'مالی', bg: '#f1f5f9', color: '#475569' },
};

const txSource = (t) => {
  if (t.type === 'DIRECT_COMMISSION') return 'personal';
  if (t.type === 'MANAGER_COMMISSION') return 'team';
  if (t.type === 'COMMISSION_REVERSAL') return t.source_agent_name ? 'team' : 'personal';
  return 'other';
};

const TX_FILTERS = [
  { id: 'all', label: 'همه' },
  { id: 'personal', label: 'پورسانت شخصی' },
  { id: 'team', label: 'پورسانت تیمی' },
  { id: 'withdraw', label: 'برداشت و تسویه' },
];

const PAYOUT_STATUS = {
  pending: { label: 'در انتظار بررسی', bg: '#fef9c3', color: '#854d0e', Icon: Hourglass },
  paid: { label: 'پرداخت شد', bg: '#dcfce7', color: '#166534', Icon: CheckCircle2 },
  rejected: { label: 'رد شد', bg: '#fee2e2', color: '#991b1b', Icon: XCircle },
};

const TABS = [
  { id: 'report', label: 'گزارش مالی', Icon: Receipt },
  { id: 'payout', label: 'درخواست تسویه حساب', Icon: Banknote },
  { id: 'history', label: 'گزارش تسویه‌حساب‌ها', Icon: CreditCard },
];

export function FinancialReportView() {
  const [wallet, setWallet] = useState(null);
  const [txs, setTxs] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState({ type: '', text: '' });
  const [tab, setTab] = useState('report');
  const [txFilter, setTxFilter] = useState('all');
  const [selectedTx, setSelectedTx] = useState(null);
  const [showPayoutForm, setShowPayoutForm] = useState(false);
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
      flash('error', e.message || 'خطا در دریافت اطلاعات مالی');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadWallet();
  }, [loadWallet]);

  const available = Number(wallet?.available_balance || 0);
  const pending = Number(wallet?.pending_balance || 0);
  const locked = Number(wallet?.locked_balance || 0);
  const totalEarned = Number(wallet?.total_earned || 0);
  const totalWithdrawn = Number(wallet?.total_withdrawn || 0);
  const commission = wallet?.commission || {};
  const minWithdrawal = Number(commission.min_withdrawal_amount || 100000);
  const canRequest = available >= minWithdrawal;
  const hasPendingPayout = payouts.some((p) => p.status === 'pending');

  const filteredTxs = useMemo(() => {
    if (txFilter === 'all') return txs;
    if (txFilter === 'withdraw') return txs.filter((t) => String(t.type || '').startsWith('WITHDRAWAL') || t.type === 'MANUAL_ADJUSTMENT');
    return txs.filter((t) => txSource(t) === txFilter);
  }, [txs, txFilter]);

  const handlePayoutSubmit = async (e) => {
    e.preventDefault();
    const amount = Number(payoutForm.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) return flash('error', 'مبلغ درخواستی را وارد کنید.');
    if (amount < minWithdrawal) return flash('error', `حداقل برداشت ${faNum(minWithdrawal)} تومان است.`);
    if (amount > available) return flash('error', 'مبلغ درخواست بیشتر از موجودی قابل برداشت است.');
    if (!/^IR\d{24}$/i.test(payoutForm.iban.trim().replace(/[\s-]/g, ''))) return flash('error', 'شماره شبا باید با IR شروع شود و ۲۴ رقم داشته باشد.');
    if (!payoutForm.account_holder_name.trim()) return flash('error', 'نام صاحب حساب را وارد کنید.');
    if (payoutForm.card_number.trim() && !/^\d{16}$/.test(payoutForm.card_number.trim())) return flash('error', 'شماره کارت باید ۱۶ رقم باشد.');
    setSubmitting(true);
    try {
      const res = await api('/wallet/payouts', {
        method: 'POST',
        body: {
          amount,
          iban: payoutForm.iban.trim().replace(/[\s-]/g, '').toUpperCase(),
          card_number: payoutForm.card_number.trim() || null,
          account_holder_name: payoutForm.account_holder_name.trim(),
        },
      });
      flash('success', res.message || 'درخواست تسویه ثبت شد.');
      setShowPayoutForm(false);
      setPayoutForm((f) => ({ ...f, amount: '' }));
      await loadWallet();
    } catch (e2) {
      flash('error', e2.message || 'ثبت درخواست تسویه انجام نشد');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="fin-report__loading" dir="rtl" role="status">
        <RefreshCw size={18} aria-hidden="true" /> در حال بارگذاری اطلاعات مالی…
      </div>
    );
  }

  return (
    <div className="fin-report" dir="rtl">
      <div className="fin-report__heading">
        <div>
          <h2><Wallet size={22} color="#0870d1" /> گزارش مالی و تسویه‌حساب</h2>
          <p>گزارش وضعیت کیف پول، تراکنش‌ها، درخواست تسویه و سوابق تسویه‌حساب‌ها</p>
        </div>
        <div className="fin-report__actions">
          <button type="button" style={btnGhost} onClick={loadWallet}>
            <RefreshCw size={14} /> بروزرسانی
          </button>
        </div>
      </div>

      {msg.text && (
        <div
          className="fin-report__alert"
          style={{
            background: msg.type === 'error' ? '#fef2f2' : '#ecfdf5',
            borderColor: msg.type === 'error' ? '#fecaca' : '#a7f3d0',
            color: msg.type === 'error' ? '#991b1b' : '#065f46',
          }}
        >
          {msg.text}
        </div>
      )}

      <div className="fin-report__tabs" role="tablist" aria-label="بخش‌های گزارش مالی">
        {TABS.map(({ id, label, Icon }) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            className={`fin-report__tab${tab === id ? ' is-active' : ''}`}
            onClick={() => setTab(id)}
          >
            <Icon size={16} /> {label}
          </button>
        ))}
      </div>

      {tab === 'report' && (
        <>
          <div className="fin-report__card">
            <h3 className="fin-report__section-title">خلاصه کیف پول</h3>
            <div className="fin-report__balances">
              <div className="fin-report__stat">
                موجودی قابل برداشت
                <strong className="fin-report__amount">{faMoney(available)}</strong>
              </div>
              <div className="fin-report__stat">
                در انتظار دوره ۱۴ روزه
                <strong>{faMoney(pending)}</strong>
              </div>
              <div className="fin-report__stat">
                در انتظار تسویه
                <strong>{faMoney(locked)}</strong>
              </div>
              <div className="fin-report__stat">
                کل درآمد کسب‌شده
                <strong>{faMoney(totalEarned)}</strong>
                <small>تسویه‌شده: {faMoney(totalWithdrawn)}</small>
              </div>
            </div>
            <div className="fin-report__commission">
              <Percent size={14} />
              <span>
                نرخ پورسانت فعلی: نماینده {faNum(commission.agent_commission_rate ?? 0)}٪ | مدیر فروش {faNum(commission.manager_commission_rate ?? 5)}٪ | پاداش تیمی نماینده {faNum(commission.team_incentive_rate ?? 0)}٪ | حداقل برداشت {faMoney(minWithdrawal)}
              </span>
            </div>
          </div>

          <div className="fin-report__card">
            <div className="fin-report__section-head">
              <h3 className="fin-report__section-title">تاریخچه تراکنش‌ها و پورسانت‌ها</h3>
              <span className="fin-report__section-meta">{faNum(filteredTxs.length)} از {faNum(txs.length)} تراکنش</span>
            </div>
            <div className="fin-report__filters" role="group" aria-label="فیلتر تراکنش‌ها">
              <Filter size={14} />
              {TX_FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  className={`fin-report__filter${txFilter === f.id ? ' is-active' : ''}`}
                  onClick={() => setTxFilter(f.id)}
                >
                  {f.label}
                </button>
              ))}
            </div>
            {filteredTxs.length === 0 ? (
              <div className="fin-report__empty">
                <Receipt size={36} color="#cbd5e1" />
                <p>تراکنشی برای نمایش وجود ندارد.</p>
              </div>
            ) : (
              <div className="fin-report__table-wrap">
                <table className="fin-report__table">
                  <thead>
                    <tr>
                      <th>تاریخ</th>
                      <th>نوع</th>
                      <th>منبع</th>
                      <th>مبلغ</th>
                      <th>درصد</th>
                      <th>توضیح</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredTxs.slice(0, 50).map((t) => {
                      const isWithdraw = String(t.type || '').startsWith('WITHDRAWAL');
                      const color = t.type === 'WITHDRAWAL_COMPLETED' ? '#166534' : t.type === 'WITHDRAWAL_REFUND' ? '#dc2626' : isWithdraw ? '#92400e' : '#0870d1';
                      const pendingHold = t.available_at && new Date(t.available_at).getTime() > Date.now() && String(t.type).endsWith('COMMISSION');
                      const src = TX_SOURCE[txSource(t)];
                      return (
                        <tr key={t.id}>
                          <td className="fin-report__date">{t.created_at ? new Date(t.created_at).toLocaleDateString('fa-IR') : '—'}</td>
                          <td>
                            <span style={{ color }}>{TX_TYPES[t.type] || t.type}</span>
                            {pendingHold && <span title={`قابل برداشت از ${new Date(t.available_at).toLocaleDateString('fa-IR')}`} className="fin-report__hold"><Clock size={12} /></span>}
                          </td>
                          <td><span style={{ ...badgeStyle, background: src.bg, color: src.color }}>{src.label}</span></td>
                          <td className="fin-report__amount">{faMoney(t.amount)}</td>
                          <td>{t.percentage_applied != null ? `${faNum(t.percentage_applied)}٪` : '—'}</td>
                          <td className="fin-report__desc">
                            {t.description || '—'}
                            {t.source_agent_name ? <span className="fin-report__muted"> (از فروش {t.source_agent_name})</span> : null}
                          </td>
                          <td>
                            <button type="button" className="fin-report__details-btn" onClick={() => setSelectedTx(t)}>
                              جزئیات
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

          {selectedTx && (
            <div className="fin-report__overlay" onClick={() => setSelectedTx(null)}>
              <div className="fin-report__modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
                <div className="fin-report__modal-head">
                  <h3>جزئیات تراکنش #{selectedTx.id}</h3>
                  <button type="button" style={btnGhost} onClick={() => setSelectedTx(null)}>بستن</button>
                </div>
                <dl className="fin-report__dl">
                  <dt>نوع</dt><dd>{TX_TYPES[selectedTx.type] || selectedTx.type}</dd>
                  <dt>منبع</dt><dd>{TX_SOURCE[txSource(selectedTx)].label}</dd>
                  <dt>مبلغ</dt><dd>{faMoney(selectedTx.amount)}</dd>
                  <dt>مبلغ پایه</dt><dd>{selectedTx.base_amount != null ? faMoney(selectedTx.base_amount) : '—'}</dd>
                  <dt>درصد اعمال‌شده</dt><dd>{selectedTx.percentage_applied != null ? `${faNum(selectedTx.percentage_applied)}٪` : '—'}</dd>
                  <dt>مشتری</dt><dd>{selectedTx.customer_name || '—'}</dd>
                  <dt>نماینده منبع</dt><dd>{selectedTx.source_agent_name || '—'}</dd>
                  <dt>تاریخ ثبت</dt><dd>{selectedTx.created_at ? new Date(selectedTx.created_at).toLocaleString('fa-IR') : '—'}</dd>
                  <dt>قابل برداشت از</dt><dd>{selectedTx.available_at ? new Date(selectedTx.available_at).toLocaleString('fa-IR') : '—'}</dd>
                  <dt>توضیح</dt><dd>{selectedTx.description || '—'}</dd>
                </dl>
              </div>
            </div>
          )}
        </>
      )}

      {tab === 'payout' && (
        <div className="fin-report__card">
          <h3 className="fin-report__section-title">درخواست تسویه حساب</h3>
          <div className="fin-report__balances">
            <div className="fin-report__stat">
              موجودی قابل برداشت
              <strong className="fin-report__amount">{faMoney(available)}</strong>
            </div>
            <div className="fin-report__stat">
              در انتظار تسویه (بلوکه‌شده)
              <strong>{faMoney(locked)}</strong>
            </div>
            <div className="fin-report__stat">
              حداقل مبلغ برداشت
              <strong>{faMoney(minWithdrawal)}</strong>
            </div>
          </div>

          {hasPendingPayout && (
            <div className="fin-report__alert" style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e' }}>
              <AlertCircle size={16} />
              <span>یک درخواست تسویه در انتظار بررسی دارید؛ تا تعیین وضعیت آن امکان ثبت درخواست جدید نیست.</span>
            </div>
          )}
          {!canRequest && available > 0 && (
            <div className="fin-report__alert" style={{ background: '#fffbeb', borderColor: '#fcd34d', color: '#92400e' }}>
              <AlertCircle size={16} />
              <span>حداقل برداشت {faMoney(minWithdrawal)} است. موجودی قابل برداشت فعلی: {faMoney(available)}</span>
            </div>
          )}

          <div className="fin-report__payout-actions">
            <button
              type="button"
              style={canRequest && !hasPendingPayout ? btnPrimary : btnDisabled}
              onClick={() => setShowPayoutForm(true)}
              disabled={!canRequest || hasPendingPayout}
            >
              ثبت درخواست تسویه
            </button>
            <button type="button" style={btnGhost} onClick={loadWallet}>
              <RefreshCw size={14} /> بروزرسانی موجودی
            </button>
          </div>

          <p className="fin-report__hint">
            مبلغ درخواستی پس از ثبت از موجودی قابل برداشت کسر و تا زمان پرداخت به حالت «در انتظار تسویه» منتقل می‌شود.
            واریز فقط به شبا/حساب به نام خودتان انجام می‌شود.
          </p>

          {showPayoutForm && (
            <div className="fin-report__overlay" onClick={() => setShowPayoutForm(false)}>
              <div className="fin-report__modal" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}>
                <div className="fin-report__modal-head">
                  <h3>درخواست تسویه حساب</h3>
                  <button type="button" style={btnGhost} onClick={() => setShowPayoutForm(false)}>انصراف</button>
                </div>
                <form onSubmit={handlePayoutSubmit}>
                  <div style={fieldStyle}>
                    <label style={labelStyle}>مبلغ درخواستی (تومان)</label>
                    <input type="number" style={inputStyle} value={payoutForm.amount} onChange={(e) => setPayoutForm({ ...payoutForm, amount: e.target.value })} required min={minWithdrawal} max={available} />
                    <small className="fin-report__hint">حداقل {faMoney(minWithdrawal)} | حداکثر {faMoney(available)}</small>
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
                  <div className="fin-report__modal-actions">
                    <button type="button" style={btnGhost} onClick={() => setShowPayoutForm(false)}>انصراف</button>
                    <button type="submit" style={btnPrimary} disabled={submitting}>{submitting ? 'در حال ارسال…' : 'ثبت درخواست تسویه'}</button>
                  </div>
                </form>
              </div>
            </div>
          )}
        </div>
      )}

      {tab === 'history' && (
        <div className="fin-report__card">
          <div className="fin-report__section-head">
            <h3 className="fin-report__section-title">سوابق درخواست‌های تسویه</h3>
            <span className="fin-report__section-meta">{faNum(payouts.length)} درخواست</span>
          </div>
          {payouts.length === 0 ? (
            <div className="fin-report__empty">
              <CreditCard size={36} color="#cbd5e1" />
              <p>هنوز درخواست تسویه‌ای ثبت نکرده‌اید.</p>
            </div>
          ) : (
            <div className="fin-report__table-wrap">
              <table className="fin-report__table">
                <thead>
                  <tr>
                    <th>تاریخ درخواست</th>
                    <th>مبلغ</th>
                    <th>وضعیت</th>
                    <th>کد رهگیری / رسید</th>
                    <th>شبا</th>
                    <th>یادداشت / دلیل رد</th>
                  </tr>
                </thead>
                <tbody>
                  {payouts.map((p) => {
                    const st = PAYOUT_STATUS[p.status] || PAYOUT_STATUS.pending;
                    const StIcon = st.Icon;
                    return (
                      <tr key={p.id}>
                        <td className="fin-report__date">{p.created_at ? new Date(p.created_at).toLocaleDateString('fa-IR') : '—'}</td>
                        <td className="fin-report__amount">{faMoney(p.amount)}</td>
                        <td>
                          <span style={{ ...badgeStyle, background: st.bg, color: st.color }}>
                            <StIcon size={12} style={{ marginLeft: 4 }} /> {st.label}
                          </span>
                        </td>
                        <td className="fin-report__tracking">{p.tracking_code || '—'}</td>
                        <td className="fin-report__tracking">{p.iban ? `${p.iban.slice(0, 6)}…${p.iban.slice(-4)}` : '—'}</td>
                        <td className="fin-report__desc">{p.admin_note || '—'}</td>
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
}

export default FinancialReportView;
