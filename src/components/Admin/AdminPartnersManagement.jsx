import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Users, Search, RefreshCw, AlertCircle, ShoppingBag, Eye, Link as LinkIcon } from 'lucide-react';
import { api } from '../../services/api';
import { ColleagueDetailsModal } from './ColleagueDetailsModal';
import { AgentFullProfileModal } from './AgentFullProfileModal';

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

const formatDate = (d) => {
  if (!d) return '—';
  try {
    return new Date(d).toLocaleDateString('fa-IR');
  } catch {
    return '—';
  }
};

/**
 * پنل ادمین: «مدیریت همکاران»
 * فقط فهرست همکاران + کد معرف + تعداد معرفی‌شده‌ها.
 * (بدون فرآیند تاییدیه، بدون قرارداد و بدون پورسانت/تسویه)
 */
export function AdminPartnersManagement() {
  const [rows, setRows] = useState([]);
  const [count, setCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const [detailsFor, setDetailsFor] = useState(null);
  const [fullProfileFor, setFullProfileFor] = useState(null);
  const timerRef = useRef(null);

  const load = useCallback(async (q) => {
    setLoading(true);
    try {
      const res = await api(q ? `/admin/partners?q=${encodeURIComponent(q)}` : '/admin/partners');
      const list = Array.isArray(res?.colleagues) ? res.colleagues : [];
      setRows(list);
      setCount(Number(res?.count ?? list.length));
      setError('');
    } catch (err) {
      setError(err?.message || 'دریافت فهرست همکاران انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load('');
    return () => clearTimeout(timerRef.current);
  }, [load]);

  const onSearch = (value) => {
    setQuery(value);
    clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => load(value.trim()), 400);
  };

  const totalReferred = rows.reduce((sum, r) => sum + Number(r.referred_users_count || 0), 0);
  const totalPurchased = rows.reduce((sum, r) => sum + Number(r.purchased_referrals_count || 0), 0);

  return (
    <div className="page-head" style={{ display: 'block' }}>
      <div style={{ marginBottom: '16px' }}>
        <h1 style={{ marginBottom: '6px' }}>مدیریت همکاران</h1>
        <p style={{ margin: 0 }}>
          کد معرف اختصاصی همکارانی که کاربر معرفی کرده یا کاربرشان خرید کرده است.
        </p>
      </div>

      {error && (
        <div className="alert error" style={{ marginBottom: '14px' }}>
          <AlertCircle size={16} /> {error}
        </div>
      )}

      <div className="stats admin-stats" style={{ marginBottom: '16px' }}>
        <div className="stat">
          <Users size={18} />
          <div>
            <span>همکاران</span>
            <b>{faNum(count)}</b>
          </div>
        </div>
        <div className="stat">
          <ShoppingBag size={18} />
          <div>
            <span>کاربران معرفی‌شده</span>
            <b>{faNum(totalReferred)}</b>
          </div>
        </div>
        <div className="stat">
          <ShoppingBag size={18} />
          <div>
            <span>خریدکرده‌ها</span>
            <b>{faNum(totalPurchased)}</b>
          </div>
        </div>
      </div>

      <div className="panel">
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 260px' }}>
            <Search
              size={16}
              style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)', opacity: 0.55 }}
            />
            <input
              className="form-input"
              style={{ paddingRight: '34px' }}
              placeholder="جستجو در نام، موبایل یا کد معرف"
              value={query}
              onChange={(e) => onSearch(e.target.value)}
            />
          </div>
          <button type="button" className="btn-secondary" onClick={() => load(query.trim())} disabled={loading}>
            <RefreshCw size={15} /> بروزرسانی
          </button>
        </div>

        {loading && rows.length === 0 ? (
          <p style={{ marginTop: '14px' }}>در حال دریافت…</p>
        ) : rows.length === 0 ? (
          <p style={{ marginTop: '14px' }}>هیچ همکاری مطابق جستجو پیدا نشد.</p>
        ) : (
          <div style={{ overflowX: 'auto', marginTop: '14px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.9rem' }}>
              <thead>
                <tr style={{ textAlign: 'right', opacity: 0.75 }}>
                  <th style={{ padding: '8px' }}>نام</th>
                  <th style={{ padding: '8px' }}>موبایل</th>
                  <th style={{ padding: '8px' }}>
                    <LinkIcon size={13} /> کد معرف
                  </th>
                  <th style={{ padding: '8px' }}>معرفی‌شده</th>
                  <th style={{ padding: '8px' }}>خریدکرده</th>
                  <th style={{ padding: '8px' }}>تاریخ عضویت</th>
                  <th style={{ padding: '8px' }}>جزئیات</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} style={{ borderTop: '1px solid rgba(148, 163, 184, 0.25)' }}>
                    <td style={{ padding: '8px' }}>{r.display_name || `کاربر #${r.id}`}</td>
                    <td style={{ padding: '8px', direction: 'ltr', textAlign: 'right' }}>{r.display_mobile || '—'}</td>
                    <td style={{ padding: '8px' }}>
                      {r.referral_code ? (
                        <code style={{ padding: '2px 8px', borderRadius: '6px', background: 'rgba(59, 130, 246, 0.12)' }}>
                          {r.referral_code}
                        </code>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td style={{ padding: '8px' }}>{faNum(r.referred_users_count)}</td>
                    <td style={{ padding: '8px' }}>{faNum(r.purchased_referrals_count)}</td>
                    <td style={{ padding: '8px' }}>{formatDate(r.created_at)}</td>
                    <td style={{ padding: '8px' }}>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '12.5px' }}
                          onClick={() => setDetailsFor(r)}
                        >
                          <Eye size={14} /> جزئیات
                        </button>
                        <button
                          type="button"
                          className="btn-secondary"
                          style={{ padding: '5px 10px', fontSize: '12.5px' }}
                          onClick={() => setFullProfileFor({ id: r.id, title: r.display_name })}
                        >
                          پرونده کامل
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {fullProfileFor?.id && (
        <AgentFullProfileModal
          userId={fullProfileFor.id}
          title={fullProfileFor.title}
          onClose={() => setFullProfileFor(null)}
        />
      )}

      {detailsFor && (
        <ColleagueDetailsModal
          colleagueId={detailsFor.id}
          title={detailsFor.display_name || `کاربر #${detailsFor.id}`}
          onClose={() => setDetailsFor(null)}
        />
      )}
    </div>
  );
}

export default AdminPartnersManagement;
