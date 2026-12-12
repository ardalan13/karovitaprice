import React from 'react';
import { FlaskConical, ShieldAlert } from 'lucide-react';
import { api } from '../../services/api';

/**
 * وضعیت درگاه پرداخت برای کاربر جاری:
 * sandbox = سندباکس روشن است، allowed = این شماره مجاز به خرید تستی است.
 */
export function useSandboxGateway() {
  const [state, setState] = React.useState({ loaded: false, sandbox: false, allowed: false });

  React.useEffect(() => {
    let cancelled = false;
    api('/payments/gateway-info')
      .then(res => {
        if (cancelled) return;
        const d = res?.data || {};
        setState({ loaded: true, sandbox: Boolean(d.sandbox), allowed: Boolean(d.sandbox_allowed) });
      })
      .catch(() => {
        if (!cancelled) setState({ loaded: true, sandbox: false, allowed: false });
      });
    return () => { cancelled = true; };
  }, []);

  return state;
}

/**
 * بنر هشدار «حالت سندباکس فعال» — فقط برای شماره‌های مجاز نمایش داده می‌شود.
 */
export function SandboxNotice({ style = {} }) {
  const { allowed } = useSandboxGateway();
  if (!allowed) return null;

  return (
    <div
      dir="rtl"
      style={{
        background: '#fffbeb',
        border: '1.5px solid #fcd34d',
        borderRadius: '10px',
        padding: '12px 14px',
        marginBottom: '16px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '10px',
        ...style,
      }}
    >
      <FlaskConical size={18} color="#b45309" style={{ flexShrink: 0, marginTop: '2px' }} />
      <div>
        <strong style={{ display: 'block', fontSize: '13px', color: '#92400e', fontWeight: 800 }}>
          حالت سندباکس (تست) فعال است
        </strong>
        <small style={{ fontSize: '11.5px', color: '#a16207', lineHeight: 1.7 }}>
          پرداخت شما در محیط شبیه‌ساز انجام می‌شود و هیچ مبلغی از کارت بانکی کسر نخواهد شد. این گزینه فقط برای شماره‌های مجاز نمایش داده می‌شود.
        </small>
      </div>
    </div>
  );
}

/**
 * پیام خطای دسترسی به سندباکس برای کاربران غیرمجاز
 */
export function SandboxRestrictedMessage() {
  return (
    <div
      dir="rtl"
      style={{
        background: '#fef2f2',
        border: '1px solid #fecaca',
        borderRadius: '10px',
        padding: '12px 14px',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '10px',
      }}
    >
      <ShieldAlert size={18} color="#b91c1c" style={{ flexShrink: 0, marginTop: '2px' }} />
      <small style={{ fontSize: '12px', color: '#991b1b', lineHeight: 1.7 }}>
        در حال حاضر محیط پرداخت در حالت سندباکس (تست) است و خرید فقط برای شماره‌های مجاز فعال است.
      </small>
    </div>
  );
}