# KaroVitaPrice — Workflow تیمی

## شاخه‌ها
- `main` → **فقط بروزرسانی‌های تاییدشده** (production-ready)

## مراحل کار (برای هر اعضای تیم)
1. برش `feature/xyz` از `main`
2. کد بنویس، `npm run build` بزن، تست کن
3. Pull Request → Code Review → Merge به `main`

## CI (اتوماتیک)
- هر Push/PR به `main` → GitHub Actions: `npm ci` + `npm run build` + آپلود `dist/` به artifact
- artifacts ۷ روز نگه‌داری می‌شن

## Deploy (نیمه‌خودکار)
1. بعد از merge به `main` (یا هر وقت خواستی):
   - به من (agent) بگو: **«دیپلوی کن»**
2. من روی سرور `karovita-server` می‌زنم:
   ```bash
   /opt/karovitaprice/deploy.sh
   ```
   (pull → build → restart → health-check)

## سرویس‌ها روی سرور
- systemd: `karovitaprice` (port 3000) → `/opt/karovitaprice/ops/karovitaprice.service`
- Caddy (TLS auto): `app.karovita.ir` → `/opt/karovitaprice/ops/Caddyfile`

## دیتا/فایل‌های تولیدی
**ربودن-data در git** (`.gitignore`):
- `data/db.json`، `data/*.json`، `data/*.bak`، `data/vapid.json`
- این‌ها روی سرور زنده‌اند، در git نیستند → تداخل deploy پیش نمی‌آید

## Backups پیش از deploy
- `data/db.json` قبل از هر deploy بکاپ می‌شود: `data/db.json.deploy_YYYYMMDD_HHMMSS.bak`

## دستورات مفید روی سرور
```bash
# وضعیت
systemctl status karovitaprice
journalctl -u karovitaprice -f

# تست دستی build
cd /opt/karovitaprice && npm run build

# health check
curl https://app.karovita.ir/api/ping
curl https://app.karovita.ir/api/health
```

## راهنمای اضافه‌کردن Deploy Key (برای push از سرور)
Settings → Deploy keys → Add deploy key
- Title: `karovita-server`
- Key: (public key زیر)
- **Allow write access** ✅
```
ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIL4/vzcdXiNriRL6Kf0an63L7N/rrNWv338budU3frPX karovita-server-deploy-key
```
