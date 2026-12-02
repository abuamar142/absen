# absen

Presensi otomatis Pusaka Kemenag tanpa browser. Murni `fetch` Node.js, tanpa dependency.

## Alur

1. Pilih aksi dari jam WIB (jam laptop tidak berpengaruh, zona selalu `Asia/Jakarta`):
   - 06:00–07:00 → masuk
   - 15:30–18:00 → pulang
   - di luar itu → cetak `di luar jam presensi`, berhenti tanpa request apa pun.
2. Ambil sesi aktif dari `session.json`; kalau kosong/kedaluwarsa, login ke NextAuth
   (`/api/auth/csrf` → `/api/auth/callback/credentials`).
3. `GET pusaka-auth.kemenag.go.id/presensi/api/riwayat-presensi` dengan token Bearer, lalu
   cek baris hari ini:
   - masuk: `jam_msk` sudah terisi → cetak `Anda sudah absen masuk`, selesai; belum →
     `POST post-presensi` (`presence_action: "in"`, koordinat dari `.env`).
   - pulang: `jam_msk` kosong → error (tidak ada POST); `jam_plg` sudah terisi → cetak
     `Anda sudah absen pulang`, selesai; belum → `POST post-presensi` (`presence_action: "out"`).
4. Logout (`/api/auth/signout`), verifikasi sesi kosong, hapus `session.json`.

## Setup

Tanpa `npm install` — cukup Node.js 22.9+.

```bash
make setup         # buat .env dari .env.example dan cek Node.js
$EDITOR .env       # isi username, password, latitude, longitude
```

`make setup` idempotent: `.env` yang sudah ada tidak ditimpa.

`PUSAKA_LATITUDE`/`PUSAKA_LONGITUDE` wajib: koordinat lokasi kantor/satker (misal dari
Google Maps, klik kanan → salin koordinat). Nilai ini yang dikirim sebagai
`user_latitude`/`user_longitude`, karena tanpa browser tidak ada geolocation perangkat.

## Jalan

```bash
./absen.sh         # Linux/Mint, untuk shortcut: jendela tetap terbuka sampai Enter
make run           # Linux/Mint, sama tanpa jeda di akhir
absen.bat          # Windows, untuk shortcut: jendela tetap terbuka sampai Enter
```

Shortcut Linux Mint: klik kanan desktop → *Create a new launcher here*, Command
`/path/ke/absen/absen.sh`, centang *Launch in Terminal*.

Windows:

1. Pasang Node.js 22.9+ dari <https://nodejs.org> (pilih LTS), lalu cek di cmd: `node -v`.
2. Clone repo atau unduh ZIP dan ekstrak, lalu buka foldernya.
3. Salin `.env.example` menjadi `.env`, isi username, password, latitude, longitude.
4. Klik dua kali `absen.bat`.

Shortcut Windows: klik kanan `absen.bat` → *Show more options* → *Send to* → *Desktop
(create shortcut)*. Atau klik kanan desktop → *New* → *Shortcut*, lalu pilih `absen.bat`.
Klik kanan shortcut → *Pin to Start* kalau mau sekali klik dari Start.

Sekali jalan: satu cek sesi, satu ambil riwayat, satu POST presensi (hanya jika belum
absen), lalu logout setelah POST berhasil. Tidak ada retry/loop. Diklik dua kali pun aman:
klik kedua berhenti di `Anda sudah absen …`.

## Catatan

- `session.json` menyimpan cookie sesi NextAuth; selama masih berlaku, login dilewati.
  File ini dihapus setiap kali logout.
- Verifikasi wajah tidak ada di jalur ini; server tetap bisa menolak presensi (mis. lokasi
  di luar radius) dan pesannya dicetak apa adanya.
