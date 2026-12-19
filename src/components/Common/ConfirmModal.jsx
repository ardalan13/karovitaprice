import React, { useEffect, useRef } from 'react';
import { AlertTriangle, HelpCircle, X } from 'lucide-react';

/**
 * مودال تأیید سفارشی (جایگزین window.confirm مرورگر).
 *
 * Usage:
 *   <ConfirmModal
 *     open={!!pendingAction}
 *     danger
 *     title="حذف کامل کاربر"
 *     message={"خط اول\n\nخط دوم"}
 *     confirmLabel="بله، حذف کن"
 *     busy={deleting}
 *     onConfirm={...}
 *     onCancel={...}
 *   />
 */
export default function ConfirmModal({
  open,
  title = 'تأیید عملیات',
  message = '',
  confirmLabel = 'تأیید',
  cancelLabel = 'انصراف',
  danger = false,
  busy = false,
  onConfirm,
  onCancel,
}) {
  const cancelRef = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape' && !busy) onCancel?.();
    };
    document.addEventListener('keydown', onKey);
    // فوکوس پیش‌فرض روی «انصراف» است تا Enter ناخواسته عملیات مخرب را اجرا نکند
    cancelRef.current?.focus();
    return () => document.removeEventListener('keydown', onKey);
  }, [open, busy, onCancel, onConfirm]);

  if (!open) return null;

  const paragraphs = String(message).split('\n').filter((p) => p.trim() !== '');

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(5px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1200,
        padding: '16px',
        direction: 'rtl',
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !busy) onCancel?.();
      }}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: '20px',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.35)',
          width: '100%',
          maxWidth: '480px',
          border: '1px solid #e2e8f0',
          overflow: 'hidden',
          fontFamily: 'inherit',
          animation: 'confirmModalIn 0.15s ease-out',
        }}
      >
        <div style={{ padding: '22px 24px 8px', display: 'flex', alignItems: 'flex-start', gap: '14px' }}>
          <div
            style={{
              flexShrink: 0,
              width: '46px',
              height: '46px',
              borderRadius: '14px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: danger ? '#fee2e2' : '#eff6ff',
              color: danger ? '#dc2626' : '#2563eb',
            }}
          >
            {danger ? <AlertTriangle size={24} /> : <HelpCircle size={24} />}
          </div>
          <div style={{ flex: 1, minWidth: 0 }}>
            <h3 style={{ margin: '4px 0 0', fontSize: '16px', fontWeight: 800, color: '#0f172a' }}>{title}</h3>
          </div>
          <button
            type="button"
            aria-label="بستن"
            disabled={busy}
            onClick={onCancel}
            style={{
              border: 'none',
              background: 'transparent',
              color: '#94a3b8',
              cursor: busy ? 'not-allowed' : 'pointer',
              padding: '4px',
              borderRadius: '8px',
              display: 'inline-flex',
            }}
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ padding: '4px 24px 20px', fontSize: '13px', lineHeight: 1.9, color: '#475569' }}>
          {paragraphs.map((p, i) => (
            <p key={i} style={{ margin: i === 0 ? 0 : '10px 0 0' }}>
              {p}
            </p>
          ))}
        </div>

        <div
          style={{
            padding: '14px 24px',
            background: '#f8fafc',
            borderTop: '1px solid #e2e8f0',
            display: 'flex',
            gap: '10px',
            justifyContent: 'flex-start',
          }}
        >
          <button
            type="button"
            ref={cancelRef}
            disabled={busy}
            onClick={onCancel}
            style={{
              padding: '9px 18px',
              borderRadius: '10px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#334155',
              fontSize: '13px',
              fontWeight: 700,
              cursor: busy ? 'not-allowed' : 'pointer',
            }}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onConfirm}
            style={{
              padding: '9px 18px',
              borderRadius: '10px',
              border: 'none',
              background: danger ? '#dc2626' : '#2563eb',
              color: '#ffffff',
              fontSize: '13px',
              fontWeight: 700,
              cursor: busy ? 'wait' : 'pointer',
              opacity: busy ? 0.7 : 1,
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
            }}
          >
            {busy && (
              <span
                style={{
                  width: '12px',
                  height: '12px',
                  borderRadius: '50%',
                  border: '2px solid rgba(255,255,255,0.4)',
                  borderTopColor: '#fff',
                  animation: 'confirmSpin 0.7s linear infinite',
                  display: 'inline-block',
                }}
              />
            )}
            {busy ? 'در حال انجام...' : confirmLabel}
          </button>
        </div>
      </div>

      <style>{`
        @keyframes confirmModalIn { from { opacity: 0; transform: scale(0.96); } to { opacity: 1; transform: scale(1); } }
        @keyframes confirmSpin { to { transform: rotate(360deg); } }
      `}</style>
    </div>
  );
}
