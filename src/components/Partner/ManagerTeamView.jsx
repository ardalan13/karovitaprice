import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, Crown, Info, Link2, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { api } from '../../services/api';
import { AgentFullInfoModal } from './AgentFullInfoModal';
import { ContractGateModal } from './ContractGateModal';

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

const card = {
  background: 'var(--bg-surface-elevated, #ffffff)',
  color: 'var(--text-main, #0f172a)',
  border: '1px solid var(--border-color, #e2e8f0)',
  borderRadius: 14,
  padding: '18px 20px',
  boxShadow: '0 1px 2px rgba(15,23,42,0.04)',
};

const btnGhost = {
  background: 'var(--bg-surface-elevated, #fff)',
  color: '#3730a3',
  border: '1px solid #c7d2fe',
  borderRadius: 8,
  padding: '6px 12px',
  fontSize: 12.5,
  fontWeight: 600,
  cursor: 'pointer',
  display: 'inline-flex',
  alignItems: 'center',
  gap: 5,
};

const tableStyle = {
  width: '100%',
  borderCollapse: 'collapse',
  fontSize: 13,
};

const th = {
  textAlign: 'right',
  padding: '8px 10px',
  background: 'var(--bg-surface-subtle, #f8fafc)',
  color: 'var(--text-secondary, #475569)',
  fontWeight: 700,
  borderBottom: '1px solid var(--border-color, #e2e8f0)',
  whiteSpace: 'nowrap',
};

const td = {
  padding: '8px 10px',
  borderBottom: '1px solid var(--border-color, #f1f5f9)',
  color: 'var(--text-body, #334155)',
  whiteSpace: 'nowrap',
};

export function ManagerTeamView() {
  const [team, setTeam] = useState([]);
  const [myCode, setMyCode] = useState('');
  const [contract, setContract] = useState({ required_level: null, accepted: true });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');
  const [infoAgent, setInfoAgent] = useState(null); // نماینده‌ای که مودال اطلاعات کاملش باز است

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [res, contractRes] = await Promise.all([
        api('/affiliate/manager/team'),
        api('/contract/required').catch(() => ({ required_level: null, accepted: true })),
      ]);
      setTeam(Array.isArray(res?.team) ? res.team : []);
      setMyCode(res?.my_code || '');
      setContract({
        required_level: contractRes?.required_level || null,
        accepted: contractRes?.accepted !== false,
      });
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

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const customerInviteLink = myCode ? `${origin}/?ref=${encodeURIComponent(myCode)}` : '';
  const agentInviteLink = myCode && typeof window !== 'undefined'
    ? `${origin}/dashboard?tab=affiliate&smc=${encodeURIComponent(myCode)}`
    : '';
  const needsContract = contract.required_level === 'manager' && contract.accepted === false;

  return (
    <div dir="rtl" style={{ maxWidth: 1080, margin: '0 auto' }}>
      {needsContract && (
        <ContractGateModal
          level="manager"
          onAccepted={() => {
            setContract((c) => ({ ...c, accepted: true }));
            load();
          }}
        />
      )}

      <div style={{ marginBottom: 14 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 6 }}>
          <Crown size={24} color="#b45309" />
          <h2 style={{ margin: 0, fontSize: 19, color: 'var(--text-main, #0f172a)' }}>پنل مدیر فروش</h2>
        </div>
        <p style={{ margin: 0, fontSize: 13.5, color: 'var(--text-secondary, #64748b)', lineHeight: 1.9 }}>
          مدیریت نمایندگان تیم، کد معرف یکپارچه و قرارداد مدیریت فروش (سطح ۲)
        </p>
      </div>

      <div style={{ ...card, marginBottom: 16, borderColor: '#c7d2fe' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontWeight: 700, color: 'var(--text-main, #1e293b)' }}>
            <ShieldCheck size={18} color={contract.accepted ? '#166534' : '#b45309'} />
            <span>
              {contract.required_level === 'manager'
                ? (contract.accepted ? 'قرارداد مدیریت فروش (سطح ۲) پذیرفته شده است' : 'پذیرش قرارداد مدیریت فروش (سطح ۲)')
                : 'وضعیت قرارداد مدیریت فروش'}
            </span>
          </div>
          <button type="button" style={btnGhost} onClick={load}>
            <RefreshCw size={14} /> بروزرسانی
          </button>
        </div>
        {contract.required_level === 'manager' && contract.accepted && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12.5, color: '#166534' }}>
            <CheckCircle2 size={15} /> دسترسی کامل پنل مدیر فروش فعال است.
          </div>
        )}
        {needsContract && (
          <div style={{ fontSize: 12.5, color: '#92400e' }}>
            برای ادامه کار، متن قرارداد مدیریت فروش را مطالعه و تایید کنید.
          </div>
        )}
      </div>

      {myCode ? (
        <div style={{ ...card, marginBottom: 16, borderColor: '#c7d2fe' }}>
          <div style={{ fontSize: 14, fontWeight: 700, color: '#3730a3', marginBottom: 6 }}>کد معرف یکپارچه مدیر فروش</div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <code dir="ltr" style={{ fontSize: 16, fontWeight: 800, color: '#312e81', background: 'var(--bg-surface, #fff)', border: '1px solid #c7d2fe', borderRadius: 8, padding: '4px 10px' }}>{myCode}</code>
            <button type="button" style={btnGhost} onClick={() => copyText(myCode, 'code')}>
              <Copy size={14} />{copied === 'code' ? 'کپی شد!' : 'کپی کد'}
            </button>
            <button type="button" style={btnGhost} onClick={() => copyText(customerInviteLink, 'customer')}>
              <Link2 size={14} />{copied === 'customer' ? 'کپی شد!' : 'کپی لینک دعوت مشتری'}
            </button>
            <button type="button" style={btnGhost} onClick={() => copyText(agentInviteLink, 'agent')}>
              <Link2 size={14} />{copied === 'agent' ? 'کپی شد!' : 'کپی لینک دعوت نماینده'}
            </button>
          </div>
          <div style={{ fontSize: 12.5, color: 'var(--text-body, #475569)', marginTop: 10, lineHeight: 1.9 }}>
            این کد برای دو نقش یکسان است:
            <br />• کاربر عادی که با این کد ثبت‌نام یا درخواست دهد، <b>مشتری مستقیم</b> شما می‌شود و پورسانت فروش مستقیم به کیف پول شما ثبت می‌شود.
            <br />• نماینده‌ای که این کد را در فرم درخواست نمایندگی وارد کند، پس از تایید <b>عضو تیم</b> شما می‌شود؛ فروش او پورسانت مستقیم برای نماینده و پورسانت تیمی برای شما ایجاد می‌کند.
          </div>
        </div>
      ) : null}

      <div style={card}>
        <div style={{ fontSize: 13.5, color: 'var(--text-secondary, #475569)', lineHeight: 1.9, marginBottom: 10 }}>
          نمایندگان زیرمجموعه شما و عملکرد فروش هر کدام.
        </div>

        {loading ? (
          <p style={{ margin: 0, fontSize: 13.5, color: '#64748b' }}>در حال دریافت…</p>
        ) : error ? (
          <p style={{ margin: 0, fontSize: 13.5, color: '#991b1b' }}>{error}</p>
        ) : team.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13.5, color: '#64748b' }}>هنوز نماینده‌ای زیرمجموعه شما نیست.</p>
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
