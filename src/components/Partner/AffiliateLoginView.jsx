import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Eye, EyeOff, Lock, Smartphone, AlertCircle, CheckCircle2, Loader2, ArrowLeft, Headphones } from 'lucide-react';
import { api } from '../../services/api';
import { saveAuthState } from '../../services/authStorage';

const DEST = '/panel/affiliate';

export function AffiliateLoginView() {
  const navigate = useNavigate();

  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const toEnDigits = (s) =>
    String(s || '')
      .replace(/[۰-۹]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1728))
      .replace(/[٠-٩]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 1584));

  const normalizeMobile = (m) => {
    const digits = toEnDigits(m).replace(/\D/g, '');
    if (digits.startsWith('0098')) return '0' + digits.slice(4);
    if (digits.startsWith('98') && digits.length === 12) return '0' + digits.slice(2);
    if (digits.startsWith('9') && digits.length === 10) return '0' + digits;
    return digits;
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    const phone = normalizeMobile(mobile);
    if (!/^09\d{9}$/.test(phone)) {
      setError('شماره موبایل معتبر نیست. نمونه: ۰۹۱۲۳۴۵۶۷۸۹');
      return;
    }
    if (!password || password.length < 6) {
      setError('رمز عبور باید حداقل ۶ کاراکتر باشد.');
      return;
    }

    setLoading(true);
    try {
      const res = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ phone, password }),
      });

      if (res && res.token && res.user) {
        saveAuthState(res.token, res.user);
        setSuccess('ورود موفق. در حال انتقال به پنل نمایندگی…');
        setTimeout(() => navigate(DEST, { replace: true }), 600);
      } else {
        setError('پاسخ سرور نامعتبر بود. لطفاً دوباره تلاش کنید.');
      }
    } catch (err) {
      setError(err?.message || 'خطا در ورود. لطفاً دوباره تلاش کنید.');
    } finally {
      setLoading(false);
    }
  };

  const inputStyle = {
    width: '100%',
    padding: '14px 44px 14px 16px',
    fontSize: '15px',
    fontFamily: 'Vazirmatn, system-ui, sans-serif',
    border: '1.5px solid #e2e8f0',
    borderRadius: '10px',
    background: '#ffffff',
    color: '#0f172a',
    direction: 'ltr',
    textAlign: 'left',
    boxSizing: 'border-box',
    outline: 'none',
  };

  const labelStyle = {
    display: 'block',
    fontSize: '13px',
    fontWeight: 600,
    color: '#334155',
    marginBottom: '7px',
    direction: 'rtl',
  };

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'linear-gradient(135deg, #f8fafc 0%, #eef2ff 55%, #f0fdf4 100%)',
        padding: '32px 16px',
        fontFamily: 'Vazirmatn, system-ui, sans-serif',
      }}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: '18px',
          padding: '36px 32px',
          boxShadow: '0 20px 45px rgba(15,23,42,0.08), 0 6px 14px rgba(15,23,42,0.04)',
          border: '1px solid #f1f5f9',
          maxWidth: '430px',
          width: '100%',
          boxSizing: 'border-box',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '28px' }}>
          <div
            style={{
              width: '62px',
              height: '62px',
              borderRadius: '16px',
              background: 'linear-gradient(135deg, #0870d1 0%, #10b981 100%)',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: '14px',
              boxShadow: '0 8px 20px rgba(8,112,209,0.25)',
            }}
          >
            <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
              <path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z" />
            </svg>
          </div>
          <h1 style={{ fontSize: '22px', fontWeight: 800, color: '#0f172a', margin: '0 0 6px' }}>
            پنل همکاری و نمایندگی
          </h1>
          <p style={{ fontSize: '14px', color: '#64748b', margin: 0, lineHeight: 1.7 }}>
            کارویتا — سامانه مدیریت یکپارچه کسب‌وکار
          </p>
        </div>

        {error && (
          <div
            style={{
              background: '#fef2f2',
              border: '1px solid #fecaca',
              color: '#b91c1c',
              padding: '12px 14px',
              borderRadius: '10px',
              marginBottom: '18px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '9px',
              fontSize: '13px',
              lineHeight: 1.7,
            }}
          >
            <AlertCircle size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{error}</span>
          </div>
        )}
        {success && (
          <div
            style={{
              background: '#f0fdf4',
              border: '1px solid #bbf7d0',
              color: '#166534',
              padding: '12px 14px',
              borderRadius: '10px',
              marginBottom: '18px',
              display: 'flex',
              alignItems: 'flex-start',
              gap: '9px',
              fontSize: '13px',
              lineHeight: 1.7,
            }}
          >
            <CheckCircle2 size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>{success}</span>
          </div>
        )}

        <form onSubmit={handleLogin} style={{ display: 'flex', flexDirection: 'column', gap: '17px' }}>
          <div>
            <label htmlFor="aff-mobile" style={labelStyle}>
              شماره موبایل <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <Smartphone
                size={18}
                style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
              />
              <input
                id="aff-mobile"
                type="tel"
                value={mobile}
                onChange={(e) => setMobile(e.target.value)}
                placeholder="09123456789"
                style={inputStyle}
                autoComplete="tel"
                dir="ltr"
                maxLength={13}
                disabled={loading}
              />
            </div>
          </div>

          <div>
            <label htmlFor="aff-pass" style={labelStyle}>
              رمز عبور <span style={{ color: '#ef4444' }}>*</span>
            </label>
            <div style={{ position: 'relative' }}>
              <Lock
                size={18}
                style={{ position: 'absolute', right: '14px', top: '50%', transform: 'translateY(-50%)', color: '#94a3b8' }}
              />
              <input
                id="aff-pass"
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                style={{ ...inputStyle, paddingLeft: '46px' }}
                autoComplete="current-password"
                dir="ltr"
                disabled={loading}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                aria-label={showPassword ? 'مخفی کردن رمز' : 'نمایش رمز'}
                style={{
                  position: 'absolute',
                  left: '10px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  background: 'none',
                  border: 'none',
                  padding: '5px',
                  cursor: 'pointer',
                  color: '#64748b',
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            style={{
              width: '100%',
              padding: '14px 24px',
              fontSize: '15px',
              fontWeight: 700,
              fontFamily: 'inherit',
              color: '#ffffff',
              background: loading
                ? 'linear-gradient(135deg, #94a3b8 0%, #64748b 100%)'
                : 'linear-gradient(135deg, #0870d1 0%, #10b981 100%)',
              border: 'none',
              borderRadius: '10px',
              cursor: loading ? 'not-allowed' : 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '9px',
              boxShadow: loading ? 'none' : '0 4px 14px rgba(8,112,209,0.32)',
            }}
          >
            {loading ? (
              <>
                <Loader2 size={18} style={{ animation: 'affspin 0.8s linear infinite' }} />
                <span>در حال ورود…</span>
              </>
            ) : (
              <span>ورود به پنل</span>
            )}
          </button>
        </form>

        <div
          style={{
            marginTop: '20px',
            padding: '13px 15px',
            background: '#f8fafc',
            border: '1px solid #e2e8f0',
            borderRadius: '10px',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '9px',
            fontSize: '12.5px',
            color: '#475569',
            lineHeight: 1.8,
          }}
        >
          <Headphones size={16} style={{ flexShrink: 0, marginTop: '2px', color: '#0870d1' }} />
          <span>
            رمز عبور خود را فراموش کرده‌اید؟ برای بازیابی، با پشتیبانی کارویتا تماس بگیرید.
          </span>
        </div>

        <div style={{ marginTop: '22px', paddingTop: '18px', borderTop: '1px solid #f1f5f9', textAlign: 'center' }}>
          <p style={{ fontSize: '13px', color: '#64748b', margin: '0 0 10px' }}>
            نماینده کارویتا نیستید؟
          </p>
          <button
            type="button"
            onClick={() => navigate('/dashboard', { replace: true })}
            style={{
              padding: '11px 22px',
              fontSize: '13.5px',
              fontWeight: 700,
              fontFamily: 'inherit',
              color: '#0870d1',
              background: '#eff6ff',
              border: '1px solid #bfdbfe',
              borderRadius: '10px',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '7px',
            }}
          >
            <ArrowLeft size={16} />
            <span>ورود به داشبورد اصلی کارویتا</span>
          </button>
        </div>

        <p style={{ marginTop: '22px', marginBottom: 0, textAlign: 'center', fontSize: '11.5px', color: '#94a3b8' }}>
          کارویتا — نبض کسب‌وکار هوشمند
        </p>
      </div>

      <style>{`@keyframes affspin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </div>
  );
}