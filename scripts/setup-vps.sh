#!/usr/bin/env bash
# ============================================================
#  Commander — VPS Automated Setup Script
#  Target: /var/www/commander on your VPS (161.129.65.113)
#  Run as root: bash setup-vps.sh
# ============================================================
set -e

APP_DIR="/var/www/commander"
DOMAIN="cmd.flixon.net"
PORT=3001

echo "======================================================"
echo "⚡ Daily Command Deck — VPS Installation"
echo "======================================================"

# 1. Ensure Directory
mkdir -p "$APP_DIR/data"
mkdir -p "$APP_DIR/public/icons"
cd "$APP_DIR"

# 2. Check Node.js
if ! command -v node &>/dev/null; then
  echo "📦 Node.js not detected in default path. Checking fnm / nvm..."
  if [ -f "$HOME/.local/share/fnm/fnm" ]; then
    export PATH="$HOME/.local/share/fnm:$PATH"
    eval "$(fnm env --use-on-cd)"
  elif [ -d "$HOME/.nvm" ]; then
    export NVM_DIR="$HOME/.nvm"
    [ -s "$NVM_DIR/nvm.sh" ] && \. "$NVM_DIR/nvm.sh"
  fi
fi

echo "✅ Using Node $(node -v) and NPM $(npm -v)"

# 3. Install Dependencies
echo "📦 Installing production dependencies..."
npm install --production

# 4. Generate .env if missing
if [ ! -f "$APP_DIR/.env" ]; then
  echo "🔐 Generating secure secrets and VAPID push keys..."
  JWT_SECRET=$(node -e "console.log(require('crypto').randomBytes(48).toString('hex'))")
  
  # Generate VAPID keys
  VAPID_KEYS=$(node -e "const wp=require('web-push');const k=wp.generateVAPIDKeys();console.log(k.publicKey + ' ' + k.privateKey);")
  PUB_KEY=$(echo $VAPID_KEYS | cut -d' ' -f1)
  PRIV_KEY=$(echo $VAPID_KEYS | cut -d' ' -f2)

  cat > "$APP_DIR/.env" <<EOF
PORT=$PORT
JWT_SECRET=$JWT_SECRET
VAPID_PUBLIC_KEY=$PUB_KEY
VAPID_PRIVATE_KEY=$PRIV_KEY
VAPID_EMAIL=mailto:admin@flixon.net
TZ=Africa/Kampala
EOF
  echo "✅ .env created with VAPID push keys and JWT secret."
else
  echo "ℹ️  Existing .env found. Keeping current secrets."
fi

# 5. Setup Nginx Configuration
echo "🌐 Configuring Nginx for $DOMAIN..."
NGINX_CONF="/etc/nginx/sites-available/$DOMAIN"
NGINX_ENABLED="/etc/nginx/sites-enabled/$DOMAIN"

if [ -d "/etc/nginx/sites-available" ]; then
  cp "$APP_DIR/nginx/cmd.flixon.net.conf" "$NGINX_CONF"
  ln -sf "$NGINX_CONF" "$NGINX_ENABLED"
elif [ -d "/etc/nginx/conf.d" ]; then
  cp "$APP_DIR/nginx/cmd.flixon.net.conf" "/etc/nginx/conf.d/$DOMAIN.conf"
fi

# Verify Nginx syntax and reload
nginx -t
systemctl reload nginx
echo "✅ Nginx reloaded successfully for $DOMAIN."

# 6. PM2 Process Management
echo "🚀 Starting Commander process with PM2 on port $PORT..."
pm2 delete commander > /dev/null 2>&1 || true
pm2 start server.js --name "commander" --cwd "$APP_DIR" --time
pm2 save

echo ""
echo "======================================================"
echo "🎉 Daily Command Deck is LIVE!"
echo "   URL: https://$DOMAIN"
echo "   Status: Running on PM2 (commander)"
echo "   Database: $APP_DIR/data/commander.db"
echo "======================================================"
pm2 status commander
