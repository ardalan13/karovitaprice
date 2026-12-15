import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertOctagon,
  AlertTriangle,
  ArrowRight,
  BadgeCheck,
  Banknote,
  Bell,
  CheckCheck,
  CheckCircle2,
  Clock,
  CreditCard,
  Gauge,
  Inbox,
  Info,
  MessageSquare,
  PlayCircle,
  Server,
  ShieldX,
  Sparkles,
  Wallet,
  XCircle,
} from 'lucide-react';
import { api } from '../../services/api';

const PAGE_SIZE = 20;

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

const TYPE_META = {
  release_update: { label: 'آپدیت محصول', Icon: Sparkles },
  payment_pending: { label: 'پرداخت در انتظار', Icon: CreditCard },
  payment_success: { label: 'پرداخت موفق', Icon: CheckCircle2 },
  payment_failed: { label: 'پرداخت ناموفق', Icon: XCircle },
  trial_started: { label: 'شروع دوره آزمایشی', Icon: PlayCircle },
  trial_expiring: { label: 'پایان دوره آزمایشی', Icon: Clock },
  trial_expired: { label: 'اتمام دوره آزمایشی', Icon: Clock },
  subscription_expiring: { label: 'پایان اشتراک', Icon: AlertTriangle },
  subscription_expired: { label: 'اشتراک منقضی', Icon: AlertOctagon },
  usage_threshold: { label: 'مصرف سهمیه', Icon: Gauge },
  erp_ready: { label: 'دسترسی ERP', Icon: Server },
  ticket_reply: { label: 'پاسخ پشتیبانی', Icon: MessageSquare },
  system: { label: 'اطلاعیه سیستم', Icon: Info },
};

const TYPE_OPTIONS = Object.entries(TYPE_META).map(([value, meta]) => ({ value, label: meta.label }));

const PRIORITY_LABEL = {
  critical: 'بحرانی',
  high: 'مهم',
  normal: 'عادی',
};

/**
 * نگاشت امن لینک اعلان‌ها به مسیرهای واقعی پنل.
 * لینک‌هایی که روت ندارند (مثل /partner یا /payments) کاربر را به صفحه Welcome پرت می‌کردند
 * و حس «لاگ‌اوت شدن» می‌دادند. هر مسیر ناشناخته به داشبورد می‌رود، نه بیرون پنل.
 */
const SAFE_LINK_MAP = {
  '/partner': '/dashboard?tab=affiliate',
  '/affiliate': '/dashboard?tab=affiliate',
  '/panel/affiliate': '/dashboard?tab=affiliate',
  '/payments': '/dashboard',
  '/subscriptions': '/dashboard',
  '/tickets': '/dashboard',
  '/dashboard': '/dashboard',
  '/notifications': '/notifications',
};

function safeNotificationLink(link) {
  if (!link || typeof link !== 'string') return null;
  const clean = link.trim().split('#')[0];
  const base = clean.split('?')[0].replace(/\/+$/, '') || '/';
  if (SAFE_LINK_MAP[base]) {
    const [path, query] = SAFE_LINK_MAP[base].split('?');
    return query ? `${path}?${query}` : path;
  }
  if (base.startsWith('/admin')) return base;
  if (base.startsWith('/workspace/')) return clean;
  return null;
}

function fullDate(iso) {
  if (!iso) return '';
  try {
    return new Intl.DateTimeFormat('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
  } catch {
    return '';
  }
}

function relativeTime(iso) {
  if (!iso) return '';
  const diff = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diff)) return '';
  const minutes = Math.floor(diff / 60000);
  if (minutes < 1) return 'همین حالا';
  if (minutes < 60) return `${faNum(minutes)} دقیقه پیش`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${faNum(hours)} ساعت پیش`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${faNum(days)} روز پیش`;
  return fullDate(iso);
}

export function NotificationsPage() {
  const navigate = useNavigate();
  const [filter, setFilter] = useState('all');
  const [type, setType] = useState('all');
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState(null);

  const buildQuery = useCallback((offset) => {
    const params = new URLSearchParams();
    params.set('limit', String(PAGE_SIZE));
    params.set('offset', String(offset));
    if (filter === 'unread') params.set('unread', '1');
    if (type !== 'all') params.set('type', type);
    return `/notifications?${params.toString()}`;
  }, [filter, type]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api(buildQuery(0));
      setItems(Array.isArray(res?.items) ? res.items : []);
      setTotal(Number(res?.total || 0));
      setUnread(Number(res?.unread_count || 0));
    } catch (e) {
      setError('دریافت اعلان‌ها ناموفق بود. یک بار دیگر تلاش کنید.');
    } finally {
      setLoading(false);
    }
  }, [buildQuery]);

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = async () => {
    setLoadingMore(true);
    try {
      const res = await api(buildQuery(items.length));
      setItems(prev => [...prev, ...(Array.isArray(res?.items) ? res.items : [])]);
      setTotal(Number(res?.total || 0));
      setUnread(Number(res?.unread_count || 0));
    } catch {
      setError('دریافت اعلان‌های بیشتر ناموفق بود.');
    } finally {
      setLoadingMore(false);
    }
  };

  const markRead = async (item) => {
    if (item.read_at) return;
    try {
      await api(`/notifications/${item.id}/read`, { method: 'POST' });
      setItems(prev => prev.map(i => (i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i)));
      setUnread(prev => Math.max(0, prev - 1));
      if (filter === 'unread') {
        setItems(prev => prev.filter(i => i.id !== item.id));
        setTotal(prev => Math.max(0, prev - 1));
      }
    } catch {
      setError('علامت‌گذاری به‌عنوان خوانده‌شده ناموفق بود.');
    }
  };

  const markAll = async () => {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      const now = new Date().toISOString();
      if (filter === 'unread') {
        setItems([]);
        setTotal(0);
      } else {
        setItems(prev => prev.map(i => ({ ...i, read_at: i.read_at || now })));
      }
      setUnread(0);
    } catch {
      setError('علامت‌گذاری همه ناموفق بود.');
    }
  };

  const openItem = async (item) => {
    await markRead(item);
    const target = safeNotificationLink(item.link);
    navigate(target || '/dashboard');
  };

  const counters = useMemo(() => ({ shown: items.length, total, unread }), [items.length, total, unread]);

  return (
    <div className="notif-page">
      <header className="notif-page-head">
        <button type="button" className="notif-back-btn" onClick={() => navigate('/dashboard')}>
          <ArrowRight size={16} />
          <span>بازگشت به داشبورد</span>
        </button>

        <div className="notif-page-title">
          <span className="notif-page-icon">
            <Bell size={18} />
          </span>
          <div>
            <h1>اعلان‌ها</h1>
            <p>
              {counters.unread > 0
                ? `${faNum(counters.unread)} اعلان خوانده‌نشده از ${faNum(counters.total)} اعلان`
                : `همه اعلان‌ها خوانده شده‌اند (${faNum(counters.total)} اعلان)`}
            </p>
          </div>
        </div>

        <div className="notif-page-actions">
          <button type="button" className="btn-secondary" onClick={load} disabled={loading}>
            بروزرسانی
          </button>
          <button type="button" className="btn-primary" onClick={markAll} disabled={unread === 0}>
            <CheckCheck size={15} />
            <span>خواندن همه</span>
          </button>
        </div>
      </header>

      <div className="notif-page-filters">
        <div className="notif-seg">
          <button
            type="button"
            className={filter === 'all' ? 'active' : ''}
            onClick={() => setFilter('all')}
          >
            همه
          </button>
          <button
            type="button"
            className={filter === 'unread' ? 'active' : ''}
            onClick={() => setFilter('unread')}
          >
            خوانده‌نشده {unread > 0 ? `(${faNum(unread)})` : ''}
          </button>
        </div>

        <select
          className="notif-type-select"
          value={type}
          onChange={e => setType(e.target.value)}
          aria-label="فیلتر نوع اعلان"
        >
          <option value="all">همه انواع</option>
          {TYPE_OPTIONS.map(o => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
      </div>

      {error && <div className="notif-page-error">{error}</div>}

      <div className="notif-page-list">
        {loading && (
          <div className="notif-page-empty">در حال بارگذاری اعلان‌ها…</div>
        )}

        {!loading && items.length === 0 && (
          <div className="notif-page-empty">
            <Inbox size={26} />
            <b>اعلانی برای نمایش نیست</b>
            <span>با تغییر فیلترها یا پس از رویدادهای بعدی حساب، اعلان‌ها اینجا نمایش داده می‌شوند.</span>
          </div>
        )}

        {!loading && items.map(item => {
          const meta = TYPE_META[item.type] || { label: 'اطلاعیه', Icon: Info };
          const Icon = meta.Icon;
          return (
            <article
              key={item.id}
              className={`notif-card ${item.read_at ? 'read' : 'unread'} priority-${item.priority || 'normal'}`}
            >
              <div className="notif-card-icon">
                <Icon size={18} />
              </div>

              <div className="notif-card-main">
                <div className="notif-card-top">
                  <b>{item.title}</b>
                  <span className="notif-card-type">{meta.label}</span>
                </div>
                {item.body && <p>{item.body}</p>}
                <div className="notif-card-meta">
                  <span>{fullDate(item.created_at)}</span>
                  <span className="dot">•</span>
                  <span>{relativeTime(item.created_at)}</span>
                  {item.priority && item.priority !== 'normal' && (
                    <span className={`notif-prio prio-${item.priority}`}>{PRIORITY_LABEL[item.priority]}</span>
                  )}
                  {!item.read_at && <span className="notif-new">{faNum(unread)} خوانده‌نشده</span>}
                </div>
              </div>

              <div className="notif-card-actions">
                {!item.read_at && (
                  <button type="button" className="notif-mini-btn" onClick={() => markRead(item)}>
                    خوانده شد
                  </button>
                )}
                <button type="button" className="notif-mini-btn primary" onClick={() => openItem(item)}>
                  مشاهده
                </button>
              </div>
            </article>
          );
        })}
      </div>

      {!loading && items.length < total && (
        <div className="notif-page-more">
          <button type="button" className="btn-secondary" onClick={loadMore} disabled={loadingMore}>
            {loadingMore ? 'در حال بارگذاری…' : `نمایش ${faNum(Math.min(PAGE_SIZE, total - items.length))} اعلان بیشتر`}
          </button>
        </div>
      )}
    </div>
  );
}

export default NotificationsPage;