# Kebun Mentari — Game Berkebun

[![Kebun Mentari di make.fun](https://make.fun/badge/best-gardening-game-20261201-2200.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![Peringkat entri](https://make.fun/badge/best-gardening-game-20261201-2200/aizen99829/entry-best-gardening-game-20261201/rank.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![Hadiah entri](https://make.fun/badge/best-gardening-game-20261201-2200/aizen99829/entry-best-gardening-game-20261201/reward.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)

**Kebun Mentari** adalah game berkebun lengkap yang berjalan di browser desktop
dari file statisnya sendiri — tanpa network, tanpa file gambar atau suara
eksternal. Semua seni digambar dari kode (canvas) dan semua suara disintesis
lewat WebAudio. Entri ini dibuat untuk kompetisi make.fun
["Make the best gardening game"](https://make.fun/bounty/best-gardening-game-20261201-2200).

SPDX-License-Identifier: MIT

## Cara bermain

Buka `game/index.html` di Chrome desktop — game langsung bisa dimainkan,
tidak perlu server dan tidak perlu instalasi apa pun.

1. **Cangkul** petak rumput dengan perkakas Cangkul (tombol `1`).
2. **Pilih benih** dari Inventaris Benih di panel kiri, lalu **tanam** dengan
   perkakas Tanam Benih (tombol `2`) di petak yang sudah dicangkul.
3. **Siram** tanaman dengan Kaleng Penyiram (tombol `3`). Tanah basah berwarna
   lebih gelap dan tanaman tumbuh jauh lebih cepat.
4. Tunggu tanaman melewati tahapnya — benih, kecambah, berdaun, berbunga /
   berbuah — sampai **siap panen** (berkilau emas), lalu **panen** dengan
   perkakas Panen (tombol `4`).
5. **Jual** hasil panen dari Inventaris Panen untuk mendapatkan koin, lalu
   beli benih baru dan perluas kebunmu.

Kaleng penyiram hanya memuat 10 air — isi ulang gratis di **sumur** (klik
sumur di kanan kebun, tombol `R`, atau tombol "Isi Ulang Kaleng di Sumur").
Setiap aksi memakai energi harian (maksimal 20); tekan **Spasi** atau tombol
"Tidur" untuk lanjut ke hari berikutnya dan memulihkan energi.

## Isi game

### Tanaman (toko benih)

| Tanaman | Harga | Jual | Tumbuh | Musim favorit | Keterangan |
| --- | --- | --- | --- | --- | --- |
| Wortel | 5 🪙 | 12 🪙 | 2 hari | Semi | Cepat panen |
| Tulip | 10 🪙 | 22 🪙 | 2 hari | Semi | Bunga, +4 keindahan |
| Tomat | 12 🪙 | 30 🪙 | 3 hari | Panas | Buah segar |
| Bunga Matahari | 8 🪙 | 18 🪙 | 3 hari | Panas | Bunga tinggi, +3 keindahan |
| Stroberi | 15 🪙 | 40 🪙 | 3 hari | Semi | Manis |
| Labu | 20 🪙 | 55 🪙 | 4 hari | Gugur | Lambat tapi paling mahal |

### Musim dan cuaca

Kalender musim berjalan terus: **Semi → Panas → Gugur → Dingin**, masing-masing
7 hari dalam game. Setiap tanaman punya musim favorit — di luar musimnya ia
tumbuh setengah kecepatan. Cuaca ikut bermain setiap hari: hari **hujan**
menyiram semua petak secara gratis, hari **cerah** mengeringkan tanah basah,
dan hari berawan di antaranya.

### Misi harian dan sentuhan hidup

Setiap hari ada **misi harian** (misalnya "Panen 3 Tomat") dengan hadiah koin.
Kebun juga hidup: kupu-kupu dan lebah beterbangan, matahari bergerak melintasi
langit (dan menjadi senja jingga di musim gugur), partikel air beterbangan saat
menyiram, dan ada orang-orangan sawah serta sumur batu di tepi kebun. Efek
suara — menanam, menyiram, panen, koin, dan tidur — semuanya disintesis
langsung oleh WebAudio (tombol `M` untuk bisu).

### Kontrol

| Tombol | Fungsi |
| --- | --- |
| `1` / `2` / `3` / `4` | Cangkul / Tanam / Siram / Panen |
| `Q` | Ganti benih yang dipilih |
| `R` | Isi ulang kaleng di sumur |
| `Spasi` | Tidur — hari berikutnya |
| `M` | Suara nyala/mati |
| Mouse | Klik petak untuk memakai perkakas; klik sumur untuk isi ulang |

## Struktur repositori

```
main.ts                  Entrypoint program/v1 (Node 22, standard library saja)
vendor/makefun-game.ts   Salinan kit yang tidak diubah
game/
  index.html             Halaman game (buka langsung di Chrome)
  style.css              Gaya visual HUD dan panel
  game.js                Seluruh logika, gambar canvas, dan suara WebAudio
screenshots/             4 tangkapan layar dari game yang benar-benar berjalan
LICENSE                  Lisensi MIT
```

## Menjalankan smoke check dan mode output

Program di `main.ts` membutuhkan Node.js 22.18 atau lebih baru:

```sh
# Smoke check baca-saja — exit 0 dalam waktu jauh di bawah 10 detik
node main.ts

# Tulis game/, screenshots/, dan dossier.json ke direktori output
node main.ts --out ./output
# atau: MAKEFUN_OUTPUT_DIR=./output node main.ts

# Server playtesting lokal (hanya di balik flag eksplisit)
node main.ts --serve --port 8901
# lalu buka http://127.0.0.1:8901/
```

Mode output bersifat deterministik: dua kali jalan menulis byte yang
identik, karena tidak ada timestamp, jam dinding, atau random tanpa seed.

## Screenshot

Keempat screenshot di `screenshots/` adalah render asli dari kode game ini,
diambil di headless Chromium sambil memainkan game dengan klik sungguhan:

1. `01-cover.jpg` — kebun rimbun di siang hari, tanaman di berbagai tahap
   tumbuh, kaleng penyiram di tangan, HUD lengkap.
2. `02-plant.jpg` — momen menanam benih wortel di hari pertama.
3. `03-harvest.jpg` — momen panen tomat, inventaris panen terisi.
4. `04-autumn.jpg` — suasana musim gugur di senja hari dengan kalender
   musim terlihat.

Untuk melihat tiap adegan secara langsung, buka game dengan parameter
`?scene=cover`, `?scene=plant`, `?scene=harvest`, atau `?scene=autumn`
(misalnya `game/index.html?scene=autumn`).

## Lisensi dan orisinalitas

Kebun Mentari adalah karya orisinal: nama, tanaman, gambar, dan suara dibuat
sendiri untuk kompetisi ini dan bukan tiruan game komersial apa pun. Kode
disebarluaskan di bawah lisensi MIT — lihat `LICENSE`.

SPDX-License-Identifier: MIT
