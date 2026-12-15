import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Bell, CheckCheck, Inbox } from 'lucide-react';
import { api } from '../../services/api';

const faNum = (n) => {
  try {
    return Number(n || 0).toLocaleString('fa-IR');
  } catch {
    return String(n || 0);
  }
};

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
  try {
    return new Date(iso).toLocaleDateString('fa-IR');
  } catch {
    return '';
  }
}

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
  const base = link.trim().split('?')[0].replace(/\/+$/, '') || '/';
  if (SAFE_LINK_MAP[base]) return SAFE_LINK_MAP[base];
  if (base.startsWith('/admin')) return base;
  if (base.startsWith('/workspace/')) return link.trim();
  return null;
}

export function NotificationBell() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState([]);
  const [unread, setUnread] = useState(0);
  const [loading, setLoading] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const closeTimer = useRef(null);

  const loadBadge = useCallback(async () => {
    try {
      const res = await api('/notifications/badge');
      setUnread(Number(res?.unread_count || 0));
    } catch {
      // شمارنده نباید چیزی را بشکند
    }
  }, []);

  const loadItems = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api('/notifications?limit=5&unread_first=1');
      setItems(Array.isArray(res?.items) ? res.items : []);
      setUnread(Number(res?.unread_count || 0));
    } catch {
      // در صورت خطا لیست خالی می‌ماند
    } finally {
      setLoading(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    loadBadge();
    const timer = setInterval(loadBadge, 60000);
    const onFocus = () => loadBadge();
    window.addEventListener('focus', onFocus);
    return () => {
      clearInterval(timer);
      window.removeEventListener('focus', onFocus);
      if (closeTimer.current) clearTimeout(closeTimer.current);
    };
  }, [loadBadge]);

  const openMenu = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    setOpen(true);
    loadItems();
  };

  const scheduleClose = () => {
    if (closeTimer.current) clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 180);
  };

  const goToAll = () => {
    setOpen(false);
    navigate('/notifications');
  };

  const handleItemClick = async (item) => {
    try {
      if (!item.read_at) {
        await api(`/notifications/${item.id}/read`, { method: 'POST' });
        setUnread(prev => Math.max(0, prev - 1));
        setItems(prev => prev.map(i => (i.id === item.id ? { ...i, read_at: new Date().toISOString() } : i)));
      }
    } catch {
      // اگر علامت‌گذاری ناموفق بود، مسیر مقصد باز هم باز می‌شود
    }
    setOpen(false);
    navigate(safeNotificationLink(item.link) || '/dashboard');
  };

  const markAllRead = async () => {
    try {
      await api('/notifications/read-all', { method: 'POST' });
      setItems(prev => prev.map(i => ({ ...i, read_at: i.read_at || new Date().toISOString() })));
      setUnread(0);
    } catch {
      // بی‌صدا
    }
  };

  const badgeText = unread > 99 ? '۹۹+' : faNum(unread);

  return (
    <div
      className="notif-bell-wrap"
      onMouseEnter={openMenu}
      onMouseLeave={scheduleClose}
    >
      <button
        type="button"
        id="btnHeaderNotifications"
        className="notif-bell-btn"
        onClick={goToAll}
        aria-label="اعلان‌ها"
        aria-haspopup="true"
        aria-expanded={open}
        title="اعلان‌ها"
      >
        <Bell size={18} />
        <span className="notif-bell-label">اعلان‌ها</span>
        {unread > 0 && <span className="notif-bell-badge">{badgeText}</span>}
      </button>

      {open && (
        <div className="notif-dropdown" role="menu" aria-label="اعلان‌های اخیر">
          <div className="notif-dd-head">
            <b>اعلان‌های اخیر</b>
            {unread > 0 && (
              <button type="button" className="notif-dd-markall" onClick={markAllRead}>
                <CheckCheck size={14} />
                خواندن همه
              </button>
            )}
          </div>

          <div className="notif-dd-list">
            {loading && !loaded && <div className="notif-dd-empty">در حال بارگذاری…</div>}
            {loaded && items.length === 0 && (
              <div className="notif-dd-empty">
                <Inbox size={22} />
                <span>هیچ اعلانی ندارید</span>
              </div>
            )}
            {items.map(item => (
              <button
                type="button"
                key={item.id}
                className={`notif-dd-item ${item.read_at ? '' : 'unread'} priority-${item.priority || 'normal'}`}
                onClick={() => handleItemClick(item)}
                role="menuitem"
              >
                <span className="notif-dd-dot" aria-hidden="true" />
                <span className="notif-dd-body">
                  <span className="notif-dd-title">{item.title}</span>
                  {item.body && <span className="notif-dd-text">{item.body}</span>}
                  <span className="notif-dd-time">{relativeTime(item.created_at)}</span>
                </span>
              </button>
            ))}
          </div>

          <button type="button" className="notif-dd-foot" onClick={goToAll}>
            مشاهده همه اعلان‌ها
          </button>
        </div>
      )}
    </div>
  );
}

export default NotificationBell;