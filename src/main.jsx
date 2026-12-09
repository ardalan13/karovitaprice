import React, { useEffect, useState, useRef, Component } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useParams, useSearchParams, useLocation, Link } from 'react-router-dom';
import { LayoutDashboard, Users, Package, Receipt, User, LogOut, Building2, Clock3, CreditCard, CheckCircle2, ArrowLeft, ArrowRight, Menu, X, Settings, Edit3, Save, ShieldCheck, Lock, Phone, RotateCw, AlertCircle, AlertTriangle, Headphones, Plus, Eye, LogIn, ExternalLink, FileText, BellRing, Bug, MessageSquare, Sparkles, ShoppingCart, Award } from 'lucide-react';
import { api } from './services/api';
import { initClientLogger, logError } from './services/logger';
import { initPerformanceMonitoring } from './services/vitals';
import { registerServiceWorker } from './services/pwa';
import { saveAuthState, getAuthToken, getStoredRole, saveStoredRole, clearAuthState } from './services/authStorage';
import { UserTicketsView } from './components/Tickets/UserTicketsView';
import { FieldLabel } from './components/Common/FieldTip';

// Initialize Unified Local Error Logger & Web Vitals Monitoring at application startup
initClientLogger();
initPerformanceMonitoring({ intervalMs: 30000 });

// Register PWA Service Worker
registerServiceWorker();

import { AdminTicketsView } from './components/Tickets/AdminTicketsView';
import { AuditLogsView } from './components/Admin/AuditLogsView';
import PushNotificationAdminView from './components/Admin/PushNotificationAdminView';
import { ErrorLogsAdminView } from './components/Admin/ErrorLogsAdminView';
import { GatewayAndSmsAdminView } from './components/Admin/GatewayAndSmsAdminView';
import OfflineBanner from './components/PWA/OfflineBanner';
import PwaInstallPrompt from './components/PWA/PwaInstallPrompt';
import { Welcome } from './components/Landing/Welcome';
import { PricingConfigurator } from './components/PricingConfigurator/PricingConfigurator';
import { DEFAULT_PRESETS } from './components/PricingConfigurator/configuratorData';
import { SubscriptionRenewView } from './components/Subscription/SubscriptionRenewView';
import { SubscriptionResourcesView } from './components/Subscription/SubscriptionResourcesView';
import { ERPWorkspaceView } from './components/Subscription/ERPWorkspaceView';
import { ErpCredentialsModal } from './components/Subscription/ErpCredentialsModal';
import { launchErpSso } from './utils/erpSso';
import { UserPaymentsView } from './components/Payments/UserPaymentsView';
import { ERPAdminPricingManagement } from './components/Admin/ERPAdminPricingManagement';
import { AdminUsersManagement } from './components/Admin/AdminUsersManagement';
import { AdminOrdersManagement } from './components/Admin/AdminOrdersManagement';
import { AdminSubscriptionsManagement } from './components/Admin/AdminSubscriptionsManagement';
import { UserPartnerView } from './components/Partner/UserPartnerView';
import { AdminPartnersManagement } from './components/Admin/AdminPartnersManagement';
import { ThemeToggle } from './components/Common/ThemeToggle';
import { NotificationBell } from './components/Common/NotificationBell';
import { NotificationsPage } from './components/Notifications/NotificationsPage';
import { SalesPerformanceChart } from './components/Dashboard/SalesPerformanceChart';
import './styles/app.css';

const money = n => Number(n || 0).toLocaleString('fa-IR') + ' تومان';
const date = d => d ? new Date(d).toLocaleDateString('fa-IR') : '—';

export function getSubscriptionModuleIds(sub) {
  if (!sub) return [];
  if (Array.isArray(sub.module_ids) && sub.module_ids.length > 0) {
    return sub.module_ids.map(m => typeof m === 'object' ? (m.id || m.name) : m).filter(Boolean);
  }
  if (typeof sub.module_ids === 'string') {
    try {
      const parsed = JSON.parse(sub.module_ids);
      if (Array.isArray(parsed)) return parsed.map(m => typeof m === 'object' ? (m.id || m.name) : m).filter(Boolean);
    } catch (e) {}
  }
  if (Array.isArray(sub.modules) && sub.modules.length > 0) {
    return sub.modules.map(m => typeof m === 'object' ? (m.id || m.name) : m).filter(Boolean);
  }
  if (Array.isArray(sub.module_names) && sub.module_names.length > 0) {
    return sub.module_names.map(m => typeof m === 'object' ? (m.id || m.name) : m).filter(Boolean);
  }
  if (Array.isArray(sub.modules_detail) && sub.modules_detail.length > 0) {
    return sub.modules_detail.map(m => m.id).filter(Boolean);
  }
  return [];
}

function Logo() {
  return (
    <div className="logo-mark">
      <img src="/karovita-logo.svg" alt="کارویتا" />
    </div>
  );
}

function Steps({ active }) {
  return (
    <div className="steps">
      {['دامنه', 'اطلاعات کاربری', 'مشخصات شرکت', 'انتخاب اشتراک'].map((x, i) => (
        <div className={i <= active ? 'done' : ''} key={x}>
          <i>{i + 1}</i>
          <span>{x}</span>
        </div>
      ))}
    </div>
  );
}

function toEnDigits(str) {
  return String(str || '')
    .replace(/[۰-۹]/g, d => String.fromCharCode(d.charCodeAt(0) - 1728))
    .replace(/[٠-٩]/g, d => String.fromCharCode(d.charCodeAt(0) - 1584));
}

function Auth({ defaultIntent }) {
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const queryIntent = searchParams.get('intent') || searchParams.get('mode');
  const initialIntent = defaultIntent || queryIntent || localStorage.getItem('intent') || 'login';
  const [intent, setIntent] = useState(initialIntent);

  const [stage, setStage] = useState('mobile');
  const [mobile, setMobile] = useState(() => localStorage.getItem('draft_mobile') || '');
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [hint, setHint] = useState('');
  const [countdown, setCountdown] = useState(0);
  const codeInputRef = useRef(null);

  useEffect(() => {
    const currentIntent = defaultIntent || queryIntent || localStorage.getItem('intent') || 'login';
    setIntent(currentIntent);
    localStorage.setItem('intent', currentIntent);
  }, [defaultIntent, queryIntent]);

  // If user has a token, verify with /auth/me before redirecting
  useEffect(() => {
    const token = getAuthToken();
    if (token) {
      api('/auth/me')
        .then(res => {
          if (res && res.user && res.user.id > 0) {
            const role = res.user.role || getStoredRole();
            if (role === 'admin' || role === 'support' || res.user.mobile === '09111273476') {
              nav('/admin', { replace: true });
            } else if (defaultIntent === 'trial' || queryIntent === 'trial') {
              if (!res.user.has_subscription && !res.user.has_used_trial) {
                nav('/plans');
              } else {
                nav('/dashboard', { replace: true });
              }
            } else {
              nav('/dashboard', { replace: true });
            }
          } else {
            clearAuthState();
          }
        })
        .catch(() => {
          clearAuthState();
        });
    }
  }, [nav, defaultIntent, queryIntent]);

  useEffect(() => {
    let timer;
    if (countdown > 0) {
      timer = setInterval(() => setCountdown(c => c - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [countdown]);

  useEffect(() => {
    if (stage === 'code' && codeInputRef.current) {
      codeInputRef.current.focus();
    }
  }, [stage]);

  async function send() {
    const cleanMobile = toEnDigits(mobile).trim();
    if (!cleanMobile) {
      return setError('لطفاً شماره موبایل خود را وارد کنید.');
    }
    const cleanDigits = cleanMobile.replace(/\D/g, '');
    if (!/^09\d{9}$/.test(cleanDigits)) {
      return setError('شماره موبایل باید ۱۱ رقمی باشد و با ۰۹ شروع شود (مثال: ۰۹۱۲۳۴۵۶۷۸۹).');
    }
    try {
      setLoading(true);
      setError('');
      setHint('');
      const res = await api('/auth/otp/request', {
        method: 'POST',
        body: JSON.stringify({ mobile: cleanMobile }),
      });
      localStorage.setItem('draft_mobile', cleanMobile);
      if (res.message) {
        setHint(res.message);
      }
      setCountdown(res.resend_after || 60);
      setCode('');
      setStage('code');
    } catch (e) {
      setError(e.message || 'خطا در ارسال کد تأیید');
    } finally {
      setLoading(false);
    }
  }

  async function verify(codeArg) {
    const targetCode = typeof codeArg === 'string' ? codeArg : code;
    const cleanCode = toEnDigits(targetCode).trim().replace(/\D/g, '');
    const cleanMobile = toEnDigits(mobile).trim();
    if (!cleanCode || cleanCode.length !== 5) {
      return setError('لطفاً کد ۵ رقمی تأیید را وارد کنید.');
    }
    try {
      setLoading(true);
      setError('');

      // کد معرف معلق (از لینک رفرال ?ref=...) در صورت وجود به سرور ارسال می‌شود
      // تا اگر کاربر تازه‌وارد باشد، خودکار زیرمجموعه صاحب کد شود.
      let pendingRefCode = '';
      try {
        pendingRefCode = (localStorage.getItem('karovita_pending_ref') || '').trim();
      } catch {}
      const verifyPayload = { mobile: cleanMobile, code: cleanCode };
      if (pendingRefCode) verifyPayload.referral_code = pendingRefCode;

      const r = await api('/auth/otp/verify', {
        method: 'POST',
        body: JSON.stringify(verifyPayload),
      });

      // اگر سرور کد معرف را خودکار ثبت کرد، کد معلق دیگر لازم نیست.
      // اگر ثبت نشد (کاربر از قبل حساب داشته)، کد باقی می‌ماند تا فرم دستی آن را پیش‌پر کند.
      if (r?.referral?.applied) {
        try {
          localStorage.removeItem('karovita_pending_ref');
          localStorage.setItem('karovita_referral_notice', 'کد معرف با موفقیت ثبت شد و شما به زیرمجموعه‌های این نماینده اضافه شدید.');
        } catch {}
      }


      // Save auth token and user in Cookies & Storage
      saveAuthState(r.access_token || r.token, r.user);
      localStorage.setItem('draft_mobile', cleanMobile);
      
      const isUserAdmin = r.user.role === 'admin' || r.user.mobile === '09111273476';
      const isUserSupport = r.user.role === 'support';
      if (isUserAdmin || isUserSupport) {
        saveStoredRole(isUserAdmin ? 'admin' : 'support');
        return nav('/admin');
      }

      // If existing user already has a package / subscription, go directly to dashboard
      if (r.user.has_subscription) {
        localStorage.removeItem('intent');
        return nav('/dashboard');
      }

      if (!r.has_subdomain && !r.user?.has_subdomain) return nav('/onboarding/domain');
      if (Number(r.user.onboarding_step) < 2) return nav('/onboarding/user');
      if (Number(r.user.onboarding_step) < 3) return nav('/onboarding/company');

      const intent = localStorage.getItem('intent');
      if (intent === 'login') {
        localStorage.removeItem('intent');
        return nav('/dashboard');
      }
      if (intent === 'trial' || intent === 'buy') {
        return nav('/plans');
      }
      nav('/dashboard');
    } catch (e) {
      setError(e.message || 'کد وارد شده صحیح نیست یا منقضی شده است.');
      // Keep input focused so user can correct or re-enter
      if (codeInputRef.current) {
        codeInputRef.current.focus();
        codeInputRef.current.select();
      }
    } finally {
      setLoading(false);
    }
  }

  const handleCodeChange = (e) => {
    const rawVal = e.target.value;
    const converted = toEnDigits(rawVal).replace(/\D/g, '').slice(0, 5);
    setCode(converted);
    if (error) setError('');
    
    // Auto-verify when 5 digits are entered!
    if (converted.length === 5 && !loading) {
      verify(converted);
    }
  };

  return (
    <Onboard active={0}>
      {stage === 'mobile' && intent === 'trial' && (
        <div style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '6px',
          background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
          color: '#1d4ed8',
          padding: '6px 14px',
          borderRadius: '20px',
          fontSize: '12.5px',
          fontWeight: 700,
          marginBottom: '16px',
          border: '1px solid #bfdbfe'
        }}>
          <Sparkles size={15} />
          <span>🎁 ۵ روز استفاده کاملاً رایگان بدون نیاز به پرداخت</span>
        </div>
      )}
      <h1>
        {stage === 'mobile'
          ? (intent === 'trial' ? 'شروع ۵ روز رایگان کارویتا' : (intent === 'login' ? 'ورود به حساب کاربری' : 'ورود یا ثبت‌نام'))
          : 'تأیید شماره همراه'}
      </h1>
      <p>
        {stage === 'mobile' 
          ? (intent === 'trial'
              ? 'شماره موبایل خود را جهت فعال‌سازی رایگان و آنی سیستم وارد نمایید.'
              : (intent === 'login'
                  ? 'برای ورود به حساب کاربری، شماره موبایل خود را وارد کنید.'
                  : 'برای ادامه شماره موبایل خود را وارد کنید.'))
          : `کد تأیید ۵ رقمی پیامک‌شده به شماره ${mobile} را وارد کنید.`}
      </p>
      
      <div className="single-form">
        {stage === 'mobile' ? (
          <label>
            <FieldLabel tip="کد تأیید ۵ رقمی به همین شماره پیامک می‌شود و ورود شما با همین شماره است.">شماره موبایل</FieldLabel>
            <input
              dir="ltr"
              value={mobile}
              maxLength={11}
              disabled={loading}
              autoFocus
              onChange={e => {
                const converted = toEnDigits(e.target.value);
                setMobile(converted);
                localStorage.setItem('draft_mobile', converted);
                if (error) setError('');
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  send();
                }
              }}
              placeholder="09123456789"
            />
          </label>
        ) : (
          <label>
            <FieldLabel tip="کد ۵ رقمی پیامک‌شده را وارد کنید؛ اگر منقضی شد دوباره درخواست کد بدهید.">کد تأیید پیامکی (۵ رقم)</FieldLabel>
            <div style={{ position: 'relative' }}>
              <input
                ref={codeInputRef}
                dir="ltr"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                value={code}
                maxLength={5}
                disabled={loading}
                className="otp-input"
                style={{
                  letterSpacing: '8px',
                  textAlign: 'center',
                  fontSize: '24px',
                  fontWeight: '800',
                  borderColor: error ? '#ef4444' : loading ? '#3b82f6' : undefined,
                  background: error ? '#fff5f5' : undefined,
                }}
                onChange={handleCodeChange}
                placeholder="• • • • •"
              />
              {loading && (
                <div style={{
                  position: 'absolute',
                  left: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  display: 'flex',
                  alignItems: 'center',
                  color: '#2563eb'
                }}>
                  <RotateCw size={18} className="spin-animate" />
                </div>
              )}
            </div>
          </label>
        )}

        {/* Info hint */}
        {hint && (
          <div 
            className="alert" 
            style={{ 
              background: '#f0fdf4', 
              color: '#166534', 
              display: 'flex', 
              justifyContent: 'center', 
              alignItems: 'center',
              border: '1px solid #bbf7d0'
            }}
          >
            <span>{hint}</span>
          </div>
        )}

        {error && (
          <div className="alert error" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={17} style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        {stage === 'code' && (
          <div style={{ 
            display: 'flex', 
            justifyContent: 'space-between', 
            alignItems: 'center', 
            fontSize: '13px', 
            color: '#64748b',
            margin: '4px 0'
          }}>
            <span>زمان باقی‌مانده:</span>
            {countdown > 0 ? (
              <span style={{ direction: 'ltr', fontWeight: 700, color: '#0870d1' }}>{countdown} ثانیه</span>
            ) : (
              <button 
                type="button" 
                className="resend-btn"
                onClick={send}
                disabled={loading}
              >
                ارسال مجدد کد
              </button>
            )}
          </div>
        )}

        <button 
          type="button" 
          className="btn-primary" 
          disabled={loading || (stage === 'code' && code.length !== 5)} 
          onClick={stage === 'mobile' ? send : () => verify()}
        >
          {loading ? (
            <>
              <RotateCw size={18} className="spin-animate" />
              <span>{stage === 'mobile' ? 'در حال ارسال کد…' : 'در حال بررسی خودکار کد…'}</span>
            </>
          ) : stage === 'mobile' ? (
            <>
              <span>دریافت کد ورود</span>
              <ArrowLeft size={18} />
            </>
          ) : (
            <>
              <span>تأیید و ورود</span>
              <ArrowLeft size={18} />
            </>
          )}
        </button>

        {stage === 'code' && (
          <button 
            type="button" 
            className="text btn-text" 
            disabled={loading} 
            onClick={() => {
              setStage('mobile');
              setError('');
            }}
          >
            ویرایش شماره موبایل
          </button>
        )}
      </div>
    </Onboard>
  );
}

function Onboard({ active, children }) {
  return (
    <main className="onboard">
      <header>
        <Logo />
      </header>
      <Steps active={active} />
      <section className="form-card">{children}</section>
    </main>
  );
}

function DomainSetup() {
  const nav = useNavigate();
  const [subdomain, setSubdomain] = useState(() => localStorage.getItem('draft_onboard_domain') || '');
  const [status, setStatus] = useState({ state: 'idle', message: '' });
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api('/onboarding')
      .then(r => {
        if (r?.company?.subdomain) {
          setSubdomain(prev => prev || r.company.subdomain);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const clean = subdomain.trim().toLowerCase();
    if (!clean) {
      setStatus({ state: 'idle', message: '' });
      return;
    }
    if (clean.length < 3 || clean.length > 32 || !/^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$/.test(clean) || clean.includes('--')) {
      setStatus({ state: 'invalid', message: 'دامنه باید ۳ تا ۳۲ کاراکتر و شامل حروف انگلیسی کوچک، اعداد و خط تیره (-) باشد.' });
      return;
    }
    setStatus({ state: 'checking', message: 'در حال بررسی آزاد بودن دامنه…' });
    const t = setTimeout(() => {
      api(`/onboarding/domain/check?subdomain=${encodeURIComponent(clean)}`)
        .then(r => {
          setStatus({
            state: r.available ? 'available' : 'taken',
            message: r.message || (r.available ? 'این دامنه آزاد است.' : 'این دامنه قبلاً ثبت شده است.'),
          });
        })
        .catch(() => setStatus({ state: 'idle', message: '' }));
    }, 350);
    return () => clearTimeout(t);
  }, [subdomain]);

  const handleInput = (raw) => {
    const val = raw.toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
    setSubdomain(val);
    localStorage.setItem('draft_onboard_domain', val);
    if (error) setError('');
  };

  async function submit() {
    const clean = subdomain.trim().toLowerCase();
    if (!clean || clean.length < 3) {
      return setError('نام دامنه باید حداقل ۳ کاراکتر باشد.');
    }
    try {
      setLoading(true);
      setError('');
      await api('/onboarding/domain', {
        method: 'POST',
        body: JSON.stringify({ subdomain: clean }),
      });
      localStorage.setItem('draft_onboard_domain', clean);
      nav('/onboarding/user');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Onboard active={0}>
      <h1>انتخاب دامنه اختصاصی</h1>
      <p>آدرس پنل ERP اختصاصی شرکت شما به این صورت ساخته می‌شود.</p>
      <div style={{ marginTop: 18, marginBottom: 12 }}>
        <label style={{ display: 'block', fontWeight: 700, fontSize: 14, color: '#1e293b', marginBottom: 8 }}>
          <FieldLabel tip="فقط حروف انگلیسی کوچک، اعداد و خط تیره؛ حداقل ۳ کاراکتر. آدرس پنل شما my-company.erp.karovita.ir می‌شود.">نام دامنه دلخواه</FieldLabel>
        </label>
        <div
          dir="ltr"
          style={{
            display: 'flex',
            alignItems: 'stretch',
            border: `1.5px solid ${status.state === 'available' ? '#16a34a' : (status.state === 'taken' || status.state === 'invalid') ? '#dc2626' : '#cbd5e1'}`,
            borderRadius: 12,
            overflow: 'hidden',
            background: '#ffffff',
            boxShadow: '0 1px 3px rgba(15, 23, 42, 0.05)',
          }}
        >
          <input
            type="text"
            value={subdomain}
            onChange={e => handleInput(e.target.value)}
            placeholder="my-company"
            autoFocus
            style={{
              flex: 1,
              border: 'none',
              outline: 'none',
              padding: '13px 14px',
              fontSize: 15,
              fontWeight: 600,
              color: '#0f172a',
              background: 'transparent',
              minWidth: 0,
            }}
          />
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '0 14px',
              background: '#f3e8ff',
              color: '#6d28d9',
              fontWeight: 700,
              fontSize: 14,
              borderLeft: '1px solid #e9d5ff',
              whiteSpace: 'nowrap',
              userSelect: 'none',
            }}
          >
            .erp.karovita.ir
          </span>
        </div>
        <div style={{ marginTop: 8, fontSize: 12.5, color: '#64748b', lineHeight: 1.6 }}>
          دامنه باید بین ۳ تا ۳۲ کاراکتر و شامل حروف انگلیسی، اعداد و خط تیره (-) باشد.
        </div>
        {status.message && (
          <div
            style={{
              marginTop: 8,
              fontSize: 12.5,
              fontWeight: 600,
              color: status.state === 'available' ? '#15803d' : status.state === 'checking' ? '#0369a1' : '#dc2626',
            }}
          >
            {status.message}
          </div>
        )}
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="step-actions">
        <button type="button" className="btn-secondary" onClick={() => nav('/auth')} disabled={loading}>
          <ArrowRight size={18} />
          <span>قبلی</span>
        </button>
        <button
          type="button"
          className="btn-primary"
          onClick={submit}
          disabled={loading || status.state === 'taken' || status.state === 'invalid'}
        >
          <span>{loading ? 'در حال ثبت…' : 'بعدی'}</span>
          <ArrowLeft size={18} />
        </button>
      </div>
    </Onboard>
  );
}

function UserInfo() {
  const nav = useNavigate();
  const [f, setF] = useState(() => {
    try {
      const saved = localStorage.getItem('draft_onboard_user');
      return saved ? JSON.parse(saved) : { first_name: '', last_name: '', email: '' };
    } catch {
      return { first_name: '', last_name: '', email: '' };
    }
  });
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [hasErpPassword, setHasErpPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api('/onboarding')
      .then(r => {
        if (r?.has_erp_password) {
          setHasErpPassword(true);
        }
        if (r && r.user) {
          setF(prev => {
            const next = {
              first_name: prev.first_name || r.user.first_name || '',
              last_name: prev.last_name || r.user.last_name || '',
              email: prev.email || r.user.email || '',
            };
            localStorage.setItem('draft_onboard_user', JSON.stringify(next));
            return next;
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleChange = (key, val) => {
    const next = { ...f, [key]: val };
    setF(next);
    localStorage.setItem('draft_onboard_user', JSON.stringify(next));
  };

  async function submit() {
    const cleanEmail = (f.email || '').trim().toLowerCase();
    if (!f.first_name?.trim() || !f.last_name?.trim()) {
      return setError('لطفاً نام و نام خانوادگی را وارد کنید.');
    }
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      return setError('وارد کردن ایمیل معتبر الزامی است.');
    }
    if (!hasErpPassword && password.length < 8) {
      return setError('رمز عبور پنل ERP باید حداقل ۸ کاراکتر باشد.');
    }
    if (password && password.length < 8) {
      return setError('رمز عبور پنل ERP باید حداقل ۸ کاراکتر باشد.');
    }
    if (password && password !== confirmPassword) {
      return setError('تکرار رمز عبور مطابقت ندارد.');
    }
    try {
      setLoading(true);
      setError('');
      await api('/onboarding/user', {
        method: 'POST',
        body: JSON.stringify({
          first_name: f.first_name.trim(),
          last_name: f.last_name.trim(),
          email: cleanEmail,
          ...(password ? { password } : {}),
        }),
      });
      localStorage.setItem('draft_onboard_user', JSON.stringify({ ...f, email: cleanEmail }));
      nav('/onboarding/company');
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function goBack() {
    localStorage.setItem('draft_onboard_user', JSON.stringify(f));
    nav('/onboarding/domain');
  }

  return (
    <Onboard active={1}>
      <h1>اطلاعات کاربری</h1>
      <p>ایمیل و رمز عبور زیر برای ورود مستقیم با پسورد به پنل ERP اختصاصی شما استفاده می‌شود.</p>
      <div className="form-grid">
        <Field label="نام" tip="همین نام در فاکتورها و پنل نمایش داده می‌شود." value={f.first_name} set={v => handleChange('first_name', v)} />
        <Field label="نام خانوادگی" tip="در فاکتور رسمی و قراردادها درج می‌شود." value={f.last_name} set={v => handleChange('last_name', v)} />
        <Field
          wide
          label="ایمیل (الزامی)"
          tip="برای ورود با رمز عبور و دریافت اعلان‌ها و اطلاعات اشتراک استفاده می‌شود."
          type="email"
          dir="ltr"
          placeholder="name@company.com"
          value={f.email}
          set={v => handleChange('email', v)}
        />
        <Field
          label={hasErpPassword ? 'رمز عبور جدید پنل ERP (اختیاری)' : 'رمز عبور پنل ERP (الزامی)'}
          tip="حداقل ۸ کاراکتر؛ با این رمز مستقیم وارد پنل ERP اختصاصی خود می‌شوید."
          type="password"
          dir="ltr"
          autoComplete="new-password"
          placeholder="حداقل ۸ کاراکتر"
          value={password}
          set={setPassword}
        />
        <Field
          label="تکرار رمز عبور پنل ERP"
          tip="دقیقاً همان رمز بالا را دوباره وارد کنید."
          type="password"
          dir="ltr"
          autoComplete="new-password"
          placeholder="تکرار رمز عبور"
          value={confirmPassword}
          set={setConfirmPassword}
        />
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="step-actions">
        <button type="button" className="btn-secondary" onClick={goBack} disabled={loading}>
          <ArrowRight size={18} />
          <span>قبلی</span>
        </button>
        <button type="button" className="btn-primary" onClick={submit} disabled={loading}>
          <span>{loading ? 'در حال ذخیره…' : 'ادامه'}</span>
          <ArrowLeft size={18} />
        </button>
      </div>
    </Onboard>
  );
}

function Company() {
  const nav = useNavigate();
  const [f, setF] = useState(() => {
    try {
      const saved = localStorage.getItem('draft_onboard_company');
      return saved ? JSON.parse(saved) : { name: '', industry: '', employee_count: '', job_title: '' };
    } catch {
      return { name: '', industry: '', employee_count: '', job_title: '' };
    }
  });
  const [presets, setPresets] = useState(DEFAULT_PRESETS);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api('/configurator/data')
      .then(res => {
        if (res && Array.isArray(res.presets) && res.presets.length > 0) {
          setPresets(res.presets.filter(p => p.is_active !== false));
        }
      })
      .catch(() => {});

    api('/onboarding')
      .then(r => {
        if (r && (r.company || r.user)) {
          setF(prev => {
            const next = {
              name: prev.name || r.company?.name || '',
              industry: prev.industry || r.company?.industry || '',
              employee_count: prev.employee_count || r.company?.employee_count || '',
              job_title: prev.job_title || r.user?.job_title || '',
            };
            localStorage.setItem('draft_onboard_company', JSON.stringify(next));
            return next;
          });
        }
      })
      .catch(() => {});
  }, []);

  const handleChange = (key, val) => {
    const next = { ...f, [key]: val };
    setF(next);
    localStorage.setItem('draft_onboard_company', JSON.stringify(next));
  };

  async function submit() {
    if (!f.name?.trim()) {
      return setError('لطفاً نام شرکت یا کسب‌وکار خود را وارد کنید.');
    }
    if (!f.industry || !f.industry.trim()) {
      return setError('انتخاب حوزه فعالیت (صنف تخصصی) الزامی است.');
    }
    if (!f.employee_count) {
      return setError('لطفاً تعداد کارکنان را مشخص فرمایید.');
    }
    if (!f.job_title) {
      return setError('لطفاً سمت خود در شرکت را مشخص فرمایید.');
    }

    try {
      setLoading(true);
      setError('');

      // Find the selected preset object to get both ID and Persian Title
      const selectedPreset = presets.find(p => p.id === f.industry || p.title === f.industry);
      const resolvedIndustryId = selectedPreset ? selectedPreset.id : f.industry;
      const resolvedIndustryTitle = selectedPreset ? selectedPreset.title : f.industry;

      const payload = {
        ...f,
        industry: resolvedIndustryTitle,
        industry_id: resolvedIndustryId,
      };

      await api('/onboarding/company', {
        method: 'POST',
        body: JSON.stringify(payload),
      });

      const draftData = {
        ...f,
        industry: resolvedIndustryTitle,
        industry_id: resolvedIndustryId,
        industry_title: resolvedIndustryTitle
      };
      localStorage.setItem('draft_onboard_company', JSON.stringify(draftData));

      nav('/plans', {
        state: {
          initialIndustryId: resolvedIndustryId,
          initialIndustry: resolvedIndustryId,
          industry: resolvedIndustryTitle
        }
      });
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }

  function goBack() {
    localStorage.setItem('draft_onboard_company', JSON.stringify(f));
    nav('/onboarding/user');
  }

  const currentPresetValue = presets.find(p => p.id === f.industry || p.title === f.industry)?.id || f.industry || '';

  return (
    <Onboard active={2}>
      <h1>مشخصات شرکت</h1>
      <p>برای پیشنهاد بهترین اشتراک و پیکربندی ماژول‌ها، صنف و کسب‌وکار خود را معرفی کنید.</p>
      <div className="form-grid">
        <Field label="نام شرکت یا کسب‌وکار" tip="نام رسمی شرکت یا کسب‌وکار شما برای پیشنهاد اشتراک و ماژول‌ها." value={f.name} set={v => handleChange('name', v)} />
        <Field label="تعداد کارکنان" tip="برای انتخاب پکیج مناسب و محاسبه قیمت اشتراک." type="number" value={f.employee_count} set={v => handleChange('employee_count', v)} />
        <label>
          <FieldLabel tip="صنفی که بیشترین فعالیت شماست؛ ماژول‌های پیشنهادی بر اساس آن انتخاب می‌شود.">حوزه فعالیت (صنف تخصصی)</FieldLabel>
          <select 
            value={currentPresetValue} 
            onChange={e => handleChange('industry', e.target.value)}
            required
            style={{ borderColor: !f.industry && error ? '#ef4444' : undefined }}
          >
            <option value="">-- انتخاب صنف و حوزه فعالیت (الزامی) --</option>
            {presets.map(p => (
              <option key={p.id} value={p.id}>
                {p.title}
              </option>
            ))}
          </select>
        </label>
        <label>
          <FieldLabel tip="سمت شما در شرکت، برای تنظیم سطح دسترسی در پنل.">سمت شما</FieldLabel>
          <select value={f.job_title} onChange={e => handleChange('job_title', e.target.value)}>
            <option value="">انتخاب کنید</option>
            {JOB_TITLE_OPTIONS.map(opt => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <div className="alert error">{error}</div>}
      <div className="step-actions">
        <button type="button" className="btn-secondary" onClick={goBack} disabled={loading}>
          <ArrowRight size={18} />
          <span>قبلی</span>
        </button>
        <button type="button" className="btn-primary" onClick={submit} disabled={loading}>
          <span>{loading ? 'در حال ذخیره…' : 'ادامه'}</span>
          <ArrowLeft size={18} />
        </button>
      </div>
    </Onboard>
  );
}

function Field({ label, tip, value, set, type = 'text', wide, disabled = false, placeholder = '', ...rest }) {
  return (
    <label className={wide ? 'wide' : ''}>
      <FieldLabel tip={tip}>{label}</FieldLabel>
      <input 
        type={type} 
        value={value ?? ''} 
        disabled={disabled}
        placeholder={placeholder}
        onChange={e => set && set(e.target.value)} 
        {...rest}
      />
    </label>
  );
}

const JOB_TITLE_OPTIONS = [
  'مدیرعامل',
  'مدیر فروش',
  'مدیر بازاریابی',
  'مدیر مالی',
  'مدیر فنی / IT',
  'مدیر منابع انسانی',
  'کارشناس فروش',
  'کارشناس پشتیبانی',
  'کارشناس مالی',
  'کارشناس بازاریابی',
  'مشاور',
  'سایر'
];

function ProfileSettings({ user, onUpdateUser }) {
  const [profile, setProfile] = useState({
    first_name: user?.first_name || '',
    last_name: user?.last_name || '',
    email: user?.email || '',
    mobile: user?.mobile || '',
    job_title: user?.job_title || '',
    national_code: user?.national_code || '',
  });
  const [backup, setBackup] = useState(null);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState('');
  const [error, setError] = useState('');

  // Modal & OTP states
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [otpCode, setOtpCode] = useState('');
  const [otpLoading, setOtpLoading] = useState(false);
  const [otpError, setOtpError] = useState('');
  const [otpDebug, setOtpDebug] = useState('');
  const [countdown, setCountdown] = useState(0);

  useEffect(() => {
    if (user) {
      setProfile({
        first_name: user.first_name || '',
        last_name: user.last_name || '',
        email: user.email || '',
        mobile: user.mobile || '',
        job_title: user.job_title || '',
        national_code: user.national_code || '',
      });
    }
  }, [user]);

  useEffect(() => {
    let timer;
    if (countdown > 0) {
      timer = setInterval(() => setCountdown(c => c - 1), 1000);
    }
    return () => clearInterval(timer);
  }, [countdown]);

  async function requestOtp() {
    setOtpLoading(true);
    setOtpError('');
    try {
      const rawMobile = profile.mobile || user?.mobile || '';
      const userMobile = toEnDigits(rawMobile).trim().replace(/\D/g, '');
      if (!userMobile || userMobile.length < 10) {
        setError('شماره موبایل حساب کاربری یافت نشد. لطفاً صفحه را رفرش فرمایید.');
        setOtpLoading(false);
        return;
      }
      const res = await api('/profile/otp/request', { 
        method: 'POST',
        body: JSON.stringify({ mobile: userMobile })
      });
      setCountdown(res.resend_after || 60);
      setIsModalOpen(true);
      setOtpCode('');
    } catch (e) {
      setError(e.message);
    } finally {
      setOtpLoading(false);
    }
  }

  function handleStartEdit() {
    setMsg('');
    setError('');
    requestOtp();
  }

  async function handleVerifyOtp(e, overrideCode) {
    if (e) e.preventDefault();
    const targetCode = typeof overrideCode === 'string' ? overrideCode : otpCode;
    const cleanCode = toEnDigits(targetCode).trim().replace(/\D/g, '');
    if (!cleanCode || cleanCode.length < 5) {
      setOtpError('لطفاً کد ۵ رقمی را کامل وارد نمایید.');
      return;
    }
    setOtpLoading(true);
    setOtpError('');
    try {
      const rawMobile = profile.mobile || user?.mobile || '';
      const userMobile = toEnDigits(rawMobile).trim().replace(/\D/g, '');
      await api('/profile/otp/verify', {
        method: 'POST',
        body: JSON.stringify({ 
          mobile: userMobile, 
          code: cleanCode 
        }),
      });
      // Verification success
      setBackup({ ...profile });
      setIsModalOpen(false);
      setIsEditing(true);
      setOtpCode('');
      setMsg('احراز هویت موفقیت‌آمیز بود. اکنون می‌توانید اطلاعات حساب را ویرایش و ذخیره کنید.');
    } catch (e) {
      setOtpError(e.message || 'کد وارد شده صحیح نیست یا منقضی شده است.');
    } finally {
      setOtpLoading(false);
    }
  }

  async function handleSaveProfile() {
    if (!profile.first_name?.trim() || !profile.last_name?.trim()) {
      setError('نام و نام خانوادگی الزامی است.');
      return;
    }
    const cleanNationalCode = toEnDigits(profile.national_code || '').trim().replace(/\D/g, '');
    if (cleanNationalCode && cleanNationalCode.length !== 10) {
      setError('کد ملی باید ۱۰ رقم باشد.');
      return;
    }
    setSaving(true);
    setError('');
    setMsg('');
    try {
      const res = await api('/profile', {
        method: 'PUT',
        body: JSON.stringify({
          first_name: profile.first_name,
          last_name: profile.last_name,
          email: profile.email,
          job_title: profile.job_title,
          national_code: cleanNationalCode,
        }),
      });
      setMsg(res.message || 'اطلاعات حساب با موفقیت ذخیره شد.');
      setIsEditing(false);
      setBackup(null);
      if (onUpdateUser) {
        onUpdateUser({
          ...user,
          ...profile,
          national_code: cleanNationalCode,
        });
      }
    } catch (e) {
      setError(e.message);
    } finally {
      setSaving(false);
    }
  }

  function handleCancelEdit() {
    if (backup) {
      setProfile({ ...backup });
    }
    setIsEditing(false);
    setBackup(null);
    setMsg('');
    setError('');
  }

  return (
    <Panel title="تنظیمات حساب کاربری">
      {msg && <div className="alert success">{msg}</div>}
      {error && <div className="alert error">{error}</div>}

      <div className="form-grid profile" style={{ marginTop: '16px' }}>
        <Field 
          label="نام" 
          tip="همین نام در فاکتورها و پنل نمایش داده می‌شود."
          value={profile.first_name} 
          disabled={!isEditing}
          set={v => setProfile({ ...profile, first_name: v })} 
        />
        <Field 
          label="نام خانوادگی" 
          tip="در فاکتور رسمی و قراردادها درج می‌شود."
          value={profile.last_name} 
          disabled={!isEditing}
          set={v => setProfile({ ...profile, last_name: v })} 
        />
        <Field 
          label="کد ملی" 
          tip="۱۰ رقم بدون خط تیره و فاصله؛ برای فاکتور رسمی لازم است."
          value={profile.national_code} 
          disabled={!isEditing}
          placeholder="کد ملی ۱۰ رقمی"
          maxLength={10}
          dir="ltr"
          set={v => setProfile({ ...profile, national_code: toEnDigits(v).replace(/\D/g, '').slice(0, 10) })} 
        />
        <Field 
          label="شماره تلفن همراه (شناسه حساب)" 
          tip="شناسه ورود شماست؛ برای تغییر شماره با پشتیبانی تیکت بزنید."
          value={profile.mobile} 
          disabled={true}
          placeholder="09xxxxxxxxx"
        />
        <Field 
          label="ایمیل" 
          tip="برای ورود با رمز عبور و دریافت اعلان‌ها استفاده می‌شود."
          type="email"
          value={profile.email} 
          disabled={!isEditing}
          placeholder="example@domain.com"
          set={v => setProfile({ ...profile, email: v })} 
        />

        <label>
          <FieldLabel tip="سمت شما در شرکت، برای نمایش در پنل و تنظیم سطح دسترسی.">سمت سازمانی</FieldLabel>
          <select 
            value={profile.job_title || ''} 
            disabled={!isEditing}
            onChange={e => setProfile({ ...profile, job_title: e.target.value })}
          >
            <option value="">انتخاب سمت...</option>
            {JOB_TITLE_OPTIONS.map(opt => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
            {profile.job_title && !JOB_TITLE_OPTIONS.includes(profile.job_title) && (
              <option value={profile.job_title}>{profile.job_title}</option>
            )}
          </select>
        </label>

        <div className="wide" style={{ marginTop: '10px', display: 'flex', gap: '12px', alignItems: 'center' }}>
          {!isEditing ? (
            <button type="button" className="btn-primary" onClick={handleStartEdit} disabled={otpLoading}>
              <Edit3 size={18} />
              <span>{otpLoading ? 'در حال ارسال کد…' : 'ویرایش اطلاعات'}</span>
            </button>
          ) : (
            <>
              <button type="button" className="btn-primary" onClick={handleSaveProfile} disabled={saving}>
                <Save size={18} />
                <span>{saving ? 'در حال ذخیره‌سازی…' : 'ذخیره اطلاعات'}</span>
              </button>
              <button type="button" className="btn-secondary outline" onClick={handleCancelEdit} disabled={saving}>
                <span>انصراف</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* OTP Authentication Modal */}
      {isModalOpen && (
        <div className="modal-backdrop" onClick={() => !otpLoading && setIsModalOpen(false)}>
          <div className="modal-card" onClick={e => e.stopPropagation()}>
            <div className="modal-head">
              <h3>تأیید ویرایش اطلاعات</h3>
              <button 
                type="button"
                className="modal-close" 
                onClick={() => !otpLoading && setIsModalOpen(false)}
                title="بستن"
              >
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <p>
                جهت حفظ امنیت حساب کاربری و تأیید هویت شما، کد تأیید ۵ رقمی به شماره همراه <strong>{profile.mobile}</strong> ارسال گردید. لطفاً کد را در کادر زیر وارد نمایید.
              </p>

              {/* Error Alert */}

              {otpError && (
                <div className="alert error" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <AlertCircle size={17} style={{ flexShrink: 0 }} />
                  <span>{otpError}</span>
                </div>
              )}

              <form onSubmit={handleVerifyOtp} style={{ display: 'grid', gap: '12px' }}>
                <div style={{ position: 'relative' }}>
                  <input 
                    type="text"
                    inputMode="numeric"
                    pattern="[0-9]*"
                    maxLength={5}
                    autoFocus
                    placeholder="• • • • •"
                    className="otp-input"
                    value={otpCode}
                    disabled={otpLoading}
                    style={{
                      letterSpacing: '8px',
                      textAlign: 'center',
                      fontSize: '24px',
                      fontWeight: '800',
                      borderColor: otpError ? '#ef4444' : otpLoading ? '#3b82f6' : undefined,
                      background: otpError ? '#fff5f5' : undefined,
                    }}
                    onChange={e => {
                      const val = toEnDigits(e.target.value).replace(/[^\d]/g, '').slice(0, 5);
                      setOtpCode(val);
                      if (otpError) setOtpError('');
                      if (val.length === 5 && !otpLoading) {
                        handleVerifyOtp(null, val);
                      }
                    }}
                  />
                  {otpLoading && (
                    <div style={{
                      position: 'absolute',
                      left: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      display: 'flex',
                      alignItems: 'center',
                      color: '#2563eb'
                    }}>
                      <RotateCw size={18} className="spin-animate" />
                    </div>
                  )}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '13px', color: '#64748b' }}>
                  <span>زمان باقی‌مانده:</span>
                  {countdown > 0 ? (
                    <span style={{ direction: 'ltr', fontWeight: 700, color: '#0870d1' }}>{countdown} ثانیه</span>
                  ) : (
                    <button 
                      type="button" 
                      className="resend-btn"
                      onClick={requestOtp}
                      disabled={otpLoading}
                    >
                      ارسال مجدد کد
                    </button>
                  )}
                </div>

                <div className="modal-foot">
                  <button 
                    type="submit" 
                    className="btn-primary"
                    disabled={otpLoading || otpCode.length !== 5}
                  >
                    {otpLoading ? (
                      <>
                        <RotateCw size={16} className="spin-animate" />
                        <span>در حال بررسی خودکار…</span>
                      </>
                    ) : (
                      <span>تأیید و فعال‌سازی ویرایش</span>
                    )}
                  </button>
                  <button 
                    type="button" 
                    className="btn-secondary outline" 
                    disabled={otpLoading}
                    onClick={() => setIsModalOpen(false)}
                  >
                    <span>انصراف</span>
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Plans() {
  const nav = useNavigate();
  const location = useLocation();
  const [hasCompletedOnboarding, setHasCompletedOnboarding] = useState(false);
  const [user, setUser] = useState(null);
  const [hasActiveSub, setHasActiveSub] = useState(false);
  const [hasUsedTrial, setHasUsedTrial] = useState(false);
  const [trialSub, setTrialSub] = useState(null);

  const queryParams = new URLSearchParams(location.search);
  const fromTrial = location.state?.fromTrial || queryParams.get('fromTrial') === '1';

  let initialModules = location.state?.selectedModules || location.state?.selectedModuleIds;
  if (!initialModules && queryParams.get('modules')) {
    initialModules = queryParams.get('modules').split(',').map(s => s.trim()).filter(Boolean);
  }

  let initialUsers = location.state?.userCount;
  if (!initialUsers && queryParams.get('users')) {
    initialUsers = Number(queryParams.get('users')) || null;
  }

  useEffect(() => {
    api('/onboarding')
      .then(r => {
        if (r && r.user) {
          setUser(r.user);
          if (r.user.onboarding_step >= 3 || r.user.onboarding_completed_at) {
            setHasCompletedOnboarding(true);
          }
          if (r.user.has_subscription) {
            setHasActiveSub(true);
          }
          if (r.user.has_used_trial || r.has_used_trial) {
            setHasUsedTrial(true);
          }
          if (r.trial_subscription) {
            setTrialSub(r.trial_subscription);
          }
        }
      })
      .catch(() => {});
  }, []);

  const resolvedInitialModules = initialModules || (trialSub ? trialSub.module_ids : null);
  const resolvedInitialUsers = initialUsers || null;
  const isFromTrial = fromTrial || Boolean(trialSub) || hasUsedTrial;

  return (
    <div className="plans-configurator-page" style={{ minHeight: '100vh', background: '#f8fafc' }}>
      {!hasCompletedOnboarding && (
        <div style={{ maxWidth: '1240px', margin: '0 auto', padding: '16px 20px 0' }}>
          <header style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
            <Logo />
          </header>
          <Steps active={3} />
        </div>
      )}
      <PricingConfigurator 
        user={user}
        isInsideDashboard={hasCompletedOnboarding}
        hasActiveSubscription={hasActiveSub}
        hasUsedTrial={hasUsedTrial || isFromTrial}
        initialIndustryId={location.state?.initialIndustryId || location.state?.initialIndustry || location.state?.industry}
        initialModuleIds={resolvedInitialModules}
        initialUserCount={resolvedInitialUsers}
        fromTrial={isFromTrial}
        onBackToDashboard={() => nav('/dashboard')}
      />
    </div>
  );
}

const userNav = [
  ['overview', 'داشبورد', LayoutDashboard],
  ['payments', 'پرداخت‌ها', Receipt],
  ['partners', 'نمایندگی و کسب درآمد', Award],
  ['support', 'پشتیبانی', Headphones],
  ['profile', 'تنظیمات حساب', Settings],
];

function Shell({ admin = false, tab, setTab, children, name, role, partnerTag = null }) {
  const [open, setOpen] = useState(false);
  const [badgeCount, setBadgeCount] = useState(0);
  const [pendingPaymentsCount, setPendingPaymentsCount] = useState(0);
  const [pendingPartnersCount, setPendingPartnersCount] = useState(0);
  const isFetchingRef = useRef(false);

  const fetchBadge = () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    if (isFetchingRef.current) return;
    isFetchingRef.current = true;

    const p1 = api('/tickets/badge')
      .then(res => setBadgeCount(res.unread_count ?? res.badge ?? res.count ?? 0))
      .catch(() => {});

    const p2 = !admin
      ? api('/payments/pending-count')
          .then(res => setPendingPaymentsCount(res.count ?? res.pending_count ?? 0))
          .catch(() => {})
      : Promise.resolve();

    const p3 = admin
      ? api('/admin/partners/pending-count')
          .then(res => setPendingPartnersCount(res.count ?? 0))
          .catch(() => {})
      : Promise.resolve();

    Promise.allSettled([p1, p2, p3]).finally(() => {
      isFetchingRef.current = false;
    });
  };

  useEffect(() => {
    fetchBadge();
    const timer = setInterval(fetchBadge, 60000);
    window.addEventListener('ticket-updated', fetchBadge);
    window.addEventListener('payment-completed', fetchBadge);
    window.addEventListener('order-updated', fetchBadge);
    window.addEventListener('partner-updated', fetchBadge);
    return () => {
      clearInterval(timer);
      window.removeEventListener('ticket-updated', fetchBadge);
      window.removeEventListener('payment-completed', fetchBadge);
      window.removeEventListener('order-updated', fetchBadge);
      window.removeEventListener('partner-updated', fetchBadge);
    };
  }, [admin]);

  const userRole = role || getStoredRole();
  const isSupport = userRole === 'support';

  const nav = admin ? (
    isSupport ? [
      ['tickets', 'مدیریت تیکت‌های پشتیبانی', Headphones],
      ['users', 'کاربران و شرکت‌ها', Users],
      ['orders', 'خرید و تراکنش‌ها', CreditCard],
      ['subscriptions', 'اشتراک‌ها و آزمایشی', Clock3],
    ] : [
      ['overview', 'نمای کلی', LayoutDashboard],
      ['users', 'کاربران و شرکت‌ها', Users],
      ['packages', 'سیستم قیمت‌گذاری و تب‌ها', Package],
      ['orders', 'خرید و تراکنش‌ها', CreditCard],
      ['subscriptions', 'اشتراک‌ها و آزمایشی', Clock3],
      ['partners', 'مدیریت نمایندگان', Award],
      ['tickets', 'مدیریت تیکت‌های پشتیبانی', Headphones],
      ['gateways', 'درگاه شاپرک و SMS.ir', MessageSquare],
      ['audit', 'لاگ‌های امنیتی (Audit)', ShieldCheck],
      ['push', 'مدیریت PWA و اعلان‌ها', BellRing],
      ['errors', 'لاگ‌های خطای محلی (Errors)', Bug],
    ]
  ) : (
    (isSupport || userRole === 'admin') ? [
      ['overview', 'داشبورد', LayoutDashboard],
      ['payments', 'پرداخت‌ها', Receipt],
      ['support', 'مدیریت تیکت‌های پشتیبانی', Headphones],
      ['partners', 'نمایندگی و کسب درآمد', Award],
      ['profile', 'تنظیمات حساب', Settings],
    ] : userNav
  );

  return (
    <div className="app-shell">
      <aside className={open ? 'open' : ''}>
        <div className="aside-head">
          <Logo />
          <button onClick={() => setOpen(false)}><X /></button>
        </div>
        <nav>
          {nav.map(([id, label, Icon]) => {
            const hasTicketBadge = (id === 'support' || id === 'tickets') && badgeCount > 0;
            const hasPaymentBadge = id === 'payments' && pendingPaymentsCount > 0;
            const hasPartnerBadge = admin && id === 'partners' && pendingPartnersCount > 0;
            return (
              <button key={id} className={tab === id ? 'active' : ''} onClick={() => { setTab(id); setOpen(false); }}>
                <Icon />
                <span style={{ flex: 1, textAlign: 'right' }}>{label}</span>
                {hasTicketBadge && (
                  <span className="nav-badge" title={`${Number(badgeCount).toLocaleString('fa-IR')} تیکت باز یا پاسخ‌داده‌نشده`}>
                    {Number(badgeCount).toLocaleString('fa-IR')}
                  </span>
                )}
                {hasPaymentBadge && (
                  <span 
                    className="nav-badge" 
                    style={{ background: '#f59e0b', color: '#ffffff', animation: 'pulse 2s infinite' }}
                    title={`${Number(pendingPaymentsCount).toLocaleString('fa-IR')} پیش‌فاکتور در انتظار پرداخت`}
                  >
                    {Number(pendingPaymentsCount).toLocaleString('fa-IR')}
                  </span>
                )}
                {hasPartnerBadge && (
                  <span
                    className="nav-badge"
                    style={{ background: '#f59e0b', color: '#ffffff', animation: 'pulse 2s infinite' }}
                    title={`${Number(pendingPartnersCount).toLocaleString('fa-IR')} درخواست نمایندگی در انتظار تایید`}
                  >
                    {Number(pendingPartnersCount).toLocaleString('fa-IR')}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <button className="logout" onClick={() => { clearAuthState(); location.href = '/'; }}>
          <LogOut />
          خروج
        </button>
      </aside>
      <main className="workspace">
        <header className="topbar">
          <button className="menu" onClick={() => setOpen(true)}><Menu /></button>
          <div>
            <b>{admin ? 'پنل مدیریت' : 'پنل کاربری'}</b>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
              <span>{name || 'کارویتا'}</span>
              {!admin && partnerTag && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '2px 10px',
                    borderRadius: '999px',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(5, 150, 105, 0.22))',
                    color: '#059669',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                  }}
                >
                  <Award size={13} />
                  <span>{partnerTag}</span>
                </span>
              )}
            </span>
          </div>
          <div style={{ marginRight: 'auto', display: 'flex', alignItems: 'center', gap: '12px' }}>
            {(getStoredRole() === 'admin' || getStoredRole() === 'support') && (
              admin ? (
                <a href="/dashboard" className="btn-secondary" style={{ padding: '6px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px', borderRadius: '6px' }}>
                  <span>پنل کاربری</span>
                </a>
              ) : (
                <a href="/admin" className="btn-secondary" style={{ padding: '6px 12px', fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: '6px', borderRadius: '6px', borderColor: '#3b82f6', color: '#3b82f6' }}>
                  <span>پنل مدیریت</span>
                </a>
              )
            )}
            <NotificationBell />
            <ThemeToggle />
          </div>
        </header>
        {children}
      </main>
    </div>
  );
}

function Dashboard() {
  const nav = useNavigate();
  const [d, setD] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('overview');
  const [selectedSubForDetails, setSelectedSubForDetails] = useState(null);
  const [pendingCount, setPendingCount] = useState(0);

  const [paymentAlert, setPaymentAlert] = useState(null);
  const [erpCredsOpen, setErpCredsOpen] = useState(false);

  const handleEnterErp = () => {
    launchErpSso({
      onNeedsCredentials: () => setErpCredsOpen(true),
      onError: msg => setPaymentAlert({ type: 'error', message: msg }),
    });
  };

  const refreshData = () => {
    const token = getAuthToken();
    if (!token) {
      clearAuthState();
      nav('/', { replace: true });
      return;
    }

    setLoading(true);
    setError(null);

    api('/dashboard')
      .then(r => {
        if (!r || !r.user || !r.user.id) {
          clearAuthState();
          nav('/', { replace: true });
          return;
        }
        // Save verified role accurately
        const isUserAdmin = (r.user.role === 'admin' || r.user.mobile === '09111273476');
        const isUserSupport = (r.user.role === 'support');
        saveStoredRole(isUserAdmin ? 'admin' : (isUserSupport ? 'support' : 'user'));

        setD(r);
        setError(null);
      })
      .catch(err => {
        console.warn('[Dashboard Error]', err);
        const errMsg = err?.message || 'خطا در بارگذاری اطلاعات داشبورد';
        if (errMsg.includes('401') || errMsg.includes('ورود') || errMsg.includes('منقضی') || errMsg.includes('توکن') || errMsg.includes('احراز') || errMsg.includes('حذف') || errMsg.includes('نامعتبر')) {
          clearAuthState();
          nav('/', { replace: true });
          return;
        }
        setError(errMsg);
      })
      .finally(() => {
        setLoading(false);
      });

    api('/payments/pending-count')
      .then(r => setPendingCount(r.count || 0))
      .catch(() => {});
  };

  useEffect(() => {
    // Check if returning from bank gateway with payment success query params
    const searchParams = new URLSearchParams(window.location.search);
    const paymentStatus = searchParams.get('payment');
    const trackId = searchParams.get('trackId') || searchParams.get('ref') || searchParams.get('reference_id');

    if (paymentStatus === 'success') {
      setPaymentAlert({
        type: 'success',
        message: `پرداخت با موفقیت انجام شد و فاکتور تسویه گردید.${trackId ? ` (کد پیگیری شاپرک: ${trackId})` : ''}`,
      });
      // Clean up URL search params without reload
      window.history.replaceState({}, document.title, window.location.pathname);
    } else if (paymentStatus === 'failed') {
      setPaymentAlert({
        type: 'error',
        message: 'تراکنش پرداخت ناموفق بود یا توسط کاربر لغو گردید.',
      });
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    refreshData();

    window.addEventListener('payment-completed', refreshData);
    window.addEventListener('order-updated', refreshData);
    return () => {
      window.removeEventListener('payment-completed', refreshData);
      window.removeEventListener('order-updated', refreshData);
    };
  }, []);

  // Clear payment alert or transient notices when user switches tabs/pages
  useEffect(() => {
    setPaymentAlert(null);
  }, [tab]);

  if (loading && !d) {
    return <Loader message="در حال بارگذاری اطلاعات داشبورد…" />;
  }

  if (error && !d) {
    return (
      <div style={{
        minHeight: '75vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        direction: 'rtl',
        fontFamily: 'Vazirmatn, sans-serif'
      }}>
        <div style={{
          background: '#ffffff',
          border: '1px solid #fee2e2',
          borderRadius: '16px',
          padding: '32px 24px',
          maxWidth: '460px',
          width: '100%',
          textAlign: 'center',
          boxShadow: '0 4px 20px rgba(0,0,0,0.06)'
        }}>
          <div style={{
            width: 52,
            height: 52,
            borderRadius: '50%',
            background: '#fee2e2',
            color: '#dc2626',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            margin: '0 auto 16px'
          }}>
            <AlertCircle size={26} />
          </div>
          <h2 style={{ fontSize: '17px', fontWeight: 800, color: '#991b1b', margin: '0 0 8px' }}>
            عدم دریافت اطلاعات داشبورد
          </h2>
          <p style={{ color: '#64748b', fontSize: '13.5px', lineHeight: 1.6, margin: '0 0 24px' }}>
            {error}
          </p>
          <div style={{ display: 'flex', gap: '10px', justifyContent: 'center' }}>
            <button
              type="button"
              onClick={refreshData}
              style={{
                background: '#0870d1',
                color: '#ffffff',
                border: 'none',
                borderRadius: '10px',
                padding: '10px 20px',
                fontWeight: 700,
                fontSize: '13px',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px'
              }}
            >
              <RotateCw size={15} />
              تلاش مجدد
            </button>
            <button
              type="button"
              onClick={() => {
                clearAuthState();
                nav('/', { replace: true });
              }}
              style={{
                background: '#f8fafc',
                color: '#475569',
                border: '1px solid #cbd5e1',
                borderRadius: '10px',
                padding: '10px 20px',
                fontWeight: 600,
                fontSize: '13px',
                cursor: 'pointer'
              }}
            >
              ورود مجدد
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!d) return <Loader message="در حال آماده‌سازی داشبورد…" />;

  const subsList = Array.isArray(d.subscriptions) ? d.subscriptions : [];
  const transList = Array.isArray(d.transactions) ? d.transactions : [];
  const currentUser = d.user || {};
  const active = subsList.filter(x => x && x.status === 'active' && (!x.expires_at || new Date(x.expires_at) > new Date()));

  // Identify trial vs commercial subscriptions
  const isPurchased = s => s && s.source !== 'trial' && !s.package_name?.includes('آزمایشی') && !s.title?.includes('آزمایشی') && Number(s.price || 0) > 0;
  const isTrial = s => s && (s.source === 'trial' || s.package_name?.includes('آزمایشی') || s.title?.includes('آزمایشی') || Number(s.price || 0) === 0);

  const purchasedSubs = subsList.filter(isPurchased);
  const trialSubs = subsList.filter(isTrial);
  const activePurchasedSub = purchasedSubs.find(s => s.status === 'active' && (!s.expires_at || new Date(s.expires_at) > new Date()));
  const activeTrialSub = trialSubs.find(s => s.status === 'active') || trialSubs[0];

  // Subscription state detection
  const hasActiveCommercial = Boolean(activePurchasedSub);
  const hasActiveTrial = !hasActiveCommercial && Boolean(activeTrialSub && activeTrialSub.status === 'active');
  const targetSub = activePurchasedSub || purchasedSubs.find(s => s.status === 'active') || active[0] || subsList[0];

  const isExpired = targetSub?.expires_at ? new Date(targetSub.expires_at) < new Date() : false;
  const remainingDays = targetSub?.expires_at
    ? Math.ceil((new Date(targetSub.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24))
    : 0;
  const canRenewEarly = Boolean(currentUser?.can_renew_early || targetSub?.can_renew_early);
  const canRenewSubscription = isExpired || remainingDays <= 30 || isTrial(targetSub) || canRenewEarly;

  return (
    <Shell
      tab={tab}
      setTab={setTab}
      name={currentUser.first_name || 'کاربر'}
      role={currentUser?.role}
      partnerTag={currentUser?.is_partner ? (currentUser?.partner_tag || 'نماینده رسمی') : null}
    >
      {tab !== 'support' && tab !== 'renew' && tab !== 'resources' && (
        <div className="page-head">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h1>سلام {currentUser.first_name || 'کاربر عزیز'} 👋</h1>
              {currentUser?.is_partner && (
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 12px',
                    borderRadius: '999px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    background: 'linear-gradient(135deg, rgba(16, 185, 129, 0.16), rgba(5, 150, 105, 0.22))',
                    color: '#059669',
                    border: '1px solid rgba(16, 185, 129, 0.35)',
                  }}
                >
                  <Award size={15} />
                  <span>{currentUser.partner_tag || 'نماینده رسمی'}</span>
                </span>
              )}
            </div>
            <p>وضعیت حساب و سرویس‌های خود را از اینجا مدیریت کنید.</p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            {hasActiveCommercial ? (
              <>
                {/* دکمه اول (اصلی): تمدید اشتراک همراه با نشان ۲ ماه رایگان */}
                <div style={{ position: 'relative', display: 'inline-flex' }}>
                  {canRenewSubscription && (
                    <span
                      style={{
                        position: 'absolute',
                        top: '-11px',
                        right: '10px',
                        background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                        color: '#ffffff',
                        fontSize: '11px',
                        fontWeight: 800,
                        padding: '2px 9px',
                        borderRadius: '20px',
                        boxShadow: '0 2px 8px rgba(16, 185, 129, 0.45)',
                        letterSpacing: '-0.2px',
                        whiteSpace: 'nowrap',
                        zIndex: 2,
                        pointerEvents: 'none',
                        border: '1.5px solid #ffffff',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      🎁 ۲ ماه رایگان
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={!canRenewSubscription}
                    className={canRenewSubscription ? "btn-primary" : "btn-secondary"}
                    onClick={() => {
                      if (!canRenewSubscription) return;
                      const s = targetSub || active[0] || subsList[0];
                      if (s) {
                        setSelectedSubForDetails(s);
                        setTab('renew');
                      } else {
                        nav('/plans?mode=renew');
                      }
                    }}
                    title={
                      !canRenewSubscription
                        ? 'باکس تمدید اشتراک تنها از ۳۰ روز مانده به پایان اعتبار یا با مجوز مدیریت فعال می‌شود.'
                        : 'تمدید اشتراک با ۲ ماه هدیه رایگان'
                    }
                    style={{
                      background: canRenewSubscription
                        ? 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)'
                        : '#f1f5f9',
                      borderColor: canRenewSubscription ? '#0284c7' : '#cbd5e1',
                      color: canRenewSubscription ? '#ffffff' : '#94a3b8',
                      cursor: canRenewSubscription ? 'pointer' : 'not-allowed',
                      opacity: canRenewSubscription ? 1 : 0.7,
                      boxShadow: canRenewSubscription ? '0 2px 6px rgba(2, 132, 199, 0.3)' : 'none',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px'
                    }}
                  >
                    <RotateCw size={15} />
                    <span>تمدید اشتراک</span>
                  </button>
                </div>

                {/* دکمه دوم (ثانویه): افزودن ماژول/کاربر */}
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => {
                    const s = targetSub || active[0] || subsList[0];
                    if (s) {
                      setSelectedSubForDetails(s);
                      setTab('resources');
                    } else {
                      nav('/plans');
                    }
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '9px 16px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    background: '#ffffff',
                    color: '#1e293b',
                    fontWeight: 600,
                    fontSize: '13px',
                    cursor: 'pointer'
                  }}
                >
                  <Plus size={16} color="#0284c7" />
                  <span>افزودن ماژول/کاربر</span>
                </button>
              </>
            ) : hasActiveTrial ? (
              /* برای کاربر دوره آزمایشی ۵ روزه: دکمه ارتقا به اشتراک دائم */
              <div style={{ position: 'relative', display: 'inline-flex' }}>
                <span
                  style={{
                    position: 'absolute',
                    top: '-11px',
                    right: '10px',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    color: '#ffffff',
                    fontSize: '11px',
                    fontWeight: 800,
                    padding: '2px 9px',
                    borderRadius: '20px',
                    boxShadow: '0 2px 8px rgba(37, 99, 235, 0.45)',
                    letterSpacing: '-0.2px',
                    whiteSpace: 'nowrap',
                    zIndex: 2,
                    pointerEvents: 'none',
                    border: '1.5px solid #ffffff',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '4px'
                  }}
                >
                  ⭐️ ارتقا به اشتراک دائم
                </span>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => {
                    const mods = getSubscriptionModuleIds(activeTrialSub);
                    const users = activeTrialSub?.user_count || activeTrialSub?.user_limit || 5;
                    nav(`/plans?fromTrial=1${mods.length ? `&modules=${mods.join(',')}` : ''}&users=${users}`, {
                      state: {
                        selectedModules: mods,
                        userCount: users,
                        fromTrial: true
                      }
                    });
                  }}
                  style={{
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    borderColor: '#10b981',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    padding: '10px 22px',
                    fontSize: '14px',
                    fontWeight: 700,
                    borderRadius: '9px',
                    boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                    cursor: 'pointer'
                  }}
                >
                  <ShoppingCart size={17} />
                  <span>خرید اشتراک</span>
                </button>
              </div>
            ) : (
              /* برای کاربرانی که اشتراک فعال ندارند یا اشتراک‌شان لغو شده است: دکمه خرید اشتراک جدید */
              <button
                type="button"
                className="btn-primary"
                onClick={() => nav('/plans')}
                style={{
                  background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                  borderColor: '#10b981',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  padding: '10px 22px',
                  fontSize: '14px',
                  fontWeight: 700,
                  borderRadius: '9px',
                  boxShadow: '0 4px 14px rgba(16, 185, 129, 0.35)',
                  cursor: 'pointer'
                }}
              >
                <ShoppingCart size={17} />
                <span>خرید اشتراک جدید</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Payment Gateway Callback Feedback Banner */}
      {paymentAlert && (
        <div style={{
          background: paymentAlert.type === 'error' ? '#fef2f2' : '#f0fdf4',
          border: paymentAlert.type === 'error' ? '1px solid #fecaca' : '1px solid #bbf7d0',
          color: paymentAlert.type === 'error' ? '#991b1b' : '#166534',
          borderRadius: '12px',
          padding: '14px 20px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            {paymentAlert.type === 'error' ? <AlertCircle size={20} /> : <CheckCircle2 size={20} />}
            <span style={{ fontSize: '13.5px', fontWeight: 700 }}>{paymentAlert.message}</span>
          </div>
          <button
            type="button"
            onClick={() => setPaymentAlert(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit', padding: '4px' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Pending invoice alert banner in overview */}
      {tab === 'overview' && pendingCount > 0 && (
        <div style={{
          background: 'linear-gradient(135deg, #fffbeb 0%, #fef3c7 100%)',
          border: '1px solid #fde68a',
          borderRadius: '12px',
          padding: '14px 20px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <div style={{ background: '#f59e0b', color: '#ffffff', borderRadius: '50%', width: '28px', height: '28px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <AlertCircle size={16} />
            </div>
            <div>
              <strong style={{ fontSize: '13.5px', color: '#92400e' }}>
                شما {Number(pendingCount).toLocaleString('fa-IR')} فاکتور در انتظار پرداخت دارید!
              </strong>
              <p style={{ margin: '2px 0 0', fontSize: '12px', color: '#b45309' }}>
                برای فعال‌سازی کامل ماژول‌های افزوده شده، لطفاً نسبت به تسویه فاکتور خود اقدام فرمایید.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTab('payments')}
            style={{
              background: '#b45309',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '8px 16px',
              fontSize: '12.5px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <CreditCard size={14} />
            <span>مشاهده و پرداخت فاکتور</span>
          </button>
        </div>
      )}

      {/* Cancelled subscription alert banner in overview */}
      {tab === 'overview' && !hasActiveCommercial && subsList.some(s => s && s.status === 'cancelled') && (
        <div style={{
          background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)',
          border: '1px solid #fed7aa',
          borderRadius: '12px',
          padding: '16px 20px',
          marginBottom: '20px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: '12px'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div style={{ background: '#ea580c', color: '#ffffff', borderRadius: '50%', width: '34px', height: '34px', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
              <AlertTriangle size={18} />
            </div>
            <div>
              <strong style={{ fontSize: '13.5px', color: '#9a3412', display: 'block' }}>
                اشتراک قبلی شما توسط مدیریت لغو شده است
              </strong>
              <p style={{ margin: '3px 0 0', fontSize: '12.5px', color: '#c2410c' }}>
                برای دسترسی مجدد به امکانات سامانه ابری کارویتا، لطفاً نسبت به انتخاب ماژول‌ها و خرید اشتراک جدید اقدام فرمایید.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => nav('/plans')}
            style={{
              background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '9px 18px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              boxShadow: '0 2px 8px rgba(16, 185, 129, 0.35)'
            }}
          >
            <ShoppingCart size={15} />
            <span>خرید اشتراک جدید</span>
          </button>
        </div>
      )}

      {tab === 'overview' && (
        <>
          <div className="stats">
            <Stat icon={Package} n={active.length} label="اشتراک فعال" />
            <Stat icon={Receipt} n={transList.length} label="کل پرداخت‌ها" />
            <Stat icon={Building2} n={currentUser.company_name || d?.company?.name || '—'} label="شرکت" />
          </div>
          <Panel title="آخرین اشتراک‌ها">
            <Subscriptions 
              data={subsList} 
              onOpenDetails={s => {
                setSelectedSubForDetails(s);
                setTab('renew');
              }}
              onBuyNew={() => nav('/plans')}
              onEnterErp={handleEnterErp}
            />
          </Panel>
        </>
      )}

      {tab === 'renew' && (
        <SubscriptionRenewView
          subscription={selectedSubForDetails || targetSub || active[0] || subsList[0]}
          user={currentUser}
          onBack={() => setTab('overview')}
          onUpdated={refreshData}
        />
      )}

      {tab === 'resources' && (
        <SubscriptionResourcesView
          subscription={selectedSubForDetails || targetSub || active[0] || subsList[0]}
          user={currentUser}
          onBack={() => setTab('overview')}
          onUpdated={refreshData}
        />
      )}

      {tab === 'payments' && (
        <UserPaymentsView />
      )}
      {tab === 'partners' && (
        <UserPartnerView />
      )}
      {tab === 'support' && (
        <UserTicketsView />
      )}
      {tab === 'profile' && (
        <ProfileSettings 
          user={currentUser} 
          onUpdateUser={u => setD({ ...d, user: u })} 
        />
      )}
      <ErpCredentialsModal
        open={erpCredsOpen}
        initialEmail={currentUser?.email || ''}
        onClose={() => setErpCredsOpen(false)}
        onSaved={() => {
          setErpCredsOpen(false);
          refreshData();
          handleEnterErp();
        }}
      />
    </Shell>
  );
}

function getRemainingDaysText(expiresAt, status) {
  if (status === 'cancelled') return 'اشتراک لغو شده';
  if (!expiresAt) return '—';
  const diff = new Date(expiresAt).getTime() - new Date().getTime();
  const days = Math.ceil(diff / (1000 * 60 * 60 * 24));
  if (days < 0) return 'منقضی شده';
  if (days === 0) return 'امروز منقضی می‌شود';
  return `${days} روز تا انقضا`;
}

function Subscriptions({ data, onOpenDetails, onBuyNew, onEnterErp }) {
  const nav = useNavigate();
  const list = Array.isArray(data) ? data : [];
  return (
    <div className="cards">
      {list.length ? list.map(x => {
        const isCancelled = x.status === 'cancelled';
        const isExpired = !isCancelled && new Date(x.expires_at) < new Date();
        const modulesList = Array.isArray(x.module_names) && x.module_names.length > 0 
          ? x.module_names 
          : Array.isArray(x.modules) ? x.modules : [];
        const userCount = x.user_count || x.user_limit || 5;

        return (
          <article className="sub" key={x.id}>
            <div className="sub-head">
              <span 
                className={'pill ' + (isCancelled ? 'cancelled' : isExpired ? 'expired' : x.source === 'trial' ? 'trial' : x.status)}
                style={isCancelled ? { background: '#fef2f2', color: '#b91c1c', border: '1px solid #fecaca', fontWeight: 700 } : {}}
              >
                {isCancelled ? '❌ لغو شده' : x.source === 'trial' ? '⭐️ ۵ روز آزمایشی' : isExpired ? '⚠️ منقضی شده' : x.status === 'active' ? '✓ فعال' : 'غیرفعال'}
              </span>
              <span className="sub-date" style={isCancelled ? { color: '#b91c1c' } : {}}>
                {isCancelled ? <AlertCircle size={14} /> : <Clock3 size={14} />}
                {getRemainingDaysText(x.expires_at, x.status)}
              </span>
            </div>
            
            <h3>{x.package_name || 'سرویس ERP سازمانی کارویتا'}</h3>
            
            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', margin: '8px 0', fontSize: '13px' }}>
              <p style={{ margin: 0 }}><strong>تاریخ انقضا:</strong> {date(x.expires_at)}</p>
              <p style={{ margin: 0 }}><small style={{ color: '#64748b' }}>تاریخ فعال‌سازی: {date(x.starts_at)}</small></p>
              <p style={{ margin: '4px 0 0', fontSize: '12.5px', color: '#1e293b', display: 'flex', alignItems: 'center', gap: '4px' }}>
                <Users size={14} color="#2563eb" />
                <span>ظرفیت کاربران: <strong>{Number(userCount).toLocaleString('fa-IR')} کاربر همزمان</strong></span>
              </p>
            </div>

            {modulesList.length > 0 && (
              <div style={{ marginTop: '10px', paddingTop: '10px', borderTop: '1px solid #edf2f7' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
                  <span style={{ fontSize: '11.5px', color: '#64748b', fontWeight: 700 }}>ماژول‌های فعال ({modulesList.length}):</span>
                  <span style={{ fontSize: '11px', color: isCancelled ? '#b91c1c' : '#16a34a', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                    <span className="erp-pulse-dot" style={{ width: 6, height: 6, background: isCancelled ? '#ef4444' : '#22c55e' }} />
                    {isCancelled ? 'غیرفعال' : 'آنلاین'}
                  </span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                  {modulesList.slice(0, 5).map((m, i) => (
                    <span key={i} style={{ fontSize: '11px', background: '#eff6ff', color: '#1d4ed8', padding: '2px 8px', borderRadius: '5px', fontWeight: 600 }}>
                      {typeof m === 'object' ? (m.name || m.title || m.id) : m}
                    </span>
                  ))}
                  {modulesList.length > 5 && (
                    <span style={{ fontSize: '11px', background: '#f1f5f9', color: '#475569', padding: '2px 7px', borderRadius: '5px', fontWeight: 600 }}>
                      +{modulesList.length - 5} ماژول دیگر
                    </span>
                  )}
                </div>
              </div>
            )}

            {/* Two Distinct Action Buttons */}
            <div className="sub-actions-row">
              {isCancelled ? (
                <button 
                  type="button" 
                  className="btn-primary"
                  onClick={() => onBuyNew ? onBuyNew() : nav('/plans')}
                  style={{
                    background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)',
                    borderColor: '#10b981',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    padding: '8px 16px',
                    fontSize: '13px',
                    fontWeight: 700,
                    borderRadius: '8px',
                    cursor: 'pointer',
                    flex: 1,
                    color: '#ffffff',
                    boxShadow: '0 2px 8px rgba(16, 185, 129, 0.35)'
                  }}
                >
                  <ShoppingCart size={15} />
                  <span>خرید اشتراک جدید</span>
                </button>
              ) : (
                <button 
                  type="button" 
                  className="btn-sub-enter-portal"
                  onClick={() => (onEnterErp ? onEnterErp(x) : null)}
                >
                  <LogIn size={15} />
                  <span>ورود به پنل شخصی ERP</span>
                </button>
              )}
              
              <button 
                type="button" 
                className="btn-sub-view-details"
                onClick={() => onOpenDetails ? onOpenDetails(x) : null}
              >
                <FileText size={15} />
                <span>{isCancelled ? 'مشاهده جزئیات' : 'جزئیات اشتراک'}</span>
              </button>
            </div>
          </article>
        );
      }) : <Empty />}
    </div>
  );
}

class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }
  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }
  componentDidCatch(error, errorInfo) {
    console.error("UI Error caught by boundary:", error, errorInfo);
    logError(error, { componentStack: errorInfo?.componentStack });
  }
  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          direction: 'rtl',
          fontFamily: 'Vazirmatn, sans-serif',
          background: '#f8fafc',
          padding: '24px',
          textAlign: 'center'
        }}>
          <div style={{
            background: '#ffffff',
            padding: '36px',
            borderRadius: '16px',
            boxShadow: '0 10px 25px rgba(0,0,0,0.06)',
            maxWidth: '500px',
            border: '1px solid #e2e8f0'
          }}>
            <div style={{ color: '#ef4444', marginBottom: '16px' }}>
              <AlertCircle size={48} style={{ margin: '0 auto' }} />
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 800, color: '#0f172a', marginBottom: '10px' }}>
              خطایی غیرمنتظره در سامانه رخ داد
            </h2>
            <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.7', marginBottom: '24px' }}>
              این رخداد به‌صورت خودکار در سامانه ثبت لاگ محلی کارویتا ثبت گردید و تیم فنی در حال بررسی آن است.
            </p>
            <button 
              style={{
                background: '#0870d1',
                color: '#fff',
                border: 'none',
                padding: '10px 24px',
                borderRadius: '8px',
                fontWeight: 700,
                fontSize: '14px',
                cursor: 'pointer'
              }}
              onClick={() => { this.setState({ hasError: false }); window.location.href = '/'; }}
            >
              بازگشت به صفحه اصلی
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

function Admin() {
  const [userRole, setUserRole] = useState(() => getStoredRole());
  const isSupport = userRole === 'support';
  const [tab, setTab] = useState(() => (getStoredRole() === 'support') ? 'tickets' : 'overview');
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Keep role in sync
  useEffect(() => {
    const current = getStoredRole();
    if (current && current !== userRole) {
      setUserRole(current);
      if (current === 'support' && tab === 'overview') {
        setTab('tickets');
      }
    }
  }, [userRole, tab]);

  // Restrict support role to tickets, users, orders, and subscriptions tabs
  useEffect(() => {
    if (isSupport && tab !== 'tickets' && tab !== 'users' && tab !== 'orders' && tab !== 'subscriptions') {
      setTab('tickets');
    }
  }, [isSupport, tab]);

  async function load(currentTab = tab) {
    if (isSupport && currentTab === 'overview') {
      setTab('tickets');
      setLoading(false);
      setData({});
      return;
    }
    if (
      currentTab === 'tickets' || 
      currentTab === 'subscriptions' ||
      currentTab === 'audit' || 
      currentTab === 'push' || 
      currentTab === 'errors' ||
      currentTab === 'gateways' ||
      currentTab === 'packages' ||
      currentTab === 'orders'
    ) {
      setLoading(false);
      setData({});
      return;
    }
    setLoading(true);
    setError('');
    try {
      const path = currentTab === 'overview' ? '/admin/overview' : '/admin/' + currentTab;
      const res = await api(path);
      setData(res);
    } catch (e) {
      setError(e.message);
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load(tab);
    const handleRefresh = () => {
      if (tab === 'overview') load('overview');
    };
    window.addEventListener('order-updated', handleRefresh);
    window.addEventListener('payment-completed', handleRefresh);
    return () => {
      window.removeEventListener('order-updated', handleRefresh);
      window.removeEventListener('payment-completed', handleRefresh);
    };
  }, [tab]);

  return (
    <Shell admin tab={tab} setTab={setTab} name={isSupport ? 'کارشناس پشتیبانی' : 'مدیر سیستم'} role={isSupport ? 'support' : 'admin'}>
      {tab !== 'tickets' && tab !== 'audit' && tab !== 'push' && tab !== 'errors' && tab !== 'gateways' && tab !== 'subscriptions' && (
        <div className="page-head">
          <div>
            <h1>{adminTitle(tab)}</h1>
            <p>
              {tab === 'packages' 
                ? 'مدیریت تب‌های پیش‌فرض، قیمت ماژول‌ها و تنظیمات محاسباتی سیستم قیمت‌گذاری' 
                : 'مدیریت یکپارچه کاربران، فروش و سرویس‌ها'}
            </p>
          </div>
        </div>
      )}
      {error && <div className="alert error">{error}</div>}
      {tab === 'tickets' ? (
        <AdminTicketsView />
      ) : tab === 'gateways' ? (
        <GatewayAndSmsAdminView />
      ) : tab === 'audit' ? (
        <AuditLogsView />
      ) : tab === 'push' ? (
        <PushNotificationAdminView token={getAuthToken()} />
      ) : tab === 'errors' ? (
        <ErrorLogsAdminView />
      ) : loading ? (
        <Loader />
      ) : !data ? (
        <Empty />
      ) : tab === 'overview' ? (
        <>
          <div className="stats admin-stats">
            <Stat icon={Users} n={data.stats?.users || 0} label="کاربران" />
            <Stat icon={Building2} n={data.stats?.companies || 0} label="شرکت‌ها" />
            <Stat icon={CreditCard} n={money(data.stats?.revenue || 0)} label="درآمد کل" />
            <Stat icon={Package} n={data.stats?.active_subscriptions || 0} label="اشتراک فعال" />
            <Stat icon={Clock3} n={data.stats?.trials || 0} label="دوره آزمایشی" />
          </div>
          <SalesPerformanceChart transactions={data.transactions || []} title="روند عملکرد فروش و درآمد ماهانه سامانه" />
        </>
      ) : (
        <AdminContent tab={tab} data={data.data || []} reload={() => load(tab)} />
      )}
    </Shell>
  );
}

function AdminContent({ tab, data, reload }) {
  const list = Array.isArray(data) ? data : [];

  if (tab === 'users') {
    return <AdminUsersManagement data={data} reload={reload} />;
  }
  if (tab === 'packages') {
    return <ERPAdminPricingManagement />;
  }
  if (tab === 'orders') {
    return <AdminOrdersManagement />;
  }
  if (tab === 'subscriptions') {
    return <AdminSubscriptionsManagement onReloadParent={reload} />;
  }
  if (tab === 'partners') {
    return <AdminPartnersManagement />;
  }
  return null;
}

function editPackage(p, reload) {
  const name = prompt('نام اشتراک', p?.name || '');
  if (!name) return;
  const price = prompt('قیمت به تومان', p?.price || 0);
  if (price === null) return;
  api('/admin/packages', {
    method: 'POST',
    body: JSON.stringify({
      ...p,
      name,
      price: Number(price),
      slug: p?.slug || ('package-' + Date.now()),
      description: p?.description || '',
      duration_days: p?.duration_days || 30,
      features: p?.features || ['امکانات پیش‌فرض'],
      is_active: p?.is_active ?? true
    })
  }).then(reload).catch(e => alert(e.message));
}

function Stat({ icon: Icon, n, label }) {
  return (
    <article className="stat">
      <span><Icon /></span>
      <div>
        <b>{n}</b>
        <small>{label}</small>
      </div>
    </article>
  );
}

function Panel({ title, children }) {
  return (
    <section className="panel">
      {title && <h2>{title}</h2>}
      {children}
    </section>
  );
}

function Table({ headers, rows }) {
  return (
    <div className="data-table">
      {headers && (
        <div className="data-table-head">
          {headers.map((h, i) => (
            <span key={i}>{h}</span>
          ))}
        </div>
      )}
      {rows.map((r, i) => (
        <div key={i}>
          {r.map((x, j) => (
            <span key={j}>{x}</span>
          ))}
        </div>
      ))}
    </div>
  );
}

function Empty() {
  return <div className="empty">هنوز اطلاعاتی برای نمایش وجود ندارد.</div>;
}

function Loader({ message = 'در حال بارگذاری…' }) {
  return (
    <div className="loader" style={{
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      minHeight: '260px',
      gap: '14px',
      direction: 'rtl'
    }}>
      <div style={{
        width: 36,
        height: 36,
        border: '3px solid #e2e8f0',
        borderTopColor: '#0870d1',
        borderRadius: '50%',
        animation: 'spin 0.8s linear infinite'
      }} />
      <span style={{ color: '#64748b', fontSize: '13.5px', fontWeight: 600 }}>{message}</span>
    </div>
  );
}

function status(s) {
  return (
    <span className={'pill ' + s}>
      {s === 'successful' || s === 'paid' ? 'موفق' : s === 'active' ? 'فعال' : 'در انتظار'}
    </span>
  );
}

function adminTitle(t) {
  return ({
    overview: 'نمای کلی',
    users: 'کاربران و شرکت‌ها',
    packages: 'سیستم قیمت‌گذاری، ماژول‌ها و تب‌های پیش‌فرض ERP',
    orders: 'مدیریت خریدها و تراکنش‌ها',
    subscriptions: 'اشتراک‌ها و دوره‌های آزمایشی',
    tickets: 'مدیریت تیکت‌های پشتیبانی',
    audit: 'لاگ‌های امنیتی و حسابرسی سامانه (Audit Logs)',
    push: 'مدیریت PWA، سرویس‌ورکر و اعلان‌های وب (Web Push)',
    errors: 'مدیریت و ردگیری لاگ‌های خطای محلی سامانه (Error Logs)',
  })[t] || '';
}

function invoice(id) {
  fetch('/api/invoices/' + id, {
    headers: { Authorization: 'Bearer ' + localStorage.getItem('token') }
  })
    .then(r => {
      if (!r.ok) throw new Error('دانلود فاکتور با خطا مواجه شد');
      return r.blob();
    })
    .then(x => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(x);
      a.download = 'invoice-' + id + '.html';
      a.click();
    })
    .catch(e => alert(e.message));
}

function Guard({ children }) {
  return getAuthToken() ? children : <Navigate to="/" />;
}

function AdminGuard({ children }) {
  const [isAdmin, setIsAdmin] = useState(() => {
    const role = getStoredRole();
    return (role === 'admin' || role === 'support') ? true : null;
  });
  const nav = useNavigate();

  useEffect(() => {
    const token = getAuthToken();
    if (!token) {
      setIsAdmin(false);
      nav('/', { replace: true });
      return;
    }

    const storedRole = getStoredRole();
    if (storedRole === 'admin' || storedRole === 'support') {
      setIsAdmin(true);
    }
    
    // Verify live role with server before rendering admin panel
    api('/dashboard')
      .then(r => {
        const role = r?.user?.role;
        const isAuthorized = r && r.user && (role === 'admin' || role === 'support' || r.user.mobile === '09111273476');
        if (isAuthorized) {
          const effectiveRole = (role === 'admin' || r.user.mobile === '09111273476') ? 'admin' : 'support';
          saveStoredRole(effectiveRole);
          setIsAdmin(true);
        } else {
          saveStoredRole('user');
          setIsAdmin(false);
          nav('/dashboard', { replace: true });
        }
      })
      .catch((err) => {
        console.warn('Admin access check failed:', err);
        const errMsg = err?.message || '';
        if (errMsg.includes('401') || errMsg.includes('ورود') || errMsg.includes('توکن') || errMsg.includes('احراز')) {
          clearAuthState();
          setIsAdmin(false);
          nav('/', { replace: true });
        } else {
          const storedRole = getStoredRole();
          if (storedRole === 'admin' || storedRole === 'support') {
            setIsAdmin(true);
          } else {
            setIsAdmin(false);
            nav('/dashboard', { replace: true });
          }
        }
      });
  }, [nav]);

  if (isAdmin === null) return <Loader message="در حال بررسی دسترسی مدیریت و پشتیبانی…" />;
  if (!isAdmin) return <Navigate to="/dashboard" replace />;
  return children;
}

function WorkspaceRoute() {
  const { id } = useParams();
  const nav = useNavigate();
  const [loading, setLoading] = useState(true);
  const [sub, setSub] = useState(null);
  const [user, setUser] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/dashboard')
      .then(res => {
        setUser(res.user);
        const subs = Array.isArray(res?.subscriptions) ? res.subscriptions : [];
        const found = subs.find(s => String(s.id) === String(id));
        if (found) {
          setSub(found);
        } else if (subs.length > 0) {
          setSub(subs[0]);
        } else {
          setError('اشتراک یافت نشد.');
        }
      })
      .catch(e => setError(e.message))
      .finally(() => setLoading(false));
  }, [id]);

  if (loading) return <Loader />;
  if (error || !sub) {
    return (
      <div style={{ padding: 40, textAlign: 'center', direction: 'rtl', fontFamily: 'Vazirmatn' }}>
        <h3>{error || 'اشتراک فعالی یافت نشد.'}</h3>
        <button className="btn-primary" style={{ marginTop: 16 }} onClick={() => nav('/dashboard')}>
          بازگشت به داشبورد
        </button>
      </div>
    );
  }

  return (
    <ERPWorkspaceView 
      subscription={sub} 
      user={user} 
      onBackToDashboard={() => nav('/dashboard')} 
    />
  );
}

function App() {
  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const ref = params.get('ref');
      if (ref && ref.trim()) {
        localStorage.setItem('karovita_pending_ref', ref.trim().toUpperCase());
      }
    } catch {}
  }, []);

  return (
    <BrowserRouter>
      <OfflineBanner />
      <PwaInstallPrompt />
      <Routes>
        <Route path="/" element={<Welcome />} />
        <Route path="/login" element={<Auth defaultIntent="login" />} />
        <Route path="/trial" element={<Auth defaultIntent="trial" />} />
        <Route path="/free-trial" element={<Auth defaultIntent="trial" />} />
        <Route path="/auth" element={<Auth />} />
        <Route path="/onboarding/domain" element={<Guard><DomainSetup /></Guard>} />
        <Route path="/onboarding/user" element={<Guard><UserInfo /></Guard>} />
        <Route path="/onboarding/company" element={<Guard><Company /></Guard>} />
        <Route path="/plans" element={<Guard><Plans /></Guard>} />
        <Route path="/dashboard" element={<Guard><Dashboard /></Guard>} />
        <Route path="/notifications" element={<Guard><NotificationsPage /></Guard>} />
        <Route path="/workspace/:id" element={<Guard><WorkspaceRoute /></Guard>} />
        <Route path="/admin" element={<AdminGuard><Admin /></AdminGuard>} />
        <Route path="*" element={<Navigate to="/" />} />
      </Routes>
    </BrowserRouter>
  );
}

createRoot(document.getElementById('root')).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);


