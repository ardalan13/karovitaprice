import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FileText, RefreshCw, ShieldCheck } from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

// شناسه‌های عددی (شناسه ملی، کد ملی، شماره ثبت، موبایل) بدون جداکننده و با حفظ صفر ابتدایی
const rawId = (v) => (v === null || v === undefined ? '' : String(v));

const LEVEL_LABEL = {
  agent: 'قرارداد نمایندگی فروش (سطح ۱)',
  manager: 'قرارداد مدیریت فروش (سطح ۲)',
};

/**
 * پاپ‌آپ پذیرش قرارداد نمایندگی/مدیریت فروش
 * متن قرارداد از سرور خوانده می‌شود؛ پذیرش فقط پس از تیک «متن را خواندم».
 */
export function ContractGateModal({ level = 'agent', onAccepted }) {
  const [contract, setContract] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [checked, setChecked] = useState(false);
  const [accepting, setAccepting] = useState(false);
  const [accepted, setAccepted] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api(`/contract/${level}`);
      setContract(res.contract || null);
    } catch (err) {
      setError(err?.message || 'دریافت متن قرارداد انجام نشد.');
    } finally {
      setLoading(false);
    }
  }, [level]);

  useEffect(() => {
    load();
  }, [load]);

  const partyTwo = contract?.party_two || {};
  const partyOne = contract?.party_one || {};
  const clauses = useMemo(() => contract?.clauses || [], [contract]);

  const accept = async () => {
    if (!checked || accepting) return;
    setAccepting(true);
    setError('');
    try {
      await api(`/contract/${level}/accept`, { method: 'POST' });
      setAccepted(true);
      if (onAccepted) onAccepted();
    } catch (err) {
      setError(err?.message || 'ثبت پذیرش قرارداد انجام نشد.');
    } finally {
      setAccepting(false);
    }
  };

  return (
    <div style={overlay}>
      <div style={shell}>
        <div style={header}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <ShieldCheck size={24} color="#166534" />
            <div>
              <div style={{ fontSize: 17, fontWeight: 700, color: '#1e293b' }}>
                {accepted ? 'قرارداد پذیرفته شد' : LEVEL_LABEL[level]}
              </div>
              <div style={{ fontSize: 12.5, color: '#64748b', marginTop: 2 }}>
                {level === 'manager'
                  ? 'برای ادامه کار در پنل مدیر فروش، ابتدا این قرارداد را بپذیرید.'
                  : 'برای ادامه کار در پنل نمایندگی، ابتدا این قرارداد را بپذیرید.'}
              </div>
            </div>
          </div>
        </div>

        {loading && (
          <div style={{ padding: 30, textAlign: 'center', color: '#64748b' }}>
            <RefreshCw size={20} className="spin-animate" style={{ animation: 'spin 1s linear infinite' }} />
            <div style={{ marginTop: 8 }}>در حال دریافت متن قرارداد…</div>
          </div>
        )}

        {!loading && error && !contract && (
          <div style={{ padding: 24, textAlign: 'center', color: '#991b1b' }}>
            <AlertCircle size={20} />
            <div style={{ marginTop: 8 }}>{error}</div>
            <button type="button" onClick={load} style={btnGhost}>
              تلاش مجدد
            </button>
          </div>
        )}

        {!loading && contract && (
          <>
            <div style={metaBox}>
              <div>
                <b>طرف اول:</b> {partyOne.company_name} — شناسه ملی <span dir="ltr">{rawId(partyOne.national_id)}</span> — شماره ثبت <span dir="ltr">{rawId(partyOne.registration_number)}</span>
              </div>
              <div style={{ marginTop: 4 }}>
                <b>طرف دوم:</b> {partyTwo.full_name || 'کاربر'}
                {partyTwo.national_code ? <> — کد ملی <span dir="ltr">{rawId(partyTwo.national_code)}</span></> : null}
                {partyTwo.mobile ? <> — موبایل <span dir="ltr">{rawId(partyTwo.mobile)}</span></> : null}
              </div>
              <div style={{ marginTop: 4 }}>
                <b>نسخه:</b> {contract.version}
                {contract.defaults ? ` | نرخ نماینده: ${faNum(contract.defaults.agent_commission_rate)}٪ | نرخ مدیر فروش: ${faNum(contract.defaults.manager_commission_rate)}٪` : ''}
              </div>
            </div>

            <div style={clausesBox}>
              {clauses.map((c) => (
                <div key={c.id} style={{ marginBottom: 12 }}>
                  <div style={{ fontWeight: 700, color: '#1e293b', marginBottom: 3 }}>
                    <FileText size={13} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                    بند {faNum(c.id)}: {c.title}
                  </div>
                  <div style={{ fontSize: 13, lineHeight: 1.9, color: '#334155', textAlign: 'justify' }}>{c.body}</div>
                </div>
              ))}
            </div>

            {accepted ? (
              <div style={{ ...alertBox, background: '#f0fdf4', color: '#166534', border: '1px solid #bbf7d0' }}>
                <CheckCircle2 size={16} style={{ verticalAlign: 'middle', marginLeft: 4 }} />
                قرارداد شما ثبت شد. در حال به‌روزرسانی پنل…
              </div>
            ) : (
              <>
                <label style={checkRow}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={(e) => setChecked(e.target.checked)}
                    style={{ width: 18, height: 18, accentColor: '#166534' }}
                  />
                  <span>
                    متن این قرارداد را کامل خواندم و تمام بندهای آن، از جمله پیوست نرخ پورسانت، رامی‌پذیرم. این پذیرش امضای الکترونیکی من است.
                  </span>
                </label>
                {error && <div style={{ ...alertBox, background: '#fef2f2', color: '#991b1b', border: '1px solid #fecaca' }}>{error}</div>}
                <button
                  type="button"
                  onClick={accept}
                  disabled={!checked || accepting}
                  style={{ ...btnPrimary, width: '100%', opacity: !checked || accepting ? 0.55 : 1, cursor: !checked || accepting ? 'not-allowed' : 'pointer' }}
                >
                  {accepting ? 'در حال ثبت…' : 'می‌پذیرم و امضا می‌کنم'}
                </button>
              </>
            )}
          </>
        )}
      </div>
    </div>
  );
}

const overlay = {
  position: 'fixed',
  inset: 0,
  background: 'rgba(15, 23, 42, 0.65)',
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  padding: 16,
  zIndex: 9999,
};
const shell = {
  background: '#fff',
  borderRadius: 14,
  width: '100%',
  maxWidth: 760,
  maxHeight: '92vh',
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden',
  padding: 18,
  gap: 10,
};
const header = { borderBottom: '1px solid #e2e8f0', paddingBottom: 10 };
const metaBox = {
  background: '#f8fafc',
  border: '1px solid #e2e8f0',
  borderRadius: 10,
  padding: 10,
  fontSize: 12.5,
  color: '#334155',
  lineHeight: 1.8,
};
const clausesBox = {
  overflowY: 'auto',
  flex: 1,
  minHeight: 160,
  maxHeight: '46vh',
  border: '1px solid #e2e8f0',
  borderRadius: 10,
  padding: 12,
  background: '#fff',
};
const checkRow = {
  display: 'flex',
  alignItems: 'flex-start',
  gap: 8,
  fontSize: 13,
  color: '#1e293b',
  background: '#fffbeb',
  border: '1px solid #fcd34d',
  borderRadius: 10,
  padding: 10,
  lineHeight: 1.8,
};
const alertBox = { borderRadius: 8, padding: '8px 10px', fontSize: 12.5, marginTop: 4 };
const btnPrimary = {
  marginTop: 4,
  background: '#166534',
  color: '#fff',
  border: 'none',
  borderRadius: 8,
  padding: '10px 14px',
  fontSize: 14,
  fontWeight: 700,
};
const btnGhost = {
  marginTop: 8,
  background: '#f1f5f9',
  color: '#334155',
  border: '1px solid #e2e8f0',
  borderRadius: 8,
  padding: '6px 12px',
  fontSize: 12.5,
  cursor: 'pointer',
};
