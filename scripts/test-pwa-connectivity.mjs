// Standalone connectivity-check harness for src/services/pwa.js
// Reproduces the reported bug: navigator.onLine stuck false while the server answers.
// Run with: node scripts/test-pwa-connectivity.mjs
import { copyFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(root, 'src/services/pwa.js');
const TMP = join(root, '.pwa-probe-copy.mjs');
copyFileSync(SRC, TMP);

// ---- شبیه‌سازی محیط مرورگر ----
Object.defineProperty(globalThis, 'navigator', {
  value: { onLine: false },
  configurable: true,
});

const listeners = {};
globalThis.window = globalThis;
globalThis.window.addEventListener = (name, fn) => {
  (listeners[name] = listeners[name] || []).push(fn);
};
globalThis.window.dispatchEvent = (name) => {
  (listeners[name] || []).forEach((fn) => fn());
};
globalThis.window.atob = (s) => Buffer.from(s, 'base64').toString('binary');

let mode = 'ok';
globalThis.fetch = async () => {
  if (mode === 'fail') throw new TypeError('Failed to fetch');
  if (mode === 'sw-offline-503') {
    return new Response(JSON.stringify({ offline: true, message: 'x' }), {
      status: 503,
      headers: { 'Content-Type': 'application/json' },
    });
  }
  if (mode === 'sw-cached-200') {
    return new Response(JSON.stringify({ ok: true }), {
      status: 200,
      headers: { 'X-Karovita-Offline-Cache': 'true' },
    });
  }
  if (mode === 'server-500') return new Response('boom', { status: 500 });
  return new Response(JSON.stringify({ ok: true }), { status: 200 });
};

const pwa = await import(TMP);
rmSync(TMP, { force: true });

const events = [];
pwa.onNetworkStatusChange((status) => events.push(status));

let pass = 0;
let fail = 0;
const check = (name, got, want) => {
  const ok = got === want;
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}  ->  ${got}${ok ? '' : ' (expected ' + want + ')'}`);
};

// 1) گزارش پوریا: گوشی آفلاین می‌گوید ولی سرور جواب می‌دهد
check('initial state follows navigator.onLine', pwa.isOnline(), false);
mode = 'ok';
check('probe with live server => online (fixes stale false)', await pwa.probeConnectivity(), true);
check('isOnline() updated after probe', pwa.isOnline(), true);

// 2) اینترنت واقعاً قطع است
mode = 'fail';
check('fetch throws => offline', await pwa.probeConnectivity(), false);

// 3) سرویس‌ورکر پاسخ کش‌شده 200 می‌دهد (مثبت کاذب «سبز»)
mode = 'sw-cached-200';
check('service-worker cached 200 => offline', await pwa.probeConnectivity(), false);

// 4) سرویس‌ورکر 503 ساختگی آفلاین
mode = 'sw-offline-503';
check('service-worker 503 offline payload => offline', await pwa.probeConnectivity(), false);

// 5) سرور 500 می‌دهد: سرورِ ناسالم با اینترنتِ قطع یکی نیست
mode = 'server-500';
check('real HTTP 500 => online', await pwa.probeConnectivity(), true);

// 6) رویداد offline مرورگر باید اول تأیید شود نه کورکورانه اعمال
mode = 'fail';
const before = events.length;
globalThis.window.dispatchEvent('offline');
await new Promise((r) => setTimeout(r, 50));
check('spurious offline event while network is down => offline', pwa.isOnline(), false);
check('listener fired exactly once for that change', events.length - before, 1);

// 7) سرور برگشته؛ بدون رویداد مرورگر هم (بررسی دستی/تایمر) وضعیت درست می‌شود
mode = 'ok';
check('manual check finds server again => online', await pwa.probeConnectivity(), true);
check('isOnline() is true again', pwa.isOnline(), true);

// 8) listener فقط هنگام تغییر واقعی صدا زده شود (بدون تکرار متوالی)
const hasDuplicate = events.some((v, i) => i > 0 && events[i - 1] === v);
console.log(`\nlistener events: ${JSON.stringify(events)}`);
check('exactly 5 real transitions', events.length, 5);
check('no consecutive duplicate emissions', hasDuplicate, false);
console.log(`PASS=${pass} FAIL=${fail}`);
process.exit(fail === 0 ? 0 : 1);