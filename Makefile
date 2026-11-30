NODE ?= node
ENV_FILE ?= .env
MIN_NODE := 22.9

.DEFAULT_GOAL := help
.PHONY: help setup run

help:
	@echo "make setup  — buat $(ENV_FILE) dari .env.example (bila belum ada) dan cek Node.js >= $(MIN_NODE)"
	@echo "make run    — presensi sekali; masuk/pulang dipilih dari jam WIB"

setup:
	@command -v $(NODE) >/dev/null 2>&1 || { echo "Node.js tidak ditemukan"; exit 1; }
	@$(NODE) -e 'const [major, minor] = process.versions.node.split(".").map(Number); if (major < 22 || (major === 22 && minor < 9)) { console.error("Butuh Node.js >= 22.9, sekarang " + process.versions.node); process.exit(1); }'
	@test -f $(ENV_FILE) || { cp .env.example $(ENV_FILE); echo "Dibuat $(ENV_FILE) dari .env.example — isi kredensial, latitude, longitude."; }
	@chmod +x absen.sh

run: setup
	@$(NODE) --env-file-if-exists=$(ENV_FILE) presensi.mjs
