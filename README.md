# Utility Lab — Tactical Throw Trainer

Mini-game untuk **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 — Kategori 3 (Event Mini Game)**.
Deadline submit: 13 Jan 2027 02:00 WIB.

## Cara main
- Pilih **Smoke** (radius besar, maks 100 poin) atau **Flash** (radius kecil, maks 200 poin).
- Klik peta untuk melempar utility ke zona kuning yang menyala.
- Makin dekat ke tengah zona = makin banyak poin. Lemparan sempurna dapat bonus.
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
- `README.md` — file ini

## Verifikasi
- `node --check game.js` — cek sintaks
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
