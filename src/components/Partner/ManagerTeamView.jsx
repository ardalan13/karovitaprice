import React, { useCallback, useEffect, useState } from 'react';
import { Crown, Users } from 'lucide-react';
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

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 13,
};

const th = {
  textAlign: 'right',
  padding: '8px 10px',
  background: '#f8fafc',
  color: '#475569',
  fontWeight: 700,
  borderBottom: '1px solid #e2e8f0',
  whiteSpace: 'nowrap',
};

const td = {
  padding: '8px 10px',
  borderBottom: '1px solid #f1f5f9',
  color: '#334155',
  whiteSpace: 'nowrap',
};

export function ManagerTeamView() {
  const [team, setTeam] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('/affiliate/manager/team');
      setTeam(Array.isArray(res?.team) ? res.team : []);
      setError('');
    } catch (err) {
      setError(err?.message || 'دریافت فهرست تیم انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  return (
    <div style={{ ...card, marginBottom: 16, borderColor: '#c7d2fe' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <Crown size={20} color="#b45309" />
        <div style={{ fontWeight: 700, color: '#1e293b' }}>سطح ۲: مدیر فروش کارویتا — تیم من</div>
      </div>
      <div style={{ fontSize: 13.5, color: '#475569', lineHeight: 1.9, marginBottom: 10 }}>
        نمایندگان زیرمجموعه شما و عملکرد فروش هر کدام.
      </div>

      {loading ? (
        <p style={{ margin: 0, fontSize: 13.5, color: '#64748b' }}>در حال دریافت…</p>
      ) : error ? (
        <p style={{ margin: 0, fontSize: 13.5, color: '#991b1b' }}>{error}</p>
      ) : team.length === 0 ? (
        <p style={{ margin: 0, fontSize: 13.5, color: '#64748b' }}>هنوز نمایند‌ه‌ای زیرمجموعه شما نیست.</p>
      ) : (
        <div style={{ overflowX: 'auto' }}>
          <table style={tableStyle}>
            <thead>
              <tr>
                <th style={th}>نماینده</th>
                <th style={th}>موبایل</th>
                <th style={th}>مشتری تاییدشده</th>
                <th style={th}>پورسانت مدیریت شما</th>
                <th style={th}>وضعیت</th>
              </tr>
            </thead>
            <tbody>
              {team.map((m) => (
                <tr key={m.id}>
                  <td style={td}>
                    {[m.first_name, m.last_name].filter(Boolean).join(' ') || m.full_name || `کاربر #${m.id}`}
                  </td>
                  <td style={{ ...td, direction: 'ltr', textAlign: 'right' }}>{m.mobile || m.phone || '—'}</td>
                  <td style={td}>{faNum(m.verified_customers_count || 0)}</td>
                  <td style={{ ...td, color: '#166534', fontWeight: 600 }}>{`${faNum(m.manager_commission_earned || 0)} تومان`}</td>
                  <td style={td}>{m.affiliate_role || m.effective_role || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 10, fontSize: 12.5, color: '#64748b' }}>
        <Users size={14} />
        <span>تعداد زیرمجموعه: {faNum(team.length)}</span>
      </div>
    </div>
  );
}

export default ManagerTeamView;
