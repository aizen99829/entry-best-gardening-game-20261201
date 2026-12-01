/* ============================================================================
 * Kebun Mentari — game berkebun lengkap di browser desktop.
 * Semua seni digambar dari kode (canvas), semua suara disintesis (WebAudio),
 * tanpa file gambar/audio eksternal, tanpa request network.
 * Dimainkan dengan mouse dan keyboard. Ide, nama dan gambar orisinal.
 * ========================================================================== */
"use strict";

/* ----------------------------- Data permainan --------------------------- */

var SEASONS = [
  { key: "semi",   name: "Musim Semi",   sky: ["#aee3f5", "#d8f3c0"], ground: "#8fce6e", accent: "#ff8fb3" },
  { key: "panas",  name: "Musim Panas",  sky: ["#7ec8f2", "#c9ec9b"], ground: "#79c25e", accent: "#ffd93d" },
  { key: "gugur",  name: "Musim Gugur",  sky: ["#f7b267", "#e07856"], ground: "#c98f4e", accent: "#e8912d" },
  { key: "dingin", name: "Musim Dingin", sky: ["#cfdce8", "#eef3f6"], ground: "#b9c4a8", accent: "#9fc3e8" },
];
var SEASON_DAYS = 7;

var CROPS = {
  carrot:    { name: "Wortel",         icon: "🥕", price: 5,  sell: 12, days: 2, season: "semi",   beauty: 0, color: "#e07840", desc: "Cepat panen" },
  tulip:     { name: "Tulip",          icon: "🌷", price: 10, sell: 22, days: 2, season: "semi",   beauty: 4, color: "#c65fd6", desc: "Bunga cantik" },
  tomato:    { name: "Tomat",          icon: "🍅", price: 12, sell: 30, days: 3, season: "panas",  beauty: 0, color: "#d23b2e", desc: "Buah segar" },
  sunflower: { name: "Bunga Matahari", icon: "🌻", price: 8,  sell: 18, days: 3, season: "panas",  beauty: 3, color: "#f2c230", desc: "Bunga tinggi" },
  strawberry:{ name: "Stroberi",       icon: "🍓", price: 15, sell: 40, days: 3, season: "semi",   beauty: 1, color: "#e84a6f", desc: "Manis" },
  pumpkin:   { name: "Labu",           icon: "🎃", price: 20, sell: 55, days: 4, season: "gugur",  beauty: 0, color: "#e8912d", desc: "Lambat, mahal" },
};
var CROP_KEYS = Object.keys(CROPS);

var WEATHERS = {
  sunny:  { name: "Cerah",  icon: "☀️" },
  cloudy: { name: "Berawan", icon: "☁️" },
  rain:   { name: "Hujan",  icon: "🌧️" },
};

var TOOLS = {
  hoe:     { name: "Cangkul",        key: "1", icon: "⛏️" },
  seed:    { name: "Tanam Benih",    key: "2", icon: "🌱" },
  can:     { name: "Kaleng Penyiram", key: "3", icon: "🚿" },
  harvest: { name: "Panen",          key: "4", icon: "🧺" },
};
var TOOL_KEYS = Object.keys(TOOLS);

var COLS = 6, ROWS = 4;
var PLOT = 82, GAP = 8, GRID_X = 24, GRID_Y = 178;
var MAX_ENERGY = 20, MAX_WATER = 10;

/* ------------------------------- Util ----------------------------------- */

function mulberry32(seed) {
  var a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    var t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
function $(id) { return document.getElementById(id); }

/* ------------------------------- State ---------------------------------- */

function emptyPlot() {
  return { tilled: false, wet: false, crop: null, growth: 0, ready: false };
}

function newState() {
  var plots = [];
  for (var i = 0; i < COLS * ROWS; i++) { var pl = emptyPlot(); pl.idx = i; plots.push(pl); }
  return {
    day: 1,
    coins: 40,
    energy: MAX_ENERGY,
    water: MAX_WATER,
    seeds: { carrot: 3, tomato: 1, sunflower: 2, tulip: 0, strawberry: 0, pumpkin: 0 },
    harvest: { carrot: 0, tomato: 0, sunflower: 0, tulip: 0, strawberry: 0, pumpkin: 0 },
    plots: plots,
    tool: "can",
    seedSel: "carrot",
    weather: "sunny",
    quest: null,
    muted: false,
    fixedTime: null,   // null = jam berjalan; angka 0..1 = posisi matahari tetap (adegan)
    totalHarvested: 0,
    totalEarned: 0,
  };
}

var S = newState();

function seasonIndex(day) { return Math.floor((day - 1) / SEASON_DAYS) % SEASONS.length; }
function seasonOf(day) { return SEASONS[seasonIndex(day)]; }
function dayInSeason(day) { return ((day - 1) % SEASON_DAYS) + 1; }

function weatherFor(day) {
  var r = mulberry32(day * 2654435761)();
  if (r < 0.55) return "sunny";
  if (r < 0.8) return "cloudy";
  return "rain";
}

function beautyScore() {
  var b = 0;
  for (var i = 0; i < S.plots.length; i++) {
    var p = S.plots[i];
    if (p.crop && stageOf(p) >= 2) b += CROPS[p.crop].beauty;
  }
  return b;
}

function stageOf(p) {
  if (!p.crop) return -1;
  var need = CROPS[p.crop].days;
  var f = clamp(p.growth / need, 0, 1);
  if (p.ready) return 4;
  return Math.min(3, Math.floor(f * 4));
}

/* ------------------------------- Suara ---------------------------------- */
/* Semua suara disintesis lewat WebAudio; tanpa file audio eksternal. */
var AC = null;
function audio() {
  if (S.muted) return null;
  try {
    if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)();
    if (AC.state === "suspended") AC.resume();
    return AC;
  } catch (e) { return null; }
}
function tone(freq, dur, type, gain, delay) {
  var ac = audio(); if (!ac) return;
  var t0 = ac.currentTime + (delay || 0);
  var o = ac.createOscillator(), g = ac.createGain();
  o.type = type || "sine"; o.frequency.setValueAtTime(freq, t0);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g); g.connect(ac.destination);
  o.start(t0); o.stop(t0 + dur + 0.05);
}
function noiseBurst(dur, gain) {
  var ac = audio(); if (!ac) return;
  var t0 = ac.currentTime;
  var len = Math.floor(ac.sampleRate * dur);
  var buf = ac.createBuffer(1, len, ac.sampleRate);
  var d = buf.getChannelData(0);
  for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  var src = ac.createBufferSource(); src.buffer = buf;
  var f = ac.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 1800;
  var g = ac.createGain(); g.gain.value = gain || 0.15;
  src.connect(f); f.connect(g); g.connect(ac.destination);
  src.start(t0);
}
var SFX = {
  plant:   function () { tone(420, 0.12, "triangle", 0.1); tone(640, 0.14, "triangle", 0.08, 0.07); },
  water:   function () { noiseBurst(0.45, 0.14); tone(300, 0.35, "sine", 0.05); },
  harvest: function () { tone(523, 0.12, "triangle", 0.12); tone(659, 0.12, "triangle", 0.12, 0.08); tone(784, 0.2, "triangle", 0.12, 0.16); },
  coin:    function () { tone(880, 0.1, "sine", 0.1); tone(1318, 0.22, "sine", 0.1, 0.07); },
  hoe:     function () { noiseBurst(0.12, 0.12); tone(180, 0.1, "square", 0.05); },
  error:   function () { tone(130, 0.18, "square", 0.07); },
  sleep:   function () { tone(392, 0.25, "sine", 0.09); tone(523, 0.3, "sine", 0.09, 0.18); },
  quest:   function () { [523, 659, 784, 1046].forEach(function (f, i) { tone(f, 0.16, "triangle", 0.11, i * 0.09); }); },
};

/* --------------------------- Misi harian -------------------------------- */

var QUEST_KINDS = [
  { kind: "harvest", need: 3, reward: 25 },
  { kind: "harvest", need: 2, reward: 20 },
  { kind: "plant",   need: 3, reward: 15 },
  { kind: "water",   need: 4, reward: 12 },
];
function makeQuest(day) {
  var rng = mulberry32(day * 97 + 13);
  var q = QUEST_KINDS[Math.floor(rng() * QUEST_KINDS.length)];
  var crop = CROP_KEYS[Math.floor(rng() * CROP_KEYS.length)];
  var text = q.kind === "harvest" ? ("Panen " + q.need + " " + CROPS[crop].name)
    : q.kind === "plant" ? ("Tanam " + q.need + " benih apa pun")
    : ("Siram " + q.need + " petak tanaman");
  return { kind: q.kind, crop: crop, need: q.need, have: 0, reward: q.reward, text: text, done: false };
}
function questProgress(kind, crop) {
  var q = S.quest; if (!q || q.done) return;
  if (q.kind !== kind) return;
  if (kind === "harvest" && q.crop !== crop) return;
  q.have += 1;
  if (q.have >= q.need) {
    q.done = true;
    S.coins += q.reward;
    S.totalEarned += q.reward;
    toast("Misi selesai! +" + q.reward + " koin 🎉");
    SFX.quest();
  }
  updateHUD();
}

/* ------------------------------ Aksi ------------------------------------ */

var toastTimer = null;
function toast(msg) {
  var el = $("toast");
  el.textContent = msg;
  el.classList.add("show");
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(function () { el.classList.remove("show"); }, 2400);
}

function useEnergy(n) {
  if (S.energy < n) { toast("Energi habis — tidur dulu untuk memulihkan ⚡"); SFX.error(); return false; }
  S.energy -= n;
  return true;
}

function plotAt(cx, cy) {
  for (var r = 0; r < ROWS; r++) {
    for (var c = 0; c < COLS; c++) {
      var x = GRID_X + c * (PLOT + GAP), y = GRID_Y + r * (PLOT + GAP);
      if (cx >= x && cx < x + PLOT && cy >= y && cy < y + PLOT) return { idx: r * COLS + c, x: x, y: y };
    }
  }
  return null;
}

function doHoe(p) {
  if (p.tilled) { toast("Petak ini sudah dicangkul"); return; }
  if (!useEnergy(1)) return;
  p.tilled = true; p.wet = false;
  SFX.hoe();
  burst(p, "#8a5a2b", 8);
  updateHUD();
}
function doPlant(p) {
  if (!p.tilled) { toast("Cangkul dulu petaknya"); SFX.error(); return; }
  if (p.crop) { toast("Petak ini sudah ada tanaman"); return; }
  var key = S.seedSel;
  if ((S.seeds[key] || 0) <= 0) { toast("Benih " + CROPS[key].name + " habis — beli dulu"); SFX.error(); return; }
  if (!useEnergy(1)) return;
  S.seeds[key] -= 1;
  p.crop = key; p.growth = 0; p.ready = false;
  SFX.plant();
  burst(p, "#7fb069", 10);
  questProgress("plant");
  updateHUD();
}
function doWater(p) {
  if (!p.tilled) { toast("Tidak ada yang perlu disiram di sini"); return; }
  if (!p.crop) { toast("Belum ada tanaman di petak ini"); return; }
  if (p.wet) { toast("Tanah ini masih basah"); return; }
  if (S.water <= 0) { toast("Kaleng kosong — isi ulang di sumur 💧"); SFX.error(); return; }
  if (!useEnergy(1)) return;
  S.water -= 1;
  p.wet = true;
  SFX.water();
  waterBurst(p);
  questProgress("water");
  updateHUD();
}
function doHarvest(p) {
  if (!p.crop) { toast("Tidak ada tanaman di petak ini"); return; }
  if (!p.ready) { toast(CROPS[p.crop].name + " belum siap panen — sabar ya"); SFX.error(); return; }
  if (!useEnergy(1)) return;
  var key = p.crop;
  S.harvest[key] = (S.harvest[key] || 0) + 1;
  S.totalHarvested += 1;
  p.crop = null; p.growth = 0; p.ready = false; p.wet = false;
  SFX.harvest();
  burst(p, "#ffd93d", 14);
  floatText(p, "+1 " + CROPS[key].name, "#2e6b1f");
  questProgress("harvest", key);
  updateHUD();
}

function actOnPlot(p) {
  if (S.tool === "hoe") doHoe(p);
  else if (S.tool === "seed") doPlant(p);
  else if (S.tool === "can") doWater(p);
  else if (S.tool === "harvest") doHarvest(p);
}

function buySeed(key) {
  var c = CROPS[key];
  if (S.coins < c.price) { toast("Koin kurang untuk " + c.name); SFX.error(); return; }
  S.coins -= c.price;
  S.seeds[key] = (S.seeds[key] || 0) + 1;
  S.seedSel = key; S.tool = "seed";
  SFX.coin();
  updateHUD();
}
function sellCrop(key) {
  var n = S.harvest[key] || 0;
  if (n <= 0) { toast("Belum ada " + CROPS[key].name + " untuk dijual"); return; }
  var gain = n * CROPS[key].sell;
  S.harvest[key] = 0;
  S.coins += gain; S.totalEarned += gain;
  SFX.coin();
  toast("Terjual " + n + " " + CROPS[key].name + " (+ " + gain + " koin)");
  updateHUD();
}
function sellAll() {
  var gain = 0, n = 0;
  CROP_KEYS.forEach(function (k) { gain += (S.harvest[k] || 0) * CROPS[k].sell; n += S.harvest[k] || 0; S.harvest[k] = 0; });
  if (n <= 0) { toast("Inventaris panen masih kosong"); return; }
  S.coins += gain; S.totalEarned += gain;
  SFX.coin();
  toast("Terjual " + n + " hasil panen (+ " + gain + " koin)");
  updateHUD();
}
function refill() {
  if (S.water >= MAX_WATER) { toast("Kaleng sudah penuh"); return; }
  S.water = MAX_WATER;
  SFX.water();
  toast("Kaleng terisi penuh dari sumur 💧");
  updateHUD();
}

function sleep() {
  var season = seasonOf(S.day);
  for (var i = 0; i < S.plots.length; i++) {
    var p = S.plots[i];
    if (p.crop && !p.ready) {
      var inSeason = CROPS[p.crop].season === season.key;
      var rate = p.wet ? (inSeason ? 1 : 0.5) : (inSeason ? 0.35 : 0.15);
      p.growth += rate;
      if (p.growth >= CROPS[p.crop].days) { p.growth = CROPS[p.crop].days; p.ready = true; }
    }
  }
  S.day += 1;
  S.energy = MAX_ENERGY;
  S.weather = weatherFor(S.day);
  if (S.weather === "rain") {
    S.plots.forEach(function (p) { if (p.tilled) p.wet = true; });
  } else if (S.weather === "sunny") {
    S.plots.forEach(function (p) { p.wet = false; });
  }
  S.quest = makeQuest(S.day);
  SFX.sleep();
  toast("Hari " + S.day + " — " + seasonOf(S.day).name + ", cuaca " + WEATHERS[S.weather].name +
    (S.weather === "rain" ? " (tanaman tersiram gratis!)" : ""));
  updateHUD();
}

/* --------------------------- Partikel & teks ----------------------------- */

var particles = [];
var floats = [];
function burst(p, color, n) {
  var cx = GRID_X + (p.idx % COLS) * (PLOT + GAP) + PLOT / 2;
  var cy = GRID_Y + Math.floor(p.idx / COLS) * (PLOT + GAP) + PLOT / 2;
  for (var i = 0; i < n; i++) {
    particles.push({ x: cx, y: cy, vx: (Math.random() - 0.5) * 3, vy: -Math.random() * 3 - 0.5, life: 1, color: color, size: 2 + Math.random() * 3 });
  }
}
function waterBurst(p) {
  var cx = GRID_X + (p.idx % COLS) * (PLOT + GAP) + PLOT / 2;
  var cy = GRID_Y + Math.floor(p.idx / COLS) * (PLOT + GAP) + PLOT / 2;
  for (var i = 0; i < 22; i++) {
    particles.push({ x: cx + (Math.random() - 0.5) * 40, y: cy - 20, vx: (Math.random() - 0.5) * 1.2, vy: 1.5 + Math.random() * 2, life: 1, color: "#4aa3df", size: 2 + Math.random() * 2 });
  }
}
function floatText(p, text, color) {
  var cx = GRID_X + (p.idx % COLS) * (PLOT + GAP) + PLOT / 2;
  var cy = GRID_Y + Math.floor(p.idx / COLS) * (PLOT + GAP);
  floats.push({ x: cx, y: cy, text: text, life: 1, color: color });
}

/* ------------------------------ HUD (DOM) -------------------------------- */

var CAN_SVG = '<svg viewBox="0 0 34 26" xmlns="http://www.w3.org/2000/svg">' +
  '<path d="M6 10 h14 a3 3 0 0 1 3 3 v8 a2 2 0 0 1 -2 2 H8 a2 2 0 0 1 -2 -2 v-8 a3 3 0 0 1 0 -3z" fill="#4aa3df" stroke="#2e6da4" stroke-width="1.5"/>' +
  '<path d="M20 12 L30 5" stroke="#2e6da4" stroke-width="2.5" stroke-linecap="round"/>' +
  '<path d="M29 4 l3 3 M31 2 l3 3" stroke="#4aa3df" stroke-width="2" stroke-linecap="round"/>' +
  '<path d="M6 12 a4 4 0 0 0 -3 4" fill="none" stroke="#2e6da4" stroke-width="2.5" stroke-linecap="round"/>' +
  '<rect x="12" y="4" width="7" height="6" rx="2" fill="#2e6da4"/></svg>';

var TOOL_ICONS = {
  hoe: '<span style="font-size:22px">⛏️</span>',
  seed: '<span style="font-size:22px">🌱</span>',
  can: '<span class="inhand-icon" style="display:inline-block;width:34px;height:26px;vertical-align:middle">' + CAN_SVG + "</span>",
  harvest: '<span style="font-size:22px">🧺</span>',
};

function buildToolBelt() {
  var belt = $("tool-belt");
  belt.innerHTML = "";
  TOOL_KEYS.forEach(function (k) {
    var t = TOOLS[k];
    var b = document.createElement("button");
    b.className = "tool" + (S.tool === k ? " sel" : "");
    b.innerHTML = '<span class="ic">' + TOOL_ICONS[k] + "</span>" + t.name + ' <kbd>' + t.key + "</kbd>";
    b.addEventListener("click", function () { S.tool = k; audio(); updateHUD(); });
    belt.appendChild(b);
  });
}

function buildSeedList() {
  var ul = $("seed-list");
  ul.innerHTML = "";
  CROP_KEYS.forEach(function (k) {
    var c = CROPS[k], n = S.seeds[k] || 0;
    var li = document.createElement("li");
    if (S.seedSel === k && S.tool === "seed") li.className = "sel";
    var fav = c.season === seasonOf(S.day).key ? " ★ musim ini" : "";
    li.innerHTML = "<span>" + c.icon + "</span><span class='nm'>" + c.name + "<br><small style='font-weight:400;color:#8a7a5c'>" + c.days + " hari" + fav + "</small></span>" +
      "<span class='ct'>" + n + "</span><span class='pr'>" + c.price + " 🪙</span>";
    var buy = document.createElement("button");
    buy.textContent = "Beli";
    buy.disabled = S.coins < c.price;
    buy.addEventListener("click", function (ev) { ev.stopPropagation(); buySeed(k); });
    li.appendChild(buy);
    li.addEventListener("click", function () { S.seedSel = k; S.tool = "seed"; updateHUD(); });
    ul.appendChild(li);
  });
}

function buildHarvestList() {
  var ul = $("harvest-list");
  ul.innerHTML = "";
  var any = false;
  CROP_KEYS.forEach(function (k) {
    var n = S.harvest[k] || 0;
    if (n <= 0) return;
    any = true;
    var c = CROPS[k];
    var li = document.createElement("li");
    li.innerHTML = "<span>" + c.icon + "</span><span class='nm'>" + c.name + "</span>" +
      "<span class='ct'>" + n + "</span><span class='pr'>" + c.sell + " 🪙</span>";
    var sell = document.createElement("button");
    sell.textContent = "Jual";
    sell.addEventListener("click", function () { sellCrop(k); });
    li.appendChild(sell);
    ul.appendChild(li);
  });
  if (!any) {
    var li = document.createElement("li");
    li.className = "empty";
    li.textContent = "Belum ada panen — tanam dan siram dulu!";
    ul.appendChild(li);
  }
  $("sell-all").disabled = !any;
}

function updateHUD() {
  var season = seasonOf(S.day);
  $("stat-day").textContent = "Hari " + S.day;
  $("season-name").textContent = season.name;
  var dots = "";
  for (var i = 1; i <= SEASON_DAYS; i++) {
    dots += '<i class="' + (i < dayInSeason(S.day) ? "on" : "") + (i === dayInSeason(S.day) ? " today" : "") + '"></i>';
  }
  $("season-dots").innerHTML = dots;
  var w = WEATHERS[S.weather];
  $("stat-weather").textContent = w.icon + " " + w.name;
  $("stat-coins").textContent = "🪙 " + S.coins;
  $("stat-energy").textContent = "⚡ " + S.energy + "/" + MAX_ENERGY;
  $("stat-water").textContent = "💧 " + S.water + "/" + MAX_WATER;
  $("stat-beauty").textContent = "🌸 " + beautyScore();
  $("inhand-icon").innerHTML = S.tool === "can" ? CAN_SVG : TOOL_ICONS[S.tool];
  $("inhand-name").textContent = TOOLS[S.tool].name + (S.tool === "seed" ? " — " + CROPS[S.seedSel].name : "");
  var q = S.quest;
  if (q) {
    var pct = Math.min(100, Math.round((q.have / q.need) * 100));
    $("quest").innerHTML = (q.done ? "✅ " : "🎯 ") + q.text + " — " + q.have + "/" + q.need +
      ' <span style="color:#8a6d1f">(+ ' + q.reward + " koin)</span>" +
      '<div class="bar"><i style="width:' + pct + '%"></i></div>';
    $("quest").className = "quest" + (q.done ? " done" : "");
  }
  $("mute").textContent = S.muted ? "🔇 Suara: Mati" : "🔊 Suara: Nyala";
  buildToolBelt();
  buildSeedList();
  buildHarvestList();
}

/* --------------------------- Gambar (canvas) ----------------------------- */

var canvas = $("garden");
var ctx = canvas.getContext("2d");
var mouse = { x: -100, y: -100, inside: false };
var critters = [];
(function seedCritters() {
  var rng = mulberry32(20261202);
  for (var i = 0; i < 3; i++) critters.push({ kind: "butterfly", bx: 80 + rng() * 480, by: 60 + rng() * 80, ph: rng() * 6.28, sp: 0.25 + rng() * 0.2, col: ["#ff8fb3", "#b388ff", "#ffd93d"][i] });
  for (var j = 0; j < 2; j++) critters.push({ kind: "bee", bx: 150 + rng() * 350, by: 200 + rng() * 200, ph: rng() * 6.28, sp: 0.6 + rng() * 0.3, col: "#f2c230" });
})();

function timeOfDay(now) {
  if (S.fixedTime != null) return S.fixedTime;
  return ((now % 90000) / 90000);
}

function drawSky(t, now) {
  var season = seasonOf(S.day);
  var g = ctx.createLinearGradient(0, 0, 0, 170);
  var top = season.sky[0], bot = season.sky[1];
  if (t > 0.72) { top = "#e07856"; bot = "#f7b267"; } // senja
  g.addColorStop(0, top); g.addColorStop(1, bot);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, 172);
  // matahari
  var sx = 70 + t * 540, sy = 128 - Math.sin(t * Math.PI) * 72;
  ctx.fillStyle = t > 0.72 ? "#ff9d45" : "#ffd93d";
  ctx.beginPath(); ctx.arc(sx, sy, 26, 0, 6.2832); ctx.fill();
  ctx.strokeStyle = "rgba(255,217,61,.55)"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.arc(sx, sy, 33, 0, 6.2832); ctx.stroke();
  // awan
  ctx.fillStyle = "rgba(255,255,255,.92)";
  for (var i = 0; i < 3; i++) {
    var cx = ((i * 260 + now * 0.008 * (i + 1)) % 760) - 40;
    var cy = 34 + i * 26;
    ctx.beginPath();
    ctx.arc(cx, cy, 18, 0, 6.2832); ctx.arc(cx + 20, cy - 6, 14, 0, 6.2832); ctx.arc(cx + 40, cy, 16, 0, 6.2832);
    ctx.fill();
  }
  if (S.weather === "rain") {
    ctx.strokeStyle = "rgba(120,160,220,.7)"; ctx.lineWidth = 2;
    for (var d = 0; d < 40; d++) {
      var rx = (d * 53 + now * 0.35) % 680, ry = (d * 97 + now * 0.9) % 160;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 4, ry + 12); ctx.stroke();
    }
  }
  // bukit jauh + rumput
  ctx.fillStyle = season.ground;
  ctx.beginPath(); ctx.moveTo(0, 172); ctx.quadraticCurveTo(180, 128, 360, 168); ctx.quadraticCurveTo(520, 138, 680, 170); ctx.lineTo(680, 190); ctx.lineTo(0, 190); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#a8d18d";
  ctx.fillRect(0, 168, canvas.width, 12);
}

function drawPlot(p, x, y, t) {
  // tanah: kering terang, basah gelap
  ctx.fillStyle = p.tilled ? (p.wet ? "#6e4520" : "#a9743f") : "#7fb069";
  ctx.beginPath(); ctx.roundRect(x, y, PLOT, PLOT, 8); ctx.fill();
  if (!p.tilled) {
    ctx.strokeStyle = "#5d8f4c"; ctx.lineWidth = 2;
    for (var i = 0; i < 4; i++) {
      var gx = x + 12 + i * 18, gy = y + 18 + (i % 2) * 34;
      ctx.beginPath(); ctx.moveTo(gx, gy); ctx.lineTo(gx - 3, gy - 8); ctx.moveTo(gx, gy); ctx.lineTo(gx + 3, gy - 8); ctx.stroke();
    }
    return;
  }
  // alur cangkul
  ctx.strokeStyle = p.wet ? "rgba(0,0,0,.18)" : "rgba(0,0,0,.12)";
  ctx.lineWidth = 3;
  for (var r = 0; r < 3; r++) {
    ctx.beginPath(); ctx.moveTo(x + 8, y + 20 + r * 24); ctx.lineTo(x + PLOT - 8, y + 20 + r * 24); ctx.stroke();
  }
  if (p.wet) { ctx.fillStyle = "rgba(120,180,255,.18)"; ctx.beginPath(); ctx.roundRect(x + 4, y + 4, PLOT - 8, PLOT - 8, 6); ctx.fill(); }
  if (p.crop) drawPlant(p, x + PLOT / 2, y + PLOT - 8, t);
  if (p.ready) {
    ctx.strokeStyle = "#ffd93d"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(x + 2, y + 2, PLOT - 4, PLOT - 4, 8); ctx.stroke();
    ctx.fillStyle = "#ffd93d";
    for (var s = 0; s < 3; s++) {
      var sx = x + 14 + s * 26, sy = y + 10 + Math.sin(t * 3 + s * 2) * 2;
      drawStar(sx, sy, 5);
    }
  }
}

function drawStar(x, y, r) {
  ctx.beginPath();
  for (var i = 0; i < 5; i++) {
    var a = -Math.PI / 2 + i * (Math.PI * 2 / 5);
    ctx[i === 0 ? "moveTo" : "lineTo"](x + Math.cos(a) * r, y + Math.sin(a) * r);
    var a2 = a + Math.PI / 5;
    ctx.lineTo(x + Math.cos(a2) * r * 0.45, y + Math.sin(a2) * r * 0.45);
  }
  ctx.closePath(); ctx.fill();
}

function leaf(x, y, len, ang, col) {
  ctx.fillStyle = col;
  ctx.beginPath();
  ctx.ellipse(x + Math.cos(ang) * len / 2, y + Math.sin(ang) * len / 2, len / 2, len / 5, ang, 0, 6.2832);
  ctx.fill();
}

function drawPlant(p, cx, baseY, t) {
  var c = CROPS[p.crop], st = stageOf(p), sway = Math.sin(t * 1.6 + p.idx) * 1.5;
  var h = 14 + st * 9;
  ctx.strokeStyle = "#3e7a2e"; ctx.lineWidth = 3; ctx.lineCap = "round";
  if (st === 0) {
    ctx.fillStyle = "#5a3a1a";
    ctx.beginPath(); ctx.arc(cx - 8, baseY - 4, 2.5, 0, 6.2832); ctx.arc(cx + 6, baseY - 3, 2.5, 0, 6.2832); ctx.arc(cx, baseY - 7, 2.5, 0, 6.2832); ctx.fill();
    return;
  }
  if (p.crop === "sunflower") h = 16 + st * 13;
  var topY = baseY - h;
  // batang
  ctx.beginPath(); ctx.moveTo(cx, baseY); ctx.quadraticCurveTo(cx + sway, baseY - h / 2, cx + sway, topY); ctx.stroke();
  // daun
  if (st >= 1) { leaf(cx, baseY - h * 0.35, 16, -0.5, "#4c9a3f"); leaf(cx, baseY - h * 0.55, 16, Math.PI + 0.5, "#57ab47"); }
  if (st >= 2) { leaf(cx, baseY - h * 0.7, 18, -0.9, "#3e8f33"); leaf(cx, baseY - h * 0.75, 18, Math.PI + 0.9, "#4c9a3f"); }
  var hx = cx + sway;
  if (p.crop === "carrot") {
    if (st >= 2) { leaf(hx, topY + 4, 20, -1.1, "#57ab47"); leaf(hx, topY + 4, 20, Math.PI + 1.1, "#4c9a3f"); leaf(hx, topY + 2, 16, -0.4, "#6fbf5a"); }
    if (st >= 4) { ctx.fillStyle = "#e07840"; ctx.beginPath(); ctx.moveTo(hx - 7, baseY - 2); ctx.lineTo(hx + 7, baseY - 2); ctx.lineTo(hx, baseY - 14); ctx.closePath(); ctx.fill(); }
  } else if (p.crop === "tomato") {
    if (st >= 3) {
      ctx.fillStyle = st >= 4 ? "#d23b2e" : "#8fae4e";
      [[-9, -8], [8, -14], [0, -20]].forEach(function (o) { ctx.beginPath(); ctx.arc(hx + o[0], topY + 14 + o[1], st >= 4 ? 6 : 4.5, 0, 6.2832); ctx.fill(); });
    }
  } else if (p.crop === "pumpkin") {
    if (st >= 2) { leaf(hx, topY + 10, 24, -0.6, "#3e8f33"); leaf(hx, topY + 10, 24, Math.PI + 0.6, "#4c9a3f"); }
    if (st >= 3) { ctx.fillStyle = st >= 4 ? "#e8912d" : "#9dc06a"; ctx.beginPath(); ctx.ellipse(hx, baseY - 12, st >= 4 ? 17 : 10, st >= 4 ? 13 : 8, 0, 0, 6.2832); ctx.fill(); ctx.strokeStyle = "#c96f14"; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(hx, baseY - 24); ctx.lineTo(hx, baseY - 2); ctx.stroke(); }
  } else if (p.crop === "sunflower") {
    if (st >= 3) {
      ctx.fillStyle = "#f2c230";
      for (var i = 0; i < 10; i++) { var a = i * (Math.PI * 2 / 10); leaf(hx + Math.cos(a) * 11, topY + Math.sin(a) * 11, 13, a, "#f2c230"); }
      ctx.fillStyle = "#7a4a21"; ctx.beginPath(); ctx.arc(hx, topY, st >= 4 ? 10 : 8, 0, 6.2832); ctx.fill();
    }
  } else if (p.crop === "strawberry") {
    if (st >= 3) {
      ctx.fillStyle = "#e84a6f";
      [[-8, -6], [7, -10], [0, -16]].forEach(function (o) { ctx.beginPath(); ctx.arc(hx + o[0], topY + 16 + o[1], 4.5, 0, 6.2832); ctx.fill(); });
    }
  } else if (p.crop === "tulip") {
    if (st >= 3) {
      ctx.fillStyle = c.color;
      ctx.beginPath(); ctx.moveTo(hx - 6, topY); ctx.quadraticCurveTo(hx - 7, topY - 12, hx, topY - 12); ctx.quadraticCurveTo(hx + 7, topY - 12, hx + 6, topY); ctx.closePath(); ctx.fill();
      if (st >= 4) { ctx.fillStyle = "rgba(255,255,255,.5)"; ctx.beginPath(); ctx.arc(hx - 2, topY - 6, 2, 0, 6.2832); ctx.fill(); }
    }
  }
}

function drawWell() {
  var x = 622, y = 300;
  ctx.fillStyle = "#8d99ae";
  ctx.beginPath(); ctx.arc(x, y, 34, 0, 6.2832); ctx.fill();
  ctx.fillStyle = "#2e6da4";
  ctx.beginPath(); ctx.arc(x, y, 25, 0, 6.2832); ctx.fill();
  ctx.fillStyle = "#6c757d";
  for (var i = 0; i < 8; i++) { var a = i * (Math.PI * 2 / 8); ctx.fillRect(x + Math.cos(a) * 29 - 5, y + Math.sin(a) * 29 - 5, 10, 10); }
  ctx.strokeStyle = "#8a5a2b"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x - 30, y - 28); ctx.lineTo(x - 30, y - 62); ctx.moveTo(x + 30, y - 28); ctx.lineTo(x + 30, y - 62); ctx.stroke();
  ctx.fillStyle = "#a9743f";
  ctx.beginPath(); ctx.moveTo(x - 42, y - 58); ctx.lineTo(x, y - 84); ctx.lineTo(x + 42, y - 58); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#3a2c18"; ctx.font = "bold 12px sans-serif"; ctx.textAlign = "center";
  ctx.fillText("SUMUR", x, y + 52);
  ctx.textAlign = "left";
}

function drawScarecrow() {
  var x = 622, y = 460;
  ctx.strokeStyle = "#8a5a2b"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x, y - 58); ctx.lineTo(x, y + 8); ctx.moveTo(x - 26, y - 34); ctx.lineTo(x + 26, y - 34); ctx.stroke();
  ctx.fillStyle = "#f2c230";
  ctx.beginPath(); ctx.moveTo(x - 22, y - 58); ctx.lineTo(x + 22, y - 58); ctx.lineTo(x, y - 76); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffdbac"; ctx.beginPath(); ctx.arc(x, y - 46, 11, 0, 6.2832); ctx.fill();
  ctx.fillStyle = "#3e7a2e"; ctx.fillRect(x - 18, y - 34, 36, 26);
  ctx.fillStyle = "#ffd93d";
  ctx.beginPath(); ctx.arc(x - 16, y + 8, 5, 0, 6.2832); ctx.arc(x + 16, y + 8, 5, 0, 6.2832); ctx.fill();
}

function drawCritters(t) {
  critters.forEach(function (cr) {
    var x = cr.bx + Math.sin(t * cr.sp + cr.ph) * 46;
    var y = cr.by + Math.cos(t * cr.sp * 1.3 + cr.ph) * 22;
    if (cr.kind === "butterfly") {
      var flap = Math.sin(t * 10 + cr.ph) * 0.6 + 0.4;
      ctx.fillStyle = cr.col;
      ctx.beginPath(); ctx.ellipse(x - 5 * flap, y, 6, 9, -0.4, 0, 6.2832); ctx.fill();
      ctx.beginPath(); ctx.ellipse(x + 5 * flap, y, 6, 9, 0.4, 0, 6.2832); ctx.fill();
      ctx.fillStyle = "#3a2c18"; ctx.beginPath(); ctx.arc(x, y, 2.5, 0, 6.2832); ctx.fill();
    } else {
      ctx.fillStyle = "#f2c230";
      ctx.beginPath(); ctx.ellipse(x, y, 7, 5, 0, 0, 6.2832); ctx.fill();
      ctx.strokeStyle = "#3a2c18"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.moveTo(x - 2, y - 4); ctx.lineTo(x - 2, y + 4); ctx.moveTo(x + 2, y - 4); ctx.lineTo(x + 2, y + 4); ctx.stroke();
      ctx.fillStyle = "rgba(255,255,255,.8)";
      ctx.beginPath(); ctx.ellipse(x - 2, y - 6, 4, 2.5, -0.5, 0, 6.2832); ctx.fill();
    }
  });
}

function drawFrame(t) {
  ctx.fillStyle = "#8a5a2b";
  ctx.beginPath(); ctx.roundRect(14, 168, 552, 372, 12); ctx.fill();
  ctx.fillStyle = "#b98a56";
  ctx.beginPath(); ctx.roundRect(18, 172, 544, 364, 10); ctx.fill();
  for (var i = 0; i < S.plots.length; i++) {
    var r = Math.floor(i / COLS), c = i % COLS;
    drawPlot(S.plots[i], GRID_X + c * (PLOT + GAP), GRID_Y + r * (PLOT + GAP), t);
  }
  // sorot petak di bawah kursor
  if (mouse.inside) {
    var hit = plotAt(mouse.x, mouse.y);
    if (hit) {
      ctx.strokeStyle = "rgba(255,255,255,.9)"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.roundRect(hit.x, hit.y, PLOT, PLOT, 8); ctx.stroke();
    }
    if (S.tool === "can") {
      ctx.save();
      ctx.translate(mouse.x + 14, mouse.y - 6);
      ctx.scale(1.4, 1.4);
      ctx.fillStyle = "#4aa3df"; ctx.strokeStyle = "#2e6da4"; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.rect(0, 0, 16, 12); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(16, 3); ctx.lineTo(24, -3); ctx.stroke();
      ctx.restore();
    }
  }
  drawWell();
  drawScarecrow();
  // bunga hias di tepi kanan bawah
  ["#ff8fb3", "#c65fd6", "#f2c230"].forEach(function (col, i) {
    var fx = 592 + i * 34, fy = 556;
    ctx.fillStyle = col;
    for (var p = 0; p < 5; p++) { var a = p * (Math.PI * 2 / 5); ctx.beginPath(); ctx.arc(fx + Math.cos(a) * 5, fy + Math.sin(a) * 5, 4, 0, 6.2832); ctx.fill(); }
    ctx.fillStyle = "#ffd93d"; ctx.beginPath(); ctx.arc(fx, fy, 3.5, 0, 6.2832); ctx.fill();
  });
}

function drawParticles(dt) {
  for (var i = particles.length - 1; i >= 0; i--) {
    var pt = particles[i];
    pt.x += pt.vx; pt.y += pt.vy; pt.vy += 0.08; pt.life -= dt * 1.4;
    if (pt.life <= 0) { particles.splice(i, 1); continue; }
    ctx.globalAlpha = clamp(pt.life, 0, 1);
    ctx.fillStyle = pt.color;
    ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, 6.2832); ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (var j = floats.length - 1; j >= 0; j--) {
    var f = floats[j];
    f.y -= dt * 34; f.life -= dt * 0.8;
    if (f.life <= 0) { floats.splice(j, 1); continue; }
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.fillStyle = f.color; ctx.font = "bold 15px sans-serif"; ctx.textAlign = "center";
    ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1; ctx.textAlign = "left";
}

/* --------------------------- Loop & render ------------------------------- */

var lastNow = 0;
function loop(now) {
  var dt = lastNow ? Math.min(0.05, (now - lastNow) / 1000) : 0.016;
  lastNow = now;
  var t = now / 1000;
  var season = seasonOf(S.day);
  var g = ctx.createLinearGradient(0, 0, 0, 600);
  g.addColorStop(0, season.ground); g.addColorStop(1, "#6da34f");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  drawSky(timeOfDay(now), now);
  drawFrame(t);
  drawCritters(t);
  drawParticles(dt);
  requestAnimationFrame(loop);
}

/* ------------------------------ Adegan ----------------------------------- */
/* ?scene=cover|plant|harvest|autumn memuat kebun contoh yang sudah disiapkan
 * supaya tangkapan layar menunjukkan tiap momen permainan. Keadaan ini
 * dimuat lewat jalur state yang sama dengan permainan biasa. */

function setPlot(i, crop, growth, wet) {
  var p = S.plots[i];
  p.tilled = true; p.wet = !!wet; p.crop = crop || null; p.growth = growth || 0;
  p.ready = !!crop && p.growth >= CROPS[crop].days;
}
function loadScene(name) {
  S = newState();
  if (name === "cover") {
    S.day = 3; S.coins = 125; S.energy = 14; S.water = 7; S.weather = "sunny"; S.fixedTime = 0.35;
    S.seeds = { carrot: 5, tomato: 3, sunflower: 4, tulip: 2, strawberry: 1, pumpkin: 1 };
    S.harvest = { carrot: 4, tomato: 2, sunflower: 1, tulip: 0, strawberry: 0, pumpkin: 0 };
    S.tool = "can"; S.seedSel = "carrot";
    setPlot(0, "carrot", 2, true); setPlot(1, "tomato", 2.4, true); setPlot(2, "sunflower", 1.5, false);
    setPlot(3, "tulip", 2, true); setPlot(4, "strawberry", 2.6, true); setPlot(5, "pumpkin", 1, false);
    setPlot(6, "carrot", 1, true); setPlot(7, "tomato", 3, true); setPlot(8, "sunflower", 3, true);
    setPlot(9, "tulip", 0.5, false); setPlot(10, "strawberry", 1.5, true); setPlot(11, "pumpkin", 3, true);
    setPlot(12, "carrot", 0.4, false); setPlot(13, "tomato", 1.2, true); setPlot(14, "sunflower", 2.2, true);
    setPlot(15, "tulip", 2, true); setPlot(16, "strawberry", 3, true); setPlot(17, "pumpkin", 0.6, false);
    setPlot(18, "carrot", 2, true); setPlot(19, "tomato", 0.8, false); setPlot(20, "sunflower", 1, true);
    setPlot(21, "tulip", 1.4, true); setPlot(22, "strawberry", 0.6, false); setPlot(23, "pumpkin", 2, true);
    S.quest = { kind: "harvest", crop: "tomato", need: 3, have: 1, reward: 25, text: "Panen 3 Tomat", done: false };
  } else if (name === "plant") {
    S.day = 1; S.coins = 40; S.energy = 18; S.water = 10; S.weather = "sunny"; S.fixedTime = 0.3;
    S.seeds = { carrot: 5, tomato: 1, sunflower: 2, tulip: 0, strawberry: 0, pumpkin: 0 };
    S.tool = "seed"; S.seedSel = "carrot";
    for (var i = 0; i < 6; i++) { S.plots[i].tilled = true; S.plots[i].wet = i % 2 === 0; }
    setPlot(0, "carrot", 0.2, true); setPlot(1, "carrot", 0.1, false);
    S.quest = { kind: "plant", crop: "carrot", need: 3, have: 1, reward: 15, text: "Tanam 3 benih apa pun", done: false };
  } else if (name === "harvest") {
    S.day = 5; S.coins = 180; S.energy = 12; S.water = 6; S.weather = "sunny"; S.fixedTime = 0.5;
    S.seeds = { carrot: 2, tomato: 2, sunflower: 1, tulip: 3, strawberry: 0, pumpkin: 1 };
    S.harvest = { carrot: 5, tomato: 3, sunflower: 0, tulip: 1, strawberry: 2, pumpkin: 0 };
    S.tool = "harvest"; S.seedSel = "tomato";
    setPlot(0, "carrot", 2, false); setPlot(1, "tomato", 3, false); setPlot(2, "sunflower", 3, true);
    setPlot(3, "tulip", 2, false); setPlot(4, "strawberry", 3, false); setPlot(5, "pumpkin", 2, true);
    setPlot(6, "carrot", 2, true); setPlot(7, "tomato", 3, false); setPlot(8, "sunflower", 1.6, false);
    setPlot(9, "tulip", 2, false); setPlot(10, "strawberry", 1.4, true); setPlot(11, "pumpkin", 3.2, false);
    setPlot(12, "carrot", 1, true); setPlot(13, "tomato", 1.8, true); setPlot(14, "sunflower", 3, false);
    setPlot(15, "tulip", 2, false); setPlot(16, "strawberry", 3, false); setPlot(17, "pumpkin", 1, true);
    setPlot(18, "carrot", 2, false); setPlot(19, "tomato", 2.4, false); setPlot(20, "sunflower", 2, true);
    setPlot(21, "tulip", 0.8, false); setPlot(22, "strawberry", 2.2, true); setPlot(23, "pumpkin", 4, false);
    S.quest = { kind: "harvest", crop: "carrot", need: 3, have: 3, reward: 25, text: "Panen 3 Wortel", done: true };
  } else if (name === "autumn") {
    S.day = 16; S.coins = 240; S.energy = 16; S.water = 8; S.weather = "cloudy"; S.fixedTime = 0.85;
    S.seeds = { carrot: 2, tomato: 1, sunflower: 0, tulip: 1, strawberry: 2, pumpkin: 3 };
    S.harvest = { carrot: 3, tomato: 4, sunflower: 2, tulip: 0, strawberry: 1, pumpkin: 1 };
    S.tool = "can"; S.seedSel = "pumpkin";
    setPlot(0, "pumpkin", 4, true); setPlot(1, "pumpkin", 4, false); setPlot(2, "tomato", 2.6, true);
    setPlot(3, "carrot", 1.2, false); setPlot(4, "pumpkin", 3.4, true); setPlot(5, "sunflower", 2.4, false);
    setPlot(6, "tomato", 3, true); setPlot(7, "pumpkin", 4, true); setPlot(8, "carrot", 2, false);
    setPlot(9, "strawberry", 2.2, true); setPlot(10, "pumpkin", 2.8, false); setPlot(11, "tomato", 1.5, true);
    setPlot(12, "pumpkin", 4, false); setPlot(13, "carrot", 0.8, true); setPlot(14, "sunflower", 3, false);
    setPlot(15, "pumpkin", 3.6, true); setPlot(16, "tomato", 2.8, false); setPlot(17, "strawberry", 3, true);
    setPlot(18, "pumpkin", 4, true); setPlot(19, "carrot", 1.6, false); setPlot(20, "tomato", 3, true);
    setPlot(21, "pumpkin", 2.2, false); setPlot(22, "sunflower", 1.8, true); setPlot(23, "carrot", 2, false);
    S.quest = { kind: "harvest", crop: "pumpkin", need: 2, have: 0, reward: 30, text: "Panen 2 Labu", done: false };
  } else {
    return false;
  }
  return true;
}

/* ------------------------------ Input ------------------------------------ */

function canvasPos(e) {
  var r = canvas.getBoundingClientRect();
  return { x: (e.clientX - r.left) * (canvas.width / r.width), y: (e.clientY - r.top) * (canvas.height / r.height) };
}
canvas.addEventListener("click", function (e) {
  audio();
  var p = canvasPos(e);
  var dx = p.x - 622, dy = p.y - 300;
  if (dx * dx + dy * dy < 45 * 45) { refill(); return; }
  var hit = plotAt(p.x, p.y);
  if (hit) actOnPlot(S.plots[hit.idx]);
});
canvas.addEventListener("mousemove", function (e) {
  var p = canvasPos(e);
  mouse.x = p.x; mouse.y = p.y; mouse.inside = true;
});
canvas.addEventListener("mouseleave", function () { mouse.inside = false; });

document.addEventListener("keydown", function (e) {
  if (e.key === "1") { S.tool = "hoe"; updateHUD(); }
  else if (e.key === "2") { S.tool = "seed"; updateHUD(); }
  else if (e.key === "3") { S.tool = "can"; updateHUD(); }
  else if (e.key === "4") { S.tool = "harvest"; updateHUD(); }
  else if (e.key === "q" || e.key === "Q") {
    var i = CROP_KEYS.indexOf(S.seedSel);
    S.seedSel = CROP_KEYS[(i + 1) % CROP_KEYS.length];
    S.tool = "seed";
    toast("Benih dipilih: " + CROPS[S.seedSel].name);
    updateHUD();
  }
  else if (e.key === "r" || e.key === "R") refill();
  else if (e.key === "m" || e.key === "M") { S.muted = !S.muted; updateHUD(); }
  else if (e.key === " ") { e.preventDefault(); sleep(); }
});

$("refill").addEventListener("click", function () { audio(); refill(); });
$("sleep").addEventListener("click", function () { audio(); sleep(); });
$("mute").addEventListener("click", function () { S.muted = !S.muted; updateHUD(); });
$("sell-all").addEventListener("click", function () { audio(); sellAll(); });

/* -------------------------------- Init ----------------------------------- */

(function init() {
  var scene = null;
  try { scene = new URLSearchParams(window.location.search).get("scene"); } catch (e) { scene = null; }
  if (scene) {
    if (!loadScene(scene)) { S.weather = weatherFor(S.day); S.quest = makeQuest(S.day); }
  } else {
    S.weather = weatherFor(S.day);
    S.quest = makeQuest(S.day);
  }
  updateHUD();
  requestAnimationFrame(loop);
})();

/* Kait untuk pengujian otomatis (bukan bagian dari permainan). */
window.KebunMentari = { state: function () { return S; }, crops: CROPS, seasons: SEASONS };
