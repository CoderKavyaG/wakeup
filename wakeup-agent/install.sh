#!/bin/bash
# Wakeup Companion Installation Script (macOS/Linux)
set -e

AGENT_DIR="$HOME/.wakeup-companion"
mkdir -p "$AGENT_DIR/certs"

echo "Downloading Wakeup Companion..."
BASE_URL="https://raw.githubusercontent.com/CoderKavyaG/wakeup/main/wakeup-agent"

for file in index.js identity.js gateway-client.js autostart.js; do
  curl -fsSL "$BASE_URL/$file" -o "$AGENT_DIR/$file"
done
curl -fsSL "$BASE_URL/certs/local.key" -o "$AGENT_DIR/certs/local.key"
curl -fsSL "$BASE_URL/certs/local.crt" -o "$AGENT_DIR/certs/local.crt"

cat <<EOF > "$AGENT_DIR/package.json"
{
  "name": "wakeup-companion",
  "version": "2.0.0",
  "main": "index.js",
  "dependencies": {
    "express": "^4.19.2",
    "ws": "^8.17.0"
  }
}
EOF

echo "Installing dependencies..."
cd "$AGENT_DIR"
npm install --omit=dev --no-audit --no-fund

echo "Starting Wakeup Companion and opening pairing..."
node "$AGENT_DIR/index.js" --pair
