# KaroVitaPrice — پنل ابری کارویتا

سامانهٔ فروش و مدیریت سرویس ابری کارویتا: پنل مشتری (انتخاب پلن، پرداخت، فاکتور رسمی مالیاتی، تیکت، معرفی دوستان) و پنل ادمین.

## معماری

- **بک‌اند:** Node.js 22 + Express — `server.ts` با esbuild باندل می‌شود به `dist/server.cjs`
- **فرانت‌اند:** React 18 + Vite (`src/`)، PWA و Web Push، فونت Vazirmatn
- **داده:** فایل JSON روی سرور — `data/db.json` (در git نیست، زنده است)
- **احراز هویت:** OTP پیامکی (SMS.ir) + JWT با انقضای ۳۰ روزه (`server/routes.ts`)، رمزها با bcryptjs
- **امنیت:** `helmet` (`server/securityHeaders.ts`)، `express-rate-limit` با لیمیتر جدا برای OTP / تیکت / کوپن / ساخت سفارش (`server/rateLimiters.ts`)، CORS، لاگ ممیزی (`server/auditLogger.ts`)
- **پرداخت:** درگاه زیبال (`server/zibalService.ts`) — **فاکتور مالیاتی:** `server/taxInvoiceService.ts`
- **بخش ERP (Odoo 20):** استک جدا روی همان سرور؛ تنتنت مشتریان زیر `erp.karovita.ir` و `*.erp.karovita.ir`. تأمین خودکار تنتنت: `server/odooProvisioner.ts`

## اجرا (توسعه)

```bash
npm ci
npm run dev     # tsx watch server.ts + Vite
npm run build   # Vite build + esbuild → dist/
npm start       # node dist/server.cjs
```

## استقرار (production)

- سرور `karovita-server`، پوشهٔ `/opt/karovitaprice`
- systemd: `karovitaprice.service` → `node dist/server.cjs` روی پورت ۳۰۰۰
- Caddy با TLS خودکار: `app.karovita.ir` → `127.0.0.1:3000` (Odoo: `erp.karovita.ir` → `127.0.0.1:8069`)
- استقرار خودکار: `karovitaprice-autodeploy.timer` هر ۲ دقیقه `origin/main` را pull می‌کند و `deploy.sh` (pull → build → restart → health-check) را اجرا می‌کند
- CI: GitHub Actions روی هر push/PR به `main` → `npm ci` + `npm run build` + artifact (۷ روز)

## قواعد کار تیمی

- هیچ‌کس مستقیم روی `main` پوش نمی‌کند: شاخه → Pull Request → review و merge توسط مدیر پروژه
- `data/*.json` هرگز وارد git نمی‌شود (روی سرور زنده است)

## مستندات

- [DEPLOY.md](DEPLOY.md) — گردش کار تیمی، سرویس‌های سرور، دستورات مفید
- [PRODUCTION_DEPLOYMENT_CHECKLIST.md](PRODUCTION_DEPLOYMENT_CHECKLIST.md) — چک‌لیست استقرار، امنیت و بکاپ
- [SECURITY.md](SECURITY.md) — نکات امنیتی و نگهداری
