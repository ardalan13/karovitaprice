import React, { useState, useEffect } from 'react';
import { X, User, ShoppingBag, CreditCard, Calendar, Link as LinkIcon, ExternalLink } from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => {
  try { return Number(n || 0).toLocaleString('fa-IR'); } catch { return String(n || 0); }
};

const formatDate = (d) => {
  if (!d) return '—';
  try { return new Date(d).toLocaleDateString('fa-IR'); } catch { return '—'; }
};

const formatDateTime = (d) => {
  if (!d) return '—';
  try { return new Date(d).toLocaleString('fa-IR'); } catch { return '—'; }
};

/**
 * مودال جزئیات همکار برای پنل ادمین
 * نمایش لیست کامل کاربران معرفی‌شده با وضعیت خرید و پلن‌های خریداری شده
 */
export function ColleagueDetailsModal({ colleagueId, title, onClose }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        setLoading(true);
        const res = await api(`/admin/partners/${colleagueId}/details`);
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) setError(err?.message || 'دریافت جزئیات انجام نشد.');
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [colleagueId]);

  if (loading && !data) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" style={{ maxWidth: '800px', width: '90%' }} onClick={e => e.stopPropagation()}>
          <div style={{ padding: '20px', textAlign: 'center' }}>در حال دریافت جزئیات…</div>
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="modal-overlay" onClick={onClose}>
        <div className="modal" style={{ maxWidth: '800px', width: '90%' }} onClick={e => e.stopPropagation()}>
          <div style={{ padding: '20px', textAlign: 'center', color: '#ef4444' }}>
            {error || 'همکار یافت نشد.'}
            <button className="btn-secondary" style={{ marginTop: '12px' }} onClick={onClose}>بستن</button>
          </div>
        </div>
      </div>
    );
  }

  const { colleague, summary, referred_details } = data;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal" style={{ maxWidth: '900px', width: '95%', maxHeight: '85vh', display: 'flex', flexDirection: 'column' }} onClick={e => e.stopPropagation()}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '16px 20px', borderBottom: '1px solid rgba(148, 163, 184, 0.2)' }}>
          <div>
            <h2 style={{ margin: 0, fontSize: '1.1rem' }}>جزئیات همکار: {title}</h2>
            <p style={{ margin: '4px 0 0', fontSize: '0.85rem', opacity: 0.7 }}>
              کد معرف: <code style={{ background: 'rgba(59, 130, 246, 0.12)', padding: '2px 6px', borderRadius: '4px' }}>{colleague.referral_code || '—'}</code>
              {colleague.referral_code_active === false && (
                <span
                  style={{
                    marginRight: '6px',
                    padding: '2px 7px',
                    borderRadius: '6px',
                    background: 'rgba(245, 158, 11, 0.14)',
                    color: '#92400e',
                    fontSize: '0.78rem',
                  }}
                >
                  غیرفعال (نماینده/مدیر فروش)
                </span>
              )}
              {' | '}
              {colleague.referral_code_active === false || !colleague.referral_link ? (
                <span style={{ opacity: 0.65, fontSize: '0.82rem' }}>لینک دعوت غیرفعال است</span>
              ) : (
                <a href={colleague.referral_link} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--primary)', textDecoration: 'none' }}>
                  <ExternalLink size={12} style={{ verticalAlign: 'middle', marginRight: '4px' }} /> لینک دعوت
                </a>
              )}
            </p>
          </div>
          <button className="btn-ghost" onClick={onClose} style={{ padding: '6px' }}><X size={20} /></button>
        </div>

        <div style={{ padding: '16px 20px', borderBottom: '1px solid rgba(148, 163, 184, 0.1)', display: 'flex', gap: '24px', flexWrap: 'wrap', fontSize: '0.9rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <User size={16} /> <span>معرفی‌شده‌ها: <b>{faNum(summary.referred_count)}</b></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <ShoppingBag size={16} /> <span>خریدکرده‌ها: <b>{faNum(summary.purchased_count)}</b></span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <LinkIcon size={16} /> <span>موبایل: {colleague.display_mobile || '—'}</span>
          </div>
        </div>

        <div style={{ flex: 1, overflow: 'auto', padding: '16px 20px' }}>
          {error && <div className="alert error" style={{ marginBottom: '14px' }}>{error}</div>}

          {referred_details.length === 0 ? (
            <p style={{ textAlign: 'center', opacity: 0.6, marginTop: '24px' }}>این همکار هنوز کاربری معرفی نکرده یا خرید نداشته است.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.85rem' }}>
                <thead>
                  <tr style={{ textAlign: 'right', opacity: 0.7, borderBottom: '2px solid rgba(148, 163, 184, 0.2)' }}>
                    <th style={{ padding: '10px 8px' }}>نام</th>
                    <th style={{ padding: '10px 8px', direction: 'ltr', textAlign: 'right' }}>موبایل</th>
                    <th style={{ padding: '10px 8px' }}>وضعیت خرید</th>
                    <th style={{ padding: '10px 8px' }}>تعداد سفارشات</th>
                    <th style={{ padding: '10px 8px' }}>اشتراک‌های فعال</th>
                    <th style={{ padding: '10px 8px' }}>پلن‌های خریداری</th>
                    <th style={{ padding: '10px 8px' }}>تاریخ عضویت</th>
                  </tr>
                </thead>
                <tbody>
                  {referred_details.map((r) => (
                    <tr key={r.id} style={{ borderTop: '1px solid rgba(148, 163, 184, 0.15)' }}>
                      <td style={{ padding: '10px 8px' }}>
                        <div style={{ fontWeight: 500 }}>{r.first_name || ''} {r.last_name || ''}</div>
                        <div style={{ fontSize: '0.75rem', opacity: 0.6 }}># {r.id}</div>
                      </td>
                      <td style={{ padding: '10px 8px', direction: 'ltr', textAlign: 'right' }}>
                        {r.mobile_masked || '—'}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                        {r.purchased ? (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(34, 197, 94, 0.12)', color: '#22c55e', padding: '3px 8px', borderRadius: '12px', fontSize: '0.75rem' }}>
                            <ShoppingBag size={10} /> خریداری کرده
                          </span>
                        ) : (
                          <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: 'rgba(148, 163, 184, 0.12)', color: '#64748b', padding: '3px 8px', borderRadius: '12px', fontSize: '0.75rem' }}>
                            بدون خرید
                          </span>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                        <b>{faNum(r.order_count)}</b>
                      </td>
                      <td style={{ padding: '10px 8px', textAlign: 'center' }}>
                        <b>{faNum(r.subscription_count)}</b>
                      </td>
                      <td style={{ padding: '10px 8px' }}>
                        {r.plans.length > 0 ? (
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                            {r.plans.map((plan, idx) => (
                              <span key={idx} style={{ background: 'rgba(59, 130, 246, 0.12)', color: '#3b82f6', padding: '2px 8px', borderRadius: '4px', fontSize: '0.7rem' }}>
                                {plan}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span style={{ opacity: 0.5, fontSize: '0.75rem' }}>—</span>
                        )}
                      </td>
                      <td style={{ padding: '10px 8px', whiteSpace: 'nowrap' }}>
                        {formatDate(r.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div style={{ padding: '16px 20px', borderTop: '1px solid rgba(148, 163, 184, 0.2)', display: 'flex', justifyContent: 'flex-end' }}>
          <button className="btn-secondary" onClick={onClose}>بستن</button>
        </div>
      </div>
    </div>
  );
}

export default ColleagueDetailsModal;