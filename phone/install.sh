#!/data/data/com.termux/files/usr/bin/bash
# Installs or updates Grocery Compare in Termux.
set -e
echo "Installing Grocery Compare..."
pkg install -y python curl > /dev/null 2>&1 || { pkg update -y && pkg install -y python curl; }
BASE=https://raw.githubusercontent.com/wonkylemons/van-grocery-price/main/phone
mkdir -p ~/grocery/web
for f in grocery.py web/index.html web/app.js web/style.css; do
  curl -fsSL "$BASE/$f?$(date +%s)" -o ~/grocery/$f
done
touch ~/.bashrc
grep -q "alias grocery=" ~/.bashrc || echo "alias grocery='python ~/grocery/grocery.py'" >> ~/.bashrc
grep -q "alias grocery-update=" ~/.bashrc || echo "alias grocery-update='curl -fsSL $BASE/install.sh | bash'" >> ~/.bashrc
echo
echo "Done! Close Termux completely and open it again, then type:  grocery selftest"
