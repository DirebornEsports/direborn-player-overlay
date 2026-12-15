# Overlay player Direborn

Overlay OBS untuk player yang live sendiri. Buka `/`, isi data, copy link tiap scene ke OBS. Tanpa login, tanpa database: data player ada di link-nya.

- `scene.html`: `?s=start|chat|cam|end` (desain dari `direborn-broadcast/public/scenes.html` dan `cam.html`)
- `stinger.html`, `assets/stinger-direborn*`: stinger Direborn
- `api/chat.js`: live chat YouTube. Butuh `YT_API_KEY` (YouTube Data API v3) di Vercel → Settings → Environment Variables. Satu kunci cukup untuk semua channel; `YT_API_KEY_1` sampai `YT_API_KEY_10` (opsional) = kunci sendiri untuk preset itu
- `saweria/`: HTML + CSS alert Saweria (format resmi: https://saweria.co/docs/custom-overlays)

Lokal: `npm run dev`. Tes: `npm test` (butuh Playwright, gambar masuk `test-out/`).
