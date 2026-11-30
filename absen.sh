#!/usr/bin/env bash
# Dipanggil dari shortcut desktop: jalan dari folder proyek, jendela tetap terbuka sampai Enter.
cd "$(dirname "$(readlink -f "$0")")" || exit 1
node --env-file-if-exists=.env presensi.mjs
status=$?
echo
read -rp "Tekan Enter untuk menutup..."
exit "$status"
