import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Copy, Crown, Info, Link2, RefreshCw, ShieldCheck, Users } from 'lucide-react';
import { api } from '../../services/api';
import { AgentFullInfoModal } from './AgentFullInfoModal';
import { ContractGateModal } from './ContractGateModal';
import './ManagerTeamView.css';

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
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
    <div className="manager-panel" dir="rtl">
      {needsContract && (
        <ContractGateModal
          level="manager"
          onAccepted={() => {
            setContract((c) => ({ ...c, accepted: true }));
            load();
          }}
        />
      )}

      <div className="manager-panel__heading">
        <div>
          <h2><Crown size={24} color="#b45309" /> پنل مدیر فروش</h2>
          <p>مدیریت نمایندگان تیم، کد معرف یکپارچه و قرارداد مدیریت فروش (سطح ۲)</p>
        </div>
        <button type="button" className="manager-panel__btn" onClick={load}>
          <RefreshCw size={14} /> بروزرسانی
        </button>
      </div>

      <div className="manager-panel__grid manager-panel__grid--wide">
        <section className="manager-panel__card">
          <div className="manager-panel__card-head">
            <ShieldCheck size={18} color={contract.accepted ? '#166534' : '#b45309'} />
            <h3>
              {contract.required_level === 'manager'
                ? (contract.accepted ? 'قرارداد مدیریت فروش (سطح ۲) پذیرفته شده است' : 'پذیرش قرارداد مدیریت فروش (سطح ۲)')
                : 'وضعیت قرارداد مدیریت فروش'}
            </h3>
          </div>
          {contract.required_level === 'manager' && contract.accepted && (
            <div className="manager-panel__note manager-panel__note--success">
              <CheckCircle2 size={15} /> دسترسی کامل پنل مدیر فروش فعال است.
            </div>
          )}
          {needsContract && (
            <div className="manager-panel__note manager-panel__note--warn">
              برای ادامه کار، متن قرارداد مدیریت فروش را مطالعه و تایید کنید.
            </div>
          )}
        </section>

        {myCode ? (
          <section className="manager-panel__card">
            <div className="manager-panel__card-head">
              <Link2 size={18} color="#3730a3" />
              <h3>کد معرف یکپارچه مدیر فروش</h3>
            </div>
            <div className="manager-panel__code-row">
              <code dir="ltr">{myCode}</code>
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
            <div className="manager-panel__hint">
              این کد برای دو نقش یکسان است:
              <br />• کاربر عادی که با این کد ثبت‌نام یا درخواست دهد، <b>مشتری مستقیم</b> شما می‌شود و پورسانت فروش مستقیم به کیف پول شما ثبت می‌شود.
              <br />• نماینده‌ای که این کد را در فرم درخواست نمایندگی وارد کند، پس از تایید <b>عضو تیم</b> شما می‌شود؛ فروش او پورسانت مستقیم برای نماینده و پورسانت تیمی برای شما ایجاد می‌کند.
            </div>
          </section>
        ) : null}
      </div>

      <section className="manager-panel__card manager-panel__team">
        <div className="manager-panel__card-head">
          <Users size={18} color="#0284c7" />
          <h3>نمایندگان زیرمجموعه</h3>
          <span className="manager-panel__count">تعداد زیرمجموعه: {faNum(team.length)}</span>
        </div>
        <p className="manager-panel__hint">نمایندگان زیرمجموعه شما و عملکرد فروش هر کدام.</p>

        {loading ? (
          <p className="manager-panel__state">در حال دریافت…</p>
        ) : error ? (
          <p className="manager-panel__state manager-panel__state--error">{error}</p>
        ) : team.length === 0 ? (
          <div className="manager-panel__empty">
            <Users size={34} color="#cbd5e1" />
            <p>هنوز نماینده‌ای زیرمجموعه شما نیست.</p>
          </div>
        ) : (
          <div className="manager-panel__table-wrap">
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
                        <Info size={14} />
                        اطلاعات کامل
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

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
