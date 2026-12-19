import React, { useCallback, useEffect, useState } from 'react';
import { Copy, Crown, Info, Link2, Users } from 'lucide-react';
import { api } from '../../services/api';
import { AgentFullInfoModal } from './AgentFullInfoModal';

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

const btnGhost = {
  background: '#fff',
  color: '#3730a3',
  border: '1px solid #c7d2fe',
  borderRadius: 8,
  padding: '6px 12px',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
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
  const [myCode, setMyCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [infoAgent, setInfoAgent] = useState(null); // نماینده‌ای که مودال اطلاعات کاملش باز است

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('/affiliate/manager/team');
      setTeam(Array.isArray(res?.team) ? res.team : []);
      setMyCode(res?.my_code || '');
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

  const copyText = async (text, key) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(key);
    setTimeout(() => setCopied(''), 1500);
  };

  const inviteLink = myCode && typeof window !== 'undefined'
    ? `${window.location.origin}/dashboard?tab=affiliate&smc=${encodeURIComponent(myCode)}`
    : '';

  return (
    <div style={{ ...card, marginBottom: 16, borderColor: '#c7d2fe' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}>
        <Crown size={20} color="#b45309" />
        <div style={{ fontWeight: 700, color: '#1e293b' }}>سطح ۲: مدیر فروش کارویتا — تیم من</div>
      </div>

      {myCode ? (
        <div style={{ border: '1px solid #e0e7ff', background: '#eef2ff', borderRadius: 10, padding: '12px 14px', marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 700, color: '#3730a3', marginBottom: 6 }}>کد معرف اختصاصی جذب نماینده</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <code dir="ltr" style={{ fontSize: 15, fontWeight: 800, color: '#312e81', background: '#fff', border: '1px solid #c7d2fe', borderRadius: 8, padding: '4px 10px' }}>{myCode}</code>
            <button type="button" style={btnGhost} onClick={() => copyText(myCode, 'code')}>
              <Copy size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />{copied === 'code' ? 'کپی شد!' : 'کپی کد'}
            </button>
            {inviteLink ? (
              <button type="button" style={btnGhost} onClick={() => copyText(inviteLink, 'link')}>
                <Link2 size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />{copied === 'link' ? 'کپی شد!' : 'کپی لینک دعوت'}
              </button>
            ) : null}
          </div>
          <div style={{ fontSize: 12, color: '#4338ca', marginTop: 6, lineHeight: 1.8 }}>
            کد را به نماینده جدید بدهید تا در فرم «درخواست نمایندگی» وارد کند؛ پس از تایید، به‌صورت خودکار به تیم شما متصل می‌شود.
          </div>
        </div>
      ) : null}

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
                <th style={th}>عملیات</th>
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
                  <td style={td}>
                    <button
                      type="button"
                      style={btnGhost}
                      onClick={() => setInfoAgent(m)}
                    >
                      <Info size={14} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                      اطلاعات کامل
                    </button>
                  </td>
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

      {infoAgent ? (
        <AgentFullInfoModal
          agentId={infoAgent.id}
          agentName={[infoAgent.first_name, infoAgent.last_name].filter(Boolean).join(' ') || infoAgent.full_name || infoAgent.mobile}
          onClose={() => setInfoAgent(null)}
        />
      ) : null}
    </div>
  );
}

export default ManagerTeamView;
