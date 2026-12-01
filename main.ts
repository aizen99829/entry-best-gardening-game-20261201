/**
 * Kebun Mentari — entrypoint program/v1 (Node 22, standard library saja).
 *
 * Perilaku:
 *  - tanpa argumen dan tanpa MAKEFUN_OUTPUT_DIR: smoke check baca-saja yang
 *    cepat (jauh di bawah 10 detik), lalu exit 0;
 *  - dengan MAKEFUN_OUTPUT_DIR atau --out <dir>: menyalin game/ dan
 *    screenshots/ ke direktori output lalu menulis dossier.json di sana
 *    memakai buildDossier dari vendor/makefun-game.ts;
 *  - dengan --serve: server statis lokal untuk playtesting (flag eksplisit).
 *
 * Deterministik: dua kali jalan menulis byte yang identik — tanpa timestamp,
 * tanpa jam dinding, tanpa random tanpa seed. Tidak ada request network.
 */

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const ROOT = resolve(fileURLToPath(new URL(".", import.meta.url)));
const GAME_DIR = join(ROOT, "game");
const SHOTS_DIR = join(ROOT, "screenshots");
const INDEX_HTML = join(GAME_DIR, "index.html");
const VENDOR = join(ROOT, "vendor", "makefun-game.ts");
const LICENSE = join(ROOT, "LICENSE");

const MAX_GAME_FILES = 993;
const MAX_GAME_BYTES = 48 * 1024 * 1024;
const MAX_INDEX_BYTES = 1024 * 1024;
const MAX_SHOT_BYTES = 256 * 1024;
const MAX_SHOT_LONG = 1280;
const MIN_SHOT_SHORT = 480;
const MAX_DOSSIER_BYTES = 1536 * 1024;
const DOSSIER_TEXT_MAX_BYTES = 512 * 1024;

type Args = { out: string | null; serve: boolean; port: number; help: boolean };

function parseArgs(argv: string[]): Args {
  const a: Args = { out: null, serve: false, port: 8901, help: false };
  for (let i = 0; i < argv.length; i++) {
    const t = argv[i];
    if (t === "--out" && i + 1 < argv.length) { a.out = argv[++i]; }
    else if (t.startsWith("--out=")) { a.out = t.slice("--out=".length); }
    else if (t === "--serve") { a.serve = true; }
    else if (t === "--port" && i + 1 < argv.length) { a.port = Number(argv[++i]); }
    else if (t === "--help" || t === "-h") { a.help = true; }
    else { fail(`argumen tidak dikenal: ${t}`); }
  }
  if (!a.out && process.env.MAKEFUN_OUTPUT_DIR) a.out = process.env.MAKEFUN_OUTPUT_DIR;
  return a;
}

function fail(msg: string): never {
  console.error(`main.ts: ${msg}`);
  process.exit(1);
}

/* ------------------------- Helper filesystem ---------------------------- */

type Entry = { rel: string; abs: string; bytes: number };

function walk(dir: string, base: string): Entry[] {
  const out: Entry[] = [];
  const names = readdirSync(dir).sort();
  for (const name of names) {
    const abs = join(dir, name);
    const rel = base ? `${base}/${name}` : name;
    const st = statSync(abs);
    if (st.isDirectory()) out.push(...walk(abs, rel));
    else if (st.isFile()) out.push({ rel, abs, bytes: st.size });
  }
  return out;
}

function mustExist(path: string, label: string): void {
  if (!existsSync(path)) fail(`${label} tidak ada: ${path}`);
}

function totalBytes(entries: Entry[]): number {
  return entries.reduce((n, e) => n + e.bytes, 0);
}

function checkGameTree(): Entry[] {
  mustExist(GAME_DIR, "game/");
  mustExist(INDEX_HTML, "game/index.html");
  const entries = walk(GAME_DIR, "");
  if (entries.length > MAX_GAME_FILES) fail(`game/: ${entries.length} entri, melebihi ${MAX_GAME_FILES}`);
  if (totalBytes(entries) > MAX_GAME_BYTES) fail(`game/: melebihi ${MAX_GAME_BYTES} byte`);
  const index = entries.find((e) => e.rel === "index.html");
  if (!index) fail("game/index.html tidak ditemukan");
  if (index.bytes > MAX_INDEX_BYTES) fail(`index.html ${index.bytes} byte, melebihi ${MAX_INDEX_BYTES}`);
  return entries;
}

function checkShots(): Entry[] {
  mustExist(SHOTS_DIR, "screenshots/");
  const entries = walk(SHOTS_DIR, "").filter((e) => /\.(png|jpe?g|webp)$/i.test(e.rel));
  if (entries.length < 3 || entries.length > 4) fail(`screenshots/: butuh 3-4 gambar, ada ${entries.length}`);
  for (const e of entries) {
    if (e.bytes > MAX_SHOT_BYTES) fail(`screenshots/${e.rel}: ${e.bytes} byte, melebihi ${MAX_SHOT_BYTES}`);
    const dim = imageSize(e.abs);
    if (!dim) fail(`screenshots/${e.rel}: dimensi tidak terbaca`);
    const longSide = Math.max(dim.w, dim.h);
    const shortSide = Math.min(dim.w, dim.h);
    if (longSide > MAX_SHOT_LONG) fail(`screenshots/${e.rel}: sisi panjang ${longSide}, melebihi ${MAX_SHOT_LONG}`);
    if (shortSide < MIN_SHOT_SHORT) fail(`screenshots/${e.rel}: sisi pendek ${shortSide}, di bawah ${MIN_SHOT_SHORT}`);
  }
  return entries;
}

/* ---------------------- Dimensi gambar & referensi ---------------------- */

type Dim = { w: number; h: number };

function imageSize(path: string): Dim | null {
  const b = readFileSync(path);
  // PNG: signature 8 byte + IHDR (lebar/tinggi big-endian di offset 16/20).
  if (b.length >= 24 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) {
    return { w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  }
  // JPEG: cari marker SOF0/SOF1/SOF2 (0xFFC0/0xFFC1/0xFFC2).
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker === 0xd9 || marker === 0xda) break;
      const len = b.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xc2) {
        return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  // WebP: VP8X (offset 24/26) atau VP8L (offset 21/23, 14-bit + 1).
  if (b.length >= 30 && b.toString("ascii", 8, 12) === "WEBP") {
    if (b.toString("ascii", 12, 16) === "VP8X") {
      return { w: b.readUInt24LE(24) + 1, h: b.readUInt24LE(26) + 1 };
    }
    if (b.toString("ascii", 12, 16) === "VP8L") {
      const v = b.readUInt32LE(21);
      return { w: (v & 0x3fff) + 1, h: ((v >> 14) & 0x3fff) + 1 };
    }
  }
  return null;
}

const TEXT_EXTS = new Set([".html", ".js", ".mjs", ".css", ".json"]);

function checkNoNetwork(entries: Entry[]): void {
  // Cari pola pemuatan nyata saja (src=/href=/@import/import(/url()).
  // Komentar blok dihapus dulu supaya URL di dalam komentar tidak dihitung.
  for (const e of entries) {
    if (!TEXT_EXTS.has(extname(e.rel).toLowerCase())) continue;
    const text = readFileSync(e.abs, "utf8");
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "");
    if (/(?:src|href)\s*=\s*["']https?:|@import\s+["']https?:|import\s*\(?\s*["']https?:|url\(\s*["']?https?:/i.test(code)) {
      fail(`game/${e.rel}: memuat sumber lewat network`);
    }
    if (/\beval\s*\(|\bFunction\s*\(/.test(code)) fail(`game/${e.rel}: memakai eval/Function`);
    if (/serviceWorker|document\.cookie/.test(code)) fail(`game/${e.rel}: memakai service worker/cookie`);
  }
}

/* --------------------------- Smoke & output ------------------------------ */

function smokeCheck(): void {
  const t0 = Date.now();
  mustExist(VENDOR, "vendor/makefun-game.ts");
  mustExist(LICENSE, "LICENSE");
  const gameEntries = checkGameTree();
  checkNoNetwork(gameEntries);
  const shots = checkShots();
  const ms = Date.now() - t0;
  console.log(`smoke ok (${ms} ms): game/ ${gameEntries.length} file, ${totalBytes(gameEntries)} byte; ` +
    `screenshots/ ${shots.length} gambar; index.html ${statSync(INDEX_HTML).size} byte; vendor + LICENSE ada`);
}

async function writeOutput(outDir: string): Promise<void> {
  const out = resolve(outDir);
  const gameEntries = checkGameTree();
  checkNoNetwork(gameEntries);
  const shots = checkShots();
  mkdirSync(join(out, "game"), { recursive: true });
  mkdirSync(join(out, "screenshots"), { recursive: true });
  cpSync(GAME_DIR, join(out, "game"), { recursive: true });
  cpSync(SHOTS_DIR, join(out, "screenshots"), { recursive: true });
  const dossier = await buildDossier(out, { text_max_bytes: DOSSIER_TEXT_MAX_BYTES });
  if (dossier.length > MAX_DOSSIER_BYTES) fail(`dossier.json ${dossier.length} byte, melebihi ${MAX_DOSSIER_BYTES}`);
  writeFileSync(join(out, "dossier.json"), dossier);
  console.log(`output ok: ${out}`);
  console.log(`  game/ ${gameEntries.length} file, ${totalBytes(gameEntries)} byte`);
  console.log(`  screenshots/ ${shots.length} gambar, ${totalBytes(shots)} byte`);
  console.log(`  dossier.json ${dossier.length} byte`);
}

/* ------------------------- Server playtesting ---------------------------- */

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".json": "application/json; charset=utf-8",
};

function serve(port: number): void {
  const server = createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = url === "/" ? "index.html" : url.replace(/^\/+/, "");
    const file = resolve(GAME_DIR, rel);
    if (!file.startsWith(GAME_DIR + "/") && file !== GAME_DIR) { res.writeHead(403); res.end("forbidden"); return; }
    if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end("not found"); return; }
    res.writeHead(200, { "content-type": MIME[extname(file).toLowerCase()] || "application/octet-stream" });
    res.end(readFileSync(file));
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Kebun Mentari: http://127.0.0.1:${port}/  (Ctrl+C untuk berhenti)`);
  });
}

/* -------------------------------- Main ----------------------------------- */

function usage(): void {
  console.log(`Kebun Mentari — main.ts
Penggunaan:
  node main.ts                 smoke check baca-saja, exit 0
  node main.ts --out <dir>     tulis game/, screenshots/, dossier.json ke <dir>
  MAKEFUN_OUTPUT_DIR=<dir> node main.ts
  node main.ts --serve [--port N]   server playtesting lokal (127.0.0.1)`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) { usage(); return; }
  if (args.serve) { serve(args.port); return; }
  if (args.out) { await writeOutput(args.out); return; }
  smokeCheck();
}

main().catch((err) => fail(err instanceof Error ? err.message : String(err)));
