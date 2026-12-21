#!/usr/bin/env bash

# =============================================================================
# File: deploy/oracle/bootstrap-oracle-ubuntu.sh
# Purpose: Executable automation shell script (bootstrap-oracle-ubuntu.sh) for build, setup, or deployment.
# Defines keys including: DOMAIN, APP_DIR, SCRIPT_DIR.
# Contains environment/build/CI/deployment configuration rules without secrets.
# Part of the Squad War Next.js + Supabase + Cloudflare Worker stack.
# Update carefully and run project verification checks after editing.
# =============================================================================

set -euo pipefail

# One-time bootstrap script for Oracle Cloud Infrastructure (OCI) Ubuntu 22.04/24.04 (ARM64 or AMD64)
# Usage on Oracle VM:
#   sudo bash bootstrap-oracle-ubuntu.sh yourdomain.com

DOMAIN="${1:-_}"
APP_DIR="/opt/squad-war"

echo "1/5 Installing Docker, Nginx, Certbot & curl..."
apt-get update -y
apt-get install -y ca-certificates curl gnupg lsb-release nginx certbot python3-certbot-nginx rsync

if ! command -v docker >/dev/null 2>&1; then
  curl -fsSL https://get.docker.com | sh
fi
systemctl enable docker nginx
systemctl start docker nginx

echo "2/5 Opening ports 80 & 443 in OCI Ubuntu iptables/netfilter..."
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT || true
iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT || true
if command -v netfilter-persistent >/dev/null 2>&1; then
  netfilter-persistent save || true
fi

echo "3/5 Preparing $APP_DIR..."
mkdir -p "$APP_DIR"
chown -R "${SUDO_USER:-ubuntu}:${SUDO_USER:-ubuntu}" "$APP_DIR"

echo "4/5 Configuring Nginx site..."
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
sed "s/YOUR_DOMAIN/${DOMAIN}/g" "$SCRIPT_DIR/nginx-squadwar.conf" > /etc/nginx/sites-available/squadwar
ln -sf /etc/nginx/sites-available/squadwar /etc/nginx/sites-enabled/squadwar
rm -f /etc/nginx/sites-enabled/default
nginx -t && systemctl reload nginx

if [ "$DOMAIN" != "_" ]; then
  echo "Optional SSL step once DNS points to this Oracle IP:"
  echo "  sudo certbot --nginx -d $DOMAIN"
fi

echo "5/5 Bootstrap finished! Next: copy .env.production and run ./scripts/deploy-oracle.sh from your Mac."
