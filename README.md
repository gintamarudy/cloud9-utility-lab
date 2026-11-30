# Utility Lab — Tactical Throw Trainer

Mini-game untuk **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 — Kategori 3 (Event Mini Game)**.
Deadline submit: 13 Jan 2027 02:00 WIB.

## Cara main
- Pilih **Smoke** (radius besar, maks 100 poin) atau **Flash** (radius kecil, maks 200 poin).
- Klik peta untuk melempar utility ke zona kuning yang menyala.
- Makin dekat ke tengah zona = makin banyak poin. Lemparan sempurna dapat bonus
  (Smoke +25, Flash +50; tepat di tengah = 125 / 250 poin).
- Utility dikunci saat dilempar; mengganti pilihan saat terbang berlaku untuk lemparan berikutnya.
- 8 ronde per sesi, tiap ronde maks 8 detik. Satu sesi selesai jauh di bawah 3 menit.
- Skor tersimpan di leaderboard lokal (top 5, di perangkat ini saja — tanpa server/Wi-Fi).

## Cara menjalankan
Tanpa build step, tanpa dependensi:

```bash
python3 -m http.server 8000
# buka http://localhost:8000
```

atau buka `index.html` langsung di browser.

## Struktur file
- `index.html` — struktur halaman (start / play / score screen)
- `style.css` — tampilan
- `game.js` — semua logika game (map, ronde, skor, leaderboard, suara WebAudio)
- `tests/game.test.js` — tes otomatis logika game
- `tests/helpers/game-harness.js` — DOM/canvas stub, waktu dan target deterministik untuk Node
- `README.md` — file ini

## Verifikasi
### Tes otomatis (Node.js 18+)
Tanpa `npm install`, dependensi, atau server. Jalankan dari root repo:

```bash
node --check game.js
node --test tests/*.test.js
```

Suite memakai `node:test` dan menjalankan `game.js` asli dalam sandbox `node:vm`.
Input lewat handler tombol/canvas asli; hasil diperiksa lewat HUD, layar skor, dan
perintah gambar canvas. Clock, random, DOM, audio, dan storage diisolasi sehingga
tes tidak menunggu waktu nyata atau mengubah leaderboard pemain. Exit code nonzero
berarti tes gagal.

Cakupan: tepat 8 ronde, flight 450 ms / feedback 950 ms, timeout 8 detik (termasuk
klik sebelum callback timer), skor dan accuracy Smoke/Flash, batas perfect bonus
inklusif, falloff/rounding/clamping, streak, rata-rata accuracy, klik berulang,
pergantian utility saat terbang, radius efek, dan reset sesi. Radius visual bukan
batas skor: falloff Smoke 110 px, Flash 60 px; perfect masing-masing ≤20 / ≤12 px.

### Smoke test browser
Stub Node tidak memverifikasi layout atau suara WebAudio; gunakan self-test browser
untuk memeriksa integrasi DOM/canvas nyata:

- Buka `http://localhost:8000/?autotest=1` — self-test bawaan memainkan 2 sesi penuh
  (lemparan sempurna, lalu lemparan meleset + reset instan) dan menulis hasilnya ke
  `#autotest-result` dan `document.title`. Di headless Brave:
  `brave-browser --headless=new --disable-gpu --no-sandbox --virtual-time-budget=40000 --dump-dom "http://localhost:8000/?autotest=1"`

## Yang belum (tahap berikutnya)
- Pass JetBrains: buka proyek di Rider, iterasi dengan Junie, simpan bukti asli
  (`.idea`/`.junie`) — **hanya setelah kode trial tiba via email**. Tidak ada bukti palsu.
- Repo publik GitHub + hosting (GitHub Pages).
- Video demo YouTube ≤ 3 menit.
- Methodology write-up + Tooling Explanation untuk submission Devpost.

Semua aset orisinal (canvas/CSS/suara sintetis WebAudio). Tidak memakai konten Riot/VALORANT.
