#!/usr/bin/env bash
set -euo pipefail

cd /opt/karovitaprice

echo "[1/5] Backing up live data/db.json..."
cp -f data/db.json "data/db.json.deploy_$(date +%Y%m%d_%H%M%S).bak"

echo "[2/5] Pulling latest main..."
git pull --ff-only origin main

echo "[3/5] Installing dependencies..."
npm ci --no-audit --no-fund

echo "[4/5] Building frontend & server..."
npm run build

echo "[5/5] Restarting karovitaprice service..."
systemctl restart karovitaprice
sleep 2
systemctl is-active karovitaprice

echo "Health check:"
python3 -c "import urllib.request; print(urllib.request.urlopen('http://127.0.0.1:3000/api/ping', timeout=10).read().decode())"
