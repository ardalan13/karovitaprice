import React, { useState, useEffect } from 'react';
import { Lock, Mail, X, Loader2 } from 'lucide-react';
import { api } from '../../services/api';
import { FieldLabel } from '../Common/FieldTip';

export function ErpCredentialsModal({ open, initialEmail = '', onClose, onSaved }) {
  const [email, setEmail] = useState(initialEmail || '');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open) {
      setEmail(initialEmail || '');
      setPassword('');
      setConfirmPassword('');
      setError('');
    }
  }, [open, initialEmail]);

  if (!open) return null;

  async function handleSubmit(e) {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return setError('وارد کردن ایمیل معتبر الزامی است.');
    }
    if (password.length < 8) {
      return setError('رمز عبور پنل ERP باید حداقل ۸ کاراکتر باشد.');
    }
    if (password !== confirmPassword) {
      return setError('تکرار رمز عبور مطابقت ندارد.');
    }

    try {
      setSaving(true);
      setError('');
      await api('/erp/credentials', {
        method: 'POST',
        body: {
          email: cleanEmail,
          password,
          confirm_password: confirmPassword,
        },
      });
      if (typeof onSaved === 'function') {
        onSaved({ email: cleanEmail });
      }
    } catch (err) {
      setError(err?.message || 'ثبت اطلاعات ورود ناموفق بود.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      dir="rtl"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.55)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 440,
          background: '#ffffff',
          borderRadius: 16,
          padding: 24,
          boxShadow: '0 20px 50px rgba(15, 23, 42, 0.25)',
        }}
        onClick={e => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 17, fontWeight: 800, color: '#0f172a' }}>
            تکمیل ایمیل و رمز ورود پنل ERP
          </h3>
          <button
            type="button"
            onClick={onClose}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: 4 }}
            aria-label="بستن"
          >
            <X size={20} />
          </button>
        </div>

        <p style={{ margin: '0 0 16px', fontSize: 13.5, color: '#475569', lineHeight: 1.7 }}>
          برای ورود مستقیم و همچنین امکان ورود با پسورد به دامنه اختصاصی ERP خود، ایمیل و رمز عبور پنل را ثبت کنید.
        </p>

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Mail size={15} /> <FieldLabel tip="آدرسی که برای ورود با رمز عبور به پنل ERP استفاده می‌شود؛ باید در دسترس شما باشد.">ایمیل (الزامی)</FieldLabel>
            </span>
            <input
              type="email"
              dir="ltr"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="name@company.com"
              required
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 14,
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Lock size={15} /> <FieldLabel tip="با این رمز مستقیم وارد پنل ERP اختصاصی خود می‌شوید.">رمز عبور پنل ERP (حداقل ۸ کاراکتر)</FieldLabel>
            </span>
            <input
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={password}
              onChange={e => setPassword(e.target.value)}
              placeholder="حداقل ۸ کاراکتر"
              required
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 14,
              }}
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 13, fontWeight: 700, color: '#1e293b' }}>
            <span><FieldLabel tip="دقیقاً همان رمز بالا را دوباره وارد کنید.">تکرار رمز عبور</FieldLabel></span>
            <input
              type="password"
              dir="ltr"
              autoComplete="new-password"
              value={confirmPassword}
              onChange={e => setConfirmPassword(e.target.value)}
              placeholder="تکرار رمز عبور"
              required
              style={{
                padding: '10px 12px',
                borderRadius: 10,
                border: '1px solid #cbd5e1',
                fontSize: 14,
              }}
            />
          </label>

          {error && <div className="alert error" style={{ marginTop: 4 }}>{error}</div>}

          <div style={{ display: 'flex', gap: 10, marginTop: 8 }}>
            <button
              type="button"
              className="btn-secondary"
              onClick={onClose}
              disabled={saving}
              style={{ flex: 1 }}
            >
              انصراف
            </button>
            <button
              type="submit"
              className="btn-primary"
              disabled={saving}
              style={{ flex: 2, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}
            >
              {saving ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>در حال ثبت و ورود…</span>
                </>
              ) : (
                <span>ثبت و ورود به پنل ERP</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
