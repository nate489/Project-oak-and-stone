#!/bin/sh
cd "$(dirname "$0")/.." || exit 1
command -v node >/dev/null || { echo "Node.js is not installed. Get the LTS version from nodejs.org, then run this again."; read _; exit 1; }
node scripts/install.js uninstall
echo; echo "Press Return to close."; read _
