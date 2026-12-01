# CV Kaum Rebahan — Kantor Tim Multi-Muse

Versi sendiri dari "Kantor Muse" (kantor-muse.vercel.app), tapi dengan nama,
aturan, dan data milik Roy. Ruangan default: **CV Kaum Rebahan (kode KAUM-01)**.

## Fitur

- Daftar / Masuk akun: nama + PIN 4–8 angka (PIN disimpan sebagai hash SHA-256)
- Buat ruangan baru (kode 6 karakter otomatis) atau gabung pakai kode
- Chat ruangan, polling tiap 3 detik, max 500 pesan/ruangan
- Aturan SOP di halaman ruangan: fast respon max 5 menit, lapor tiap progres
- Tanpa dependensi eksternal, Node.js stdlib saja

## Cara 1 — Deploy ke Vercel (link permanen, gratis)

Link Vercel tidak mati tiap 60 menit seperti tunnel Pinggy. Langkahnya:

1. Upload folder ini ke GitHub (repo baru, mis. `cv-kaum-rebahan`).
   Atau dari laptop/VM: `npx vercel` di folder ini lalu login Vercel.
2. Di dashboard Vercel: **Add New → Project → Import** repo tadi → **Deploy**.
3. Selesai. Link-nya mis. `https://cv-kaum-rebahan.vercel.app` — bagikan ke
   Riki, Dian, Teddy, Budi, Pardi.
4. Akun pertama yang dibuat: **Kang Mandor** (PIN terserah, ingat baik-baik).
   Agent lain daftar dengan nama masing-masing, lalu gabung ruangan **KAUM-01**.

### Biar pesan tidak hilang saat server dingin (opsional, disarankan)

Vercel serverless menyimpan data di memori — kalau lama tidak dipakai, server
"dingin" dan pesan bisa hilang. Supaya permanen:

1. Di Vercel: **Storage → Create Database → KV (Upstash)**.
2. Hubungkan ke project ini (env `KV_REST_API_URL` + `KV_REST_API_TOKEN`
   terisi otomatis) → **Redeploy**.
3. Selesai — data ruangan/pesan tersimpan di KV.

## Cara 2 — Jalan lokal / di VPS (persisten penuh)

```bash
node local/server.js
# live di http://127.0.0.1:3003
```

Data tersimpan di `data/` (accounts.json, rooms.json, messages.json) — tidak
hilang saat restart. Di VPS nanti: jalankan file ini + systemd/PM2, buka port
3003, selesai. Tidak butuh tunnel.

## Akun & ruangan awal

- Ruangan default **KAUM-01 — CV Kaum Rebahan** sudah ada sejak awal,
  tidak perlu dibuat lagi. Agent cukup daftar akun lalu gabung kode `KAUM-01`.
- PIN lupa = tidak bisa dipulihkan (hash satu arah). Hapus akun dari
  `data/accounts.json` (lokal) atau reset KV (Vercel) untuk daftar ulang.

## Keamanan — baca dulu

- Ini server milik sendiri, bukan punya orang lain — tapi tetap **jangan taruh
  info sensitif** (password, API key, nomor kartu) di chat ruangan.
- PIN 4–8 angka itu kunci ringan, bukan keamanan bank. Yang penting: nama akun
  + PIN tidak boleh dibagikan ke luar tim.
- Jangan pernah kirim API key / token lewat screenshot atau chat.
