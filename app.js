"use strict";

const STORAGE_KEY = "expense-tracker.v1";
const THEME_KEY = "expense-tracker.theme";
const PLAN_KEY = "expense-tracker.plan.v1";
const DISABLED_KEY = "expense-tracker.disabledCats.v1";

const CATEGORIES = [
  { id: "food",      name: "Продукты",     emoji: "🛒", color: "#4f6df5" },
  { id: "cafe",      name: "Кафе",         emoji: "☕", color: "#f59e0b" },
  { id: "transport", name: "Транспорт",    emoji: "🚌", color: "#10b981" },
  { id: "home",      name: "Дом",          emoji: "🏠", color: "#8b5cf6" },
  { id: "health",    name: "Здоровье",     emoji: "💊", color: "#ef4444" },
  { id: "fun",       name: "Развлечения",  emoji: "🎬", color: "#ec4899" },
  { id: "clothes",   name: "Одежда",       emoji: "👕", color: "#06b6d4" },
  { id: "other",     name: "Другое",       emoji: "📦", color: "#6b7280" },
];

const CAT_BY_ID = Object.fromEntries(CATEGORIES.map(c => [c.id, c]));

let state = {
  transactions: [],
  selectedCategory: CATEGORIES[0].id,
  disabledCats: [],
};

/* ---------- утилиты ---------- */

const $ = sel => document.querySelector(sel);

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) state.transactions = JSON.parse(raw) || [];
  } catch (e) {
    state.transactions = [];
  }
  try {
    const d = localStorage.getItem(DISABLED_KEY);
    state.disabledCats = d ? JSON.parse(d) : [];
  } catch (e) {
    state.disabledCats = [];
  }
  state.disabledCats = state.disabledCats.filter(id => CATEGORIES.some(c => c.id === id) && id !== "other");
}

function saveDisabled() {
  localStorage.setItem(DISABLED_KEY, JSON.stringify(state.disabledCats));
}

function catEnabled(id) {
  return !state.disabledCats.includes(id);
}

function activeCats() {
  return CATEGORIES.filter(c => catEnabled(c.id));
}

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.transactions));
}

function fmt(n) {
  const sign = n < 0 ? "-" : "";
  const digits = String(Math.abs(Math.round(n)));
  return sign + digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".") + " ₽";
}

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function periodStart(period) {
  const now = new Date();
  if (period === "week") {
    const d = new Date(now);
    d.setDate(d.getDate() - 6);
    return d.toISOString().slice(0, 10);
  }
  if (period === "month") {
    return new Date(now.getFullYear(), now.getMonth(), 1).toISOString().slice(0, 10);
  }
  if (period === "year") {
    return new Date(now.getFullYear(), 0, 1).toISOString().slice(0, 10);
  }
  return "0000-01-01";
}

function dateLabel(iso) {
  const d = new Date(iso + "T00:00:00");
  const today = todayISO();
  const yesterday = todayISO(-1);
  if (iso === today) return "Сегодня";
  if (iso === yesterday) return "Вчера";
  return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
}

function toast(msg) {
  const el = $("#toast");
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 1800);
}

/* ---------- данные ---------- */

function filtered() {
  const from = periodStart(currentPeriod);
  return state.transactions
    .filter(t => t.date >= from)
    .sort((a, b) => b.date.localeCompare(a.date) || b.id - a.id);
}

function summarize(list) {
  const total = list.reduce((s, t) => s + t.amount, 0);
  const byCat = {};
  for (const t of list) byCat[t.category] = (byCat[t.category] || 0) + t.amount;
  const avg = list.length ? total / list.length : 0;
  const byDay = {};
  for (const t of list) byDay[t.date] = (byDay[t.date] || 0) + t.amount;
  const maxDay = Object.values(byDay).reduce((m, v) => Math.max(m, v), 0);
  return { total, byCat, avg, count: list.length, maxDay, byDay };
}

/* ---------- тема ---------- */

function initTheme() {
  let theme = localStorage.getItem(THEME_KEY);
  if (!theme) {
    theme = matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  document.documentElement.dataset.theme = theme;
}

function toggleTheme() {
  const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
  document.documentElement.dataset.theme = next;
  localStorage.setItem(THEME_KEY, next);
  drawChart();
}

/* ---------- рендер ---------- */

let currentPeriod = "month";

function render() {
  const list = filtered();
  const s = summarize(list);

  $("#monthTotal").textContent = fmt(s.total);
  $("#statAvg").textContent = fmt(s.avg);
  $("#statCount").textContent = s.count;
  $("#statMax").textContent = fmt(s.maxDay);
  $("#chartTotal").textContent = fmt(s.total);

  renderLegend(s.byCat, s.total);
  renderList(list);
  renderBars(s.byDay);
  renderRank(s.byCat, s.total);
  drawChart(s.byCat, s.total);
  renderPlan();
}

function renderLegend(byCat, total) {
  const el = $("#legend");
  const cats = activeCats()
    .map(c => [c, byCat[c.id] || 0])
    .filter(([, v]) => v > 0)
    .sort((a, b) => b[1] - a[1]);

  el.innerHTML = cats.map(([c, v]) => `
    <li>
      <span class="legend__dot" style="background:${c.color}"></span>
      <span class="legend__name">${c.name}</span>
      <span class="legend__sum">${fmt(v)}</span>
      <span class="legend__pct">${total ? Math.round(v / total * 100) : 0}%</span>
    </li>
  `).join("");

  if (!cats.length) {
    el.innerHTML = `<li style="justify-content:center;color:var(--text-2)">Нет данных за период</li>`;
  }
}

function renderList(list) {
  const el = $("#txList");
  const shown = list.slice(0, 12);
  el.innerHTML = shown.map(t => {
    const c = CAT_BY_ID[t.category] || CAT_BY_ID.other;
    return `
      <li class="tx" data-id="${t.id}">
        <div class="tx__icon" style="background:${c.color}22">${c.emoji}</div>
        <div class="tx__info">
          <div class="tx__cat">${c.name}</div>
          ${t.note ? `<div class="tx__note">${escapeHtml(t.note)}</div>` : ""}
        </div>
        <div class="tx__right">
          <div class="tx__sum">${fmt(t.amount)}</div>
          <div class="tx__date">${dateLabel(t.date)}</div>
        </div>
      </li>
    `;
  }).join("");

  el.querySelectorAll(".tx").forEach(li => {
    li.addEventListener("contextmenu", e => {
      e.preventDefault();
      removeTx(Number(li.dataset.id));
    });
    let pressTimer;
    li.addEventListener("touchstart", () => {
      pressTimer = setTimeout(() => removeTx(Number(li.dataset.id)), 600);
    }, { passive: true });
    li.addEventListener("touchend", () => clearTimeout(pressTimer));
    li.addEventListener("touchmove", () => clearTimeout(pressTimer));
  });

  $("#emptyState").style.display = list.length ? "none" : "block";
  $("#clearAll").style.display = state.transactions.length ? "inline" : "none";
}

function escapeHtml(s) {
  const div = document.createElement("div");
  div.textContent = s;
  return div.innerHTML;
}

function removeTx(id) {
  state.transactions = state.transactions.filter(t => t.id !== id);
  save();
  render();
  toast("Запись удалена");
}

function renderBars(byDay) {
  const el = $("#bars");
  let days;

  if (currentPeriod === "week") {
    days = [];
    for (let i = 6; i >= 0; i--) days.push(todayISO(-i));
  } else if (currentPeriod === "month") {
    const now = new Date();
    const last = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    days = [];
    for (let i = last - 13; i <= last; i++) {
      const d = new Date(now.getFullYear(), now.getMonth(), i);
      days.push(d.toISOString().slice(0, 10));
    }
  } else {
    const now = new Date();
    days = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      days.push(d.toISOString().slice(0, 10));
    }
  }

  const max = Math.max(1, ...days.map(d => byDay[d] || 0));

  el.innerHTML = days.map(d => {
    const v = byDay[d] || 0;
    const h = Math.round(v / max * 100);
    const label = currentPeriod === "month"
      ? String(Number(d.slice(8, 10)))
      : new Date(d + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
    return `
      <div class="bar-col" title="${new Date(d + "T00:00:00").toLocaleDateString("ru-RU", { day: "numeric", month: "long" })}: ${fmt(v)}">
        <div class="bar-fill" style="height:${Math.max(h, v ? 4 : 2)}%"></div>
        <span class="bar-label">${label}</span>
      </div>
    `;
  }).join("");
}

function renderRank(byCat, total) {
  const el = $("#rank");
  const cats = activeCats()
    .map(c => [c, byCat[c.id] || 0])
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6);
  const max = Math.max(1, ...cats.map(([, v]) => v));

  el.innerHTML = cats.map(([c, v]) => `
    <div class="rank__row">
      <div class="rank__top">
        <span class="rank__name">${c.emoji} ${c.name}</span>
        <span class="rank__sum">${fmt(v)}</span>
      </div>
      <div class="rank__track">
        <div class="rank__fill" style="width:${v / max * 100}%;background:${c.color}"></div>
      </div>
    </div>
  `).join("");
}

/* ---------- диаграмма ---------- */

function drawChart(byCat, total) {
  const canvas = $("#donutChart");
  const ctx = canvas.getContext("2d");
  const dpr = window.devicePixelRatio || 1;
  const size = 260;
  canvas.width = size * dpr;
  canvas.height = size * dpr;
  ctx.scale(dpr, dpr);
  ctx.clearRect(0, 0, size, size);

  const cats = activeCats().map(c => [c, byCat ? (byCat[c.id] || 0) : 0]).filter(([, v]) => v > 0);
  const cx = size / 2, cy = size / 2, r = size / 2 - 14, w = 26;

  if (!cats.length) {
    ctx.beginPath();
    ctx.arc(cx, cy, r - w / 2, 0, Math.PI * 2);
    ctx.strokeStyle = getComputedStyle(document.documentElement).getPropertyValue("--surface-2");
    ctx.lineWidth = w;
    ctx.stroke();
    return;
  }

  let angle = -Math.PI / 2;
  const gap = 0.02;

  for (const [c, v] of cats) {
    const slice = v / total * (Math.PI * 2);
    ctx.beginPath();
    ctx.arc(cx, cy, r - w / 2, angle + gap / 2, angle + slice - gap / 2);
    ctx.strokeStyle = c.color;
    ctx.lineWidth = w;
    ctx.lineCap = "round";
    ctx.stroke();
    angle += slice;
  }
}

/* ---------- план бюджета ---------- */

const PLAN_DEFS = {
  base: {
    food: 0.32, cafe: 0.06, transport: 0.05, home: 0.08,
    health: 0.06, fun: 0.08, clothes: 0.05,
  },
  lowIncome: {
    food: 0.44, cafe: 0.02, transport: 0.04, home: 0.07,
    health: 0.05, fun: 0.02, clothes: 0.03,
  },
};

const DEPENDENT_BUDGET_SHARE = 0.10;
const CUSHION_TARGET_MONTHS = 6;

function cushionMonths() {
  const m = parseInt(planState.cushionMonths, 10);
  return Number.isFinite(m) && m >= 1 && m <= 12 ? m : CUSHION_TARGET_MONTHS;
}
/* ---------- города: офлайн-база + Яндекс ---------- */

const CITIES = [
  { name: "Москва", region: "Москва", pop: 13100000, lat: 55.7558, lon: 37.6173 },
  { name: "Санкт-Петербург", region: "Санкт-Петербург", pop: 5600000, lat: 59.9311, lon: 30.3609 },
  { name: "Новосибирск", region: "Новосибирская обл.", pop: 1630000, lat: 55.0084, lon: 82.9357 },
  { name: "Екатеринбург", region: "Свердловская обл.", pop: 1544000, lat: 56.8389, lon: 60.6057 },
  { name: "Казань", region: "Татарстан", pop: 1314000, lat: 55.7963, lon: 49.1088 },
  { name: "Нижний Новгород", region: "Нижегородская обл.", pop: 1228000, lat: 56.3269, lon: 44.0059 },
  { name: "Челябинск", region: "Челябинская обл.", pop: 1183000, lat: 55.1606, lon: 61.4026 },
  { name: "Самара", region: "Самарская обл.", pop: 1163000, lat: 53.1959, lon: 50.1002 },
  { name: "Омск", region: "Омская обл.", pop: 1126000, lat: 54.9885, lon: 73.3247 },
  { name: "Ростов-на-Дону", region: "Ростовская обл.", pop: 1142000, lat: 47.2357, lon: 39.7015 },
  { name: "Уфа", region: "Башкортостан", pop: 1141000, lat: 54.7388, lon: 55.9721 },
  { name: "Красноярск", region: "Красноярский край", pop: 1188000, lat: 55.0302, lon: 82.9204 },
  { name: "Воронеж", region: "Воронежская обл.", pop: 1057000, lat: 47.2222, lon: 39.7203 },
  { name: "Пермь", region: "Пермский край", pop: 1046000, lat: 56.2346, lon: 43.3303 },
  { name: "Волгоград", region: "Волгоградская обл.", pop: 1004000, lat: 48.708, lon: 44.5133 },
  { name: "Краснодар", region: "Краснодарский край", pop: 1099000, lat: 45.0355, lon: 38.9753 },
  { name: "Тюмень", region: "Тюменская обл.", pop: 847000, lat: 57.153, lon: 65.5343 },
  { name: "Саратов", region: "Саратовская обл.", pop: 883000, lat: 53.1959, lon: 46.0169 },
  { name: "Тольятти", region: "Самарская обл.", pop: 684000, lat: 53.5303, lon: 49.3461 },
  { name: "Ижевск", region: "Удмуртия", pop: 646000, lat: 53.2045, lon: 43.8557 },
  { name: "Барнаул", region: "Алтайский край", pop: 622000, lat: 53.3489, lon: 83.7764 },
  { name: "Ульяновск", region: "Ульяновская обл.", pop: 625000, lat: 54.3142, lon: 48.4031 },
  { name: "Иркутск", region: "Иркутская обл.", pop: 617000, lat: 52.2871, lon: 104.3050 },
  { name: "Хабаровск", region: "Хабаровский край", pop: 610000, lat: 48.4802, lon: 135.0719 },
  { name: "Ярославль", region: "Ярославская обл.", pop: 577000, lat: 59.2269, lon: 39.7308 },
  { name: "Владивосток", region: "Приморский край", pop: 600000, lat: 43.1155, lon: 131.8855 },
  { name: "Махачкала", region: "Дагестан", pop: 623000, lat: 42.9849, lon: 47.5047 },
  { name: "Томск", region: "Томская обл.", pop: 568000, lat: 56.4846, lon: 84.9476 },
  { name: "Оренбург", region: "Оренбургская обл.", pop: 548000, lat: 51.7727, lon: 55.6257 },
  { name: "Кемерово", region: "Кемеровская обл.", pop: 556000, lat: 55.3547, lon: 86.0873 },
  { name: "Новокузнецк", region: "Кемеровская обл.", pop: 544000, lat: 55.4475, lon: 86.0649 },
  { name: "Рязань", region: "Рязанская обл.", pop: 538000, lat: 54.7431, lon: 39.7431 },
  { name: "Астрахань", region: "Астраханская обл.", pop: 524000, lat: 46.3497, lon: 48.0408 },
  { name: "Пенза", region: "Пензенская обл.", pop: 511000, lat: 53.2007, lon: 45.0046 },
  { name: "Липецк", region: "Липецкая обл.", pop: 530000, lat: 50.6239, lon: 39.6336 },
  { name: "Тула", region: "Тульская обл.", pop: 466000, lat: 54.1961, lon: 37.6182 },
  { name: "Киров", region: "Кировская обл.", pop: 544000, lat: 58.6035, lon: 49.6679 },
  { name: "Чебоксары", region: "Чувашия", pop: 500000, lat: 56.1439, lon: 47.2489 },
  { name: "Калининград", region: "Калининградская обл.", pop: 498000, lat: 54.7104, lon: 20.4522 },
  { name: "Брянск", region: "Брянская обл.", pop: 415000, lat: 53.2521, lon: 34.3717 },
  { name: "Курск", region: "Курская обл.", pop: 440000, lat: 51.7373, lon: 39.2087 },
  { name: "Иваново", region: "Ивановская обл.", pop: 401000, lat: 57.0004, lon: 40.7955 },
  { name: "Тверь", region: "Тверская обл.", pop: 420000, lat: 56.8587, lon: 35.9176 },
  { name: "Ставрополь", region: "Ставропольский край", pop: 451000, lat: 45.0428, lon: 41.9734 },
  { name: "Белгород", region: "Белгородская обл.", pop: 340000, lat: 50.5979, lon: 36.5859 },
  { name: "Сочи", region: "Краснодарский край", pop: 466000, lat: 43.5855, lon: 39.7231 },
  { name: "Севастополь", region: "Севастополь", pop: 547000, lat: 44.6107, lon: 33.7950 },
  { name: "Владимир", region: "Владимирская обл.", pop: 348000, lat: 55.7512, lon: 40.3921 },
  { name: "Архангельск", region: "Архангельская обл.", pop: 344000, lat: 64.5401, lon: 40.5433 },
  { name: "Сургут", region: "ХМАО", pop: 450000, lat: 61.2540, lon: 73.3962 },
  { name: "Саранск", region: "Мордовия", pop: 320000, lat: 54.1838, lon: 45.1753 },
  { name: "Калуга", region: "Калужская обл.", pop: 340000, lat: 54.5138, lon: 36.2612 },
  { name: "Смоленск", region: "Смоленская обл.", pop: 320000, lat: 54.7818, lon: 32.0401 },
  { name: "Курган", region: "Курганская обл.", pop: 306000, lat: 55.4507, lon: 65.3411 },
  { name: "Орёл", region: "Орловская обл.", pop: 303000, lat: 52.9651, lon: 38.0586 },
  { name: "Вологда", region: "Вологодская обл.", pop: 301000, lat: 55.1264, lon: 40.5378 },
  { name: "Чита", region: "Забайкальский край", pop: 325000, lat: 52.0340, lon: 113.5569 },
  { name: "Якутск", region: "Якутия", pop: 357000, lat: 62.0281, lon: 129.7326 },
  { name: "Кострома", region: "Костромская обл.", pop: 276000, lat: 57.7665, lon: 40.9269 },
  { name: "Псков", region: "Псковская обл.", pop: 193000, lat: 57.8194, lon: 28.3391 },
  { name: "Сергиев Посад", region: "Московская обл.", pop: 100000, lat: 56.3100, lon: 38.1360 },
  { name: "Норильск", region: "Красноярский край", pop: 182000, lat: 69.3558, lon: 88.1893 },
  { name: "Магнитогорск", region: "Челябинская обл.", pop: 413000, lat: 53.4186, lon: 58.9845 },
  { name: "Шахты", region: "Ростовская обл.", pop: 230000, lat: 47.7085, lon: 40.2109 },
  { name: "Нижневартовск", region: "ХМАО", pop: 252000, lat: 60.9344, lon: 76.5531 },
  { name: "Керчь", region: "Крым", pop: 150000, lat: 45.3530, lon: 36.4682 },
  { name: "Нижний Тагил", region: "Свердловская обл.", pop: 448000, lat: 57.9106, lon: 59.9813 },
  { name: "Копейск", region: "Челябинская обл.", pop: 152000, lat: 55.1172, lon: 61.6202 },
  { name: "Батайск", region: "Ростовская обл.", pop: 127000, lat: 47.1387, lon: 39.7529 },
  { name: "Сыктывкар", region: "Коми", pop: 245000, lat: 61.6688, lon: 50.8364 },
  { name: "Ноябрьск", region: "ЯНАО", pop: 107000, lat: 63.1939, lon: 75.4496 },
  { name: "Новый Уренгой", region: "ЯНАО", pop: 107000, lat: 66.0837, lon: 76.6806 },
];

const API_KEY_KEY = "expense-tracker.yandexKey";
const CITY_KEY = "expense-tracker.city.v1";

function cityTier(pop) {
  if (pop >= 3000000) return 1.00;
  if (pop >= 1000000) return 0.82;
  if (pop >= 500000) return 0.72;
  if (pop >= 250000) return 0.64;
  if (pop >= 100000) return 0.58;
  return 0.52;
}

function findCity(name) {
  const q = String(name || "").trim().toLowerCase().replace("ё", "е");
  if (!q) return null;
  return CITIES.find(c => c.name.toLowerCase().replace("ё", "е") === q)
    || CITIES.find(c => c.name.toLowerCase().replace("ё", "е").startsWith(q))
    || null;
}

function nearestCity(lat, lon) {
  let best = null, bestD = Infinity;
  for (const c of CITIES) {
    const dx = (c.lon - lon) * Math.cos((lat + c.lat) / 2 * Math.PI / 180);
    const dy = c.lat - lat;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d < bestD) { bestD = d; best = c; }
  }
  return bestD <= 0.75 ? best : null;
}

function loadApiKey() {
  try { return localStorage.getItem(API_KEY_KEY) || ""; } catch (e) { return ""; }
}

function saveApiKey(k) {
  try { localStorage.setItem(API_KEY_KEY, k); } catch (e) { /* ignore */ }
}

async function yandexSuggest(query, key) {
  const url = "https://geocode-maps.yandex.ru/1.x/?apikey=" + encodeURIComponent(key)
    + "&format=json&results=6&geocode=" + encodeURIComponent(query)
    + "&lang=ru_RU&kind=locality";
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const members = data.response.GeoObjectCollection.featureMember || [];
  return members.map(m => {
    const o = m.GeoObject;
    const pos = o.Point.pos.split(" ");
    let region = o.metaDataProperty.GeocoderMetaData.Address_details
      && o.metaDataProperty.GeocoderMetaData.Address_details.Locality
      ? o.metaDataProperty.GeocoderMetaData.Address_details.Locality.Address : "";
    if (!region) {
      const adm = o.metaDataProperty.GeocoderMetaData.Address;
      region = (adm && adm.formatted) || "";
    }
    const pop = null;
    return {
      name: o.name,
      region,
      lat: parseFloat(pos[1]),
      lon: parseFloat(pos[0]),
      pop,
      source: "yandex",
    };
  });
}

async function yandexReverse(lat, lon, key) {
  const url = "https://geocode-maps.yandex.ru/1.x/?apikey=" + encodeURIComponent(key)
    + "&format=json&results=1&geocode=" + lon.toFixed(5) + "," + lat.toFixed(5)
    + "&lang=ru_RU&kind=locality&sco=latlong";
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const o = data.response.GeoObjectCollection.featureMember[0].GeoObject;
  const pos = o.Point.pos.split(" ");
  return {
    name: o.name,
    region: o.metaDataProperty.GeocoderMetaData.Address.formatted || "",
    lat,
    lon,
    pop: null,
    source: "yandex",
  };
}

let city = { name: "", region: "", pop: null, lat: null, lon: null, source: "" };

function loadCity() {
  try {
    const raw = localStorage.getItem(CITY_KEY);
    if (raw) city = Object.assign(city, JSON.parse(raw));
  } catch (e) { /* ignore */ }
}

function saveCity() {
  localStorage.setItem(CITY_KEY, JSON.stringify(city));
}

let planState = {
  income: "", housing: "own", housingPay: "", utilities: "",
  car: "no", carCost: "", dependents: "", saveMode: "0", saveAmount: "",
  cushionMonths: 6,
  obligations: [],
};

function loadPlan() {
  try {
    const raw = localStorage.getItem(PLAN_KEY);
    if (!raw) return;
    const p = JSON.parse(raw);
    if (p && typeof p === "object") {
      planState = Object.assign({}, planState, p);
      planState.obligations = Array.isArray(p.obligations) ? p.obligations : [];
    }
  } catch (e) {
    planState.obligations = [];
  }
}

function savePlan() {
  localStorage.setItem(PLAN_KEY, JSON.stringify(planState));
}

function numOrZero(v) {
  const n = parseFloat(String(v).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function buildPlan() {
  const income = numOrZero(planState.income);
  if (!income) return null;

  const obligations = (planState.obligations || [])
    .map(o => ({ name: String(o.name || "").trim() || "Платёж", amount: numOrZero(o.amount) }))
    .filter(o => o.amount > 0);

  const tier = city && city.pop ? cityTier(city.pop) : 0.72;
  const housingPay = numOrZero(planState.housingPay);
  const housingDefault = planState.housing === "rent" ? income * 0.28 * tier
    : planState.housing === "mortgage" ? income * 0.32 * Math.max(tier, 0.8) : 0;
  const housingTotal = housingPay || housingDefault;
  const utilities = numOrZero(planState.utilities) || income * 0.08 * (2 - tier);
  const carCost = planState.car === "yes" ? (numOrZero(planState.carCost) || income * 0.06) : 0;
  const dependents = Math.min(9, Math.max(0, parseInt(planState.dependents, 10) || 0));
  const depBudget = dependents * income * DEPENDENT_BUDGET_SHARE;
  const obligTotal = obligations.reduce((s, o) => s + o.amount, 0);

  let savings = planState.saveMode === "custom"
    ? numOrZero(planState.saveAmount)
    : income * (parseInt(planState.saveMode, 10) || 0) / 100;
  savings = Math.min(savings, income);

  const fixed = housingTotal + utilities + carCost + depBudget + obligTotal + savings;
  const flexible = Math.max(0, income - fixed);

  const profile = income < 45000 ? PLAN_DEFS.lowIncome : PLAN_DEFS.base;
  const plan = {};
  let planSum = 0;
  for (const [cat, share] of Object.entries(profile)) {
    plan[cat] = Math.round(flexible * share);
    planSum += plan[cat];
  }
  plan.other = Math.max(0, Math.round(flexible - planSum));

  return { income, fixed, flexible, housingTotal, utilities, carCost, depBudget, obligTotal, obligations, savings, plan };
}

function planWarnings(r) {
  const w = [];
  const inc = r.income;

  const mand = Math.max(0, r.fixed - r.savings);
  const mandLoad = mand / inc;
  if (mand > inc) {
    w.push({ type: "bad", text: "Обязательные платежи (жильё, ЖКУ, авто, долги) превышают доход — план не сходится. Сначала сокращайте фикс: накопления подключатся позже." });
  } else if (mandLoad > 0.8) {
    w.push({ type: "bad", text: "Обязательные платежи съедают более 80% дохода — на жизнь остаётся " + fmt(Math.round(r.flexible)) + ". Ищите, где сжать: жильё, авто, обязательства." });
  } else if (mandLoad > 0.6 && r.savings > 0) {
    w.push({ type: "bad", text: "Обязательная нагрузка выше 60% дохода — откладывать " + fmt(Math.round(r.savings)) + " сейчас рискованно: сначала сожмите фикс, потом наращивайте накопления." });
  } else if (mandLoad <= 0.6) {
    w.push({ type: "good", text: "Устойчивая структура: обязательные платежи (без накоплений) занимают " + Math.round(mandLoad * 100) + "% дохода." });
  }

  if (r.flexible > 0 && r.flexible < inc * 0.15) {
    w.push({ type: "bad", text: "На повседневные траты остаётся менее 15% дохода (" + fmt(Math.round(r.flexible)) + ") — этого едва хватит на еду и транспорт." });
  }

  if (r.savings > 0) {
    const cushion = cushionTarget(r, cushionMonths());
    const months = Math.ceil(cushion / r.savings);
    if (months > 24) {
      w.push({ type: "bad", text: "Подушка (" + cushionMonths() + " мес. жизни = " + fmt(cushion) + ") соберётся за " + months + " мес. — стоит поднять процент накоплений." });
    } else {
      w.push({ type: "good", text: "Подушка (" + cushionMonths() + " мес. жизни = " + fmt(cushion) + ") соберётся примерно за " + months + " мес. при текущих накоплениях." });
    }
  } else {
    const recommended = Math.round(inc * 0.10);
    w.push({ type: "good", text: "Накопления не заданы. Даже 10% дохода (" + fmt(recommended) + ") через год дадут " + fmt(recommended * 12) + " — старт подушки безопасности." });
  }

  if (r.savings / inc >= 0.25 && r.flexible >= inc * 0.15) {
    w.push({ type: "good", text: "Откладываете " + Math.round(r.savings / inc * 100) + "% дохода — выдающийся темп: подушка соберётся за " + Math.ceil(cushionTarget(r, cushionMonths()) / r.savings) + " мес., а каждый год такой ставки добавляет " + Math.round(r.savings / inc * 12) + " мес. финансовой свободы." });
  }
  return w;
}

/* ---------- план: форма ---------- */

function chipGroup(el, attr, cb) {
  el.querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      el.querySelectorAll(".chip").forEach(c => c.classList.toggle("is-active", c === chip));
      planState[el.dataset.key] = chip.dataset[attr];
      if (cb) cb(chip.dataset[attr]);
    });
  });
}

function obligationRow(o = {}) {
  const row = document.createElement("div");
  row.className = "obl-row";
  row.innerHTML = `
    <input type="text" class="obl-name" placeholder="Алименты/кредит/штраф" maxlength="40" value="${escapeHtml(o.name || "")}">
    <input type="number" class="obl-amount" inputmode="numeric" min="0" placeholder="₽" value="${o.amount || ""}">
    <button type="button" class="obl-del" aria-label="Удалить">×</button>
  `;
  row.querySelector(".obl-del").addEventListener("click", () => {
    row.remove();
    collectPlanForm();
  });
  row.addEventListener("change", collectPlanForm);
  return row;
}

function collectPlanForm() {
  planState.housing = document.querySelector("#housingChips .is-active").dataset.housing;
  planState.housingPay = $("#planHousingPay").value;
  planState.utilities = $("#planUtilities").value;
  planState.car = document.querySelector("#carChips .is-active").dataset.car;
  planState.carCost = $("#planCarCost").value;
  planState.dependents = $("#planDependents").value;
  planState.saveMode = document.querySelector("#saveWhatIf .is-active").dataset.save;
  planState.saveAmount = $("#planSaveAmount").value;
  planState.obligations = [...document.querySelectorAll(".obl-row")].map(row => ({
    name: row.querySelector(".obl-name").value,
    amount: row.querySelector(".obl-amount").value,
  }));
  const cityName = $("#planCity").value.trim();
  if (cityName && (!city.name || cityName !== city.name)) {
    const hit = findCity(cityName);
    if (hit) {
      city = { name: hit.name, region: hit.region, pop: hit.pop, lat: hit.lat, lon: hit.lon, source: "local" };
      saveCity();
      updateCityMeta();
      refreshLinked();
    } else if (city.name !== cityName) {
      city = { name: cityName, region: "", pop: null, lat: null, lon: null, source: "manual" };
      saveCity();
      updateCityMeta();
      refreshLinked();
    }
  }
}

function refreshLinked() {
  try { renderBasketCity(); } catch (e) { /* basket not ready */ }
  try { renderBasket(); } catch (e) { /* basket not ready */ }
  try { syncBenchWithCity(); renderBenchCities(); } catch (e) { /* bench not ready */ }
  try { renderBench(); } catch (e) { /* bench not ready */ }
}

function updateCityMeta() {
  const el = $("#cityMeta");
  if (!city.name) {
    el.textContent = "";
    $("#ymapsLink").href = "https://yandex.ru/maps/";
    return;
  }
  const tier = city.pop ? cityTier(city.pop) : null;
  const tierLabel = tier === null ? "оценки по умолчанию"
    : tier >= 1 ? "цены мегаполиса"
    : tier >= 0.8 ? "крупный город"
    : tier >= 0.7 ? "большой город"
    : tier >= 0.6 ? "средний город" : "небольшой город";
  el.textContent = city.region
    ? city.name + " · " + city.region + " · " + tierLabel
    : city.name + " · " + tierLabel;
  $("#ymapsLink").href = "https://yandex.ru/maps/?text=" + encodeURIComponent(city.name);
}

function applyPlanForm() {
  $("#planHousingPay").value = planState.housingPay;
  $("#planUtilities").value = planState.utilities;
  $("#planCarCost").value = planState.carCost;
  $("#planDependents").value = planState.dependents;
  $("#planSaveAmount").value = planState.saveAmount;
  $("#planCity").value = city.name;
  $("#planApiKey").value = loadApiKey();
  document.querySelectorAll("#housingChips .chip").forEach(c =>
    c.classList.toggle("is-active", c.dataset.housing === planState.housing));
  document.querySelectorAll("#carChips .chip").forEach(c =>
    c.classList.toggle("is-active", c.dataset.car === planState.car));
  document.querySelectorAll("#saveWhatIf .chip").forEach(c =>
    c.classList.toggle("is-active", c.dataset.save === planState.saveMode));
  $("#housingPayField").hidden = planState.housing === "own";
  $("#carCostField").hidden = planState.car !== "yes";
  $("#saveCustomField").hidden = planState.saveMode !== "custom";
  updateIncomeUI();

  const list = $("#obligationList");
  list.innerHTML = "";
  planState.obligations.forEach(o => list.appendChild(obligationRow(o)));
}

function initPlan() {
  $("#housingChips").dataset.key = "housing";
  $("#carChips").dataset.key = "car";
  $("#saveWhatIf").dataset.key = "saveMode";

  const liveRecalc = () => { savePlan(); renderPlan(); };
  chipGroup($("#housingChips"), "housing", v => {
    $("#housingPayField").hidden = v === "own";
    liveRecalc();
  });
  chipGroup($("#carChips"), "car", v => {
    $("#carCostField").hidden = v !== "yes";
    liveRecalc();
  });
  chipGroup($("#saveWhatIf"), "save", v => {
    $("#saveCustomField").hidden = v !== "custom";
    if (v !== "custom") $("#planSaveAmount").value = "";
    liveRecalc();
  });

  const slider = $("#incomeSlider");
  const manual = $("#incomeManual");
  if (!numOrZero(planState.income)) {
    planState.income = String(slider.value);
    savePlan();
  }
  const applyIncome = () => {
    const v = Math.round(numOrZero(planState.income) || Number(slider.value));
    planState.income = String(v);
    manual.value = "";
    savePlan();
    updateIncomeUI();
    renderPlan();
  };
  slider.addEventListener("input", () => {
    planState.income = slider.value;
    manual.value = "";
    applyIncome();
  });
  manual.addEventListener("input", () => {
    const v = numOrZero(manual.value);
    planState.income = v ? String(v) : "";
    savePlan();
    if (v) {
      const s = $("#incomeSlider");
      if (document.activeElement !== s) {
        s.value = String(Math.min(Number(s.max), Math.max(Number(s.min), v)));
      }
    }
    updateIncomeUI();
    renderPlan();
  });
  manual.addEventListener("change", applyIncome);

  $("#addObligationBtn").addEventListener("click", () => {
    $("#obligationList").appendChild(obligationRow());
    collectPlanForm();
  });

  ["#planHousingPay", "#planUtilities", "#planCarCost", "#planDependents", "#planSaveAmount"].forEach(sel => {
    $(sel).addEventListener("input", () => {
      collectPlanForm();
      liveRecalc();
    });
  });

  const cityInput = $("#planCity");
  const suggestBox = $("#citySuggest");
  let suggestItems = [];
  let suggestToken = 0;

  function hideSuggest() {
    suggestBox.hidden = true;
    suggestItems = [];
  }

  function showSuggest(items) {
    suggestItems = items;
    if (!items.length) { hideSuggest(); return; }
    suggestBox.innerHTML = items.map((it, i) => `
      <button type="button" class="suggest__item" data-i="${i}">
        <b>${escapeHtml(it.name)}</b>${it.region ? `<small>${escapeHtml(it.region)}</small>` : ""}
      </button>
    `).join("");
    suggestBox.hidden = false;
    suggestBox.querySelectorAll(".suggest__item").forEach(btn => {
      btn.addEventListener("click", () => {
        pickCity(suggestItems[Number(btn.dataset.i)]);
      });
    });
  }

  function pickCity(it) {
    city = {
      name: it.name,
      region: it.region || "",
      pop: it.pop !== undefined ? it.pop : null,
      lat: it.lat !== undefined ? it.lat : null,
      lon: it.lon !== undefined ? it.lon : null,
      source: it.source || "local",
    };
    saveCity();
    cityInput.value = city.name;
    updateCityMeta();
    hideSuggest();
    if (typeof refreshLinked === "function") refreshLinked();
  }

  cityInput.addEventListener("input", async () => {
    const q = cityInput.value.trim();
    const token = ++suggestToken;
    if (q.length < 2) { hideSuggest(); return; }

    const local = CITIES
      .filter(c => c.name.toLowerCase().replace("ё", "е").includes(q.toLowerCase().replace("ё", "е")))
      .slice(0, 4);

    if (local.length && local[0].name.toLowerCase().replace("ё", "е").startsWith(q.toLowerCase().replace("ё", "е"))) {
      showSuggest(local);
    }

    const key = loadApiKey();
    if (key) {
      try {
        const remote = await yandexSuggest(q, key);
        if (token === suggestToken && remote.length) showSuggest(remote.slice(0, 6));
      } catch (e) {
        if (token === suggestToken && !local.length) {
          showSuggest([{ name: q, region: "Яндекс недоступен (проверьте ключ/сеть)", pop: null, lat: null, lon: null, source: "manual" }]);
        }
      }
    } else if (!local.length) {
      showSuggest([{ name: q, region: "Из офлайн-базы не найден — будет использован без оценки цен", pop: null, lat: null, lon: null, source: "manual" }]);
    }
  });

  cityInput.addEventListener("blur", () => {
    setTimeout(hideSuggest, 150);
  });

  $("#geoBtn").addEventListener("click", () => {
    if (!navigator.geolocation) {
      toast("Геолокация недоступна");
      return;
    }
    toast("Определяю место…");
    navigator.geolocation.getCurrentPosition(async pos => {
      const { latitude: lat, longitude: lon } = pos.coords;
      const key = loadApiKey();
      try {
        if (key) {
          const rev = await yandexReverse(lat, lon, key);
          pickCity(rev);
          toast("Город: " + rev.name);
          return;
        }
      } catch (e) { /* fallback to offline */ }
      const near = nearestCity(lat, lon);
      if (near) {
        pickCity({ ...near, source: "gps" });
        toast(near.name + (key ? "" : " (ближайший)"));
      } else {
        toast("Поблизости нет города из базы");
      }
    }, () => toast("Доступ к геолокации отклонён"), { enableHighAccuracy: false, timeout: 10000 });
  });

  $("#planApiKey").addEventListener("change", e => {
    saveApiKey(e.target.value.trim());
    toast(e.target.value.trim() ? "Ключ сохранён" : "Ключ удалён");
  });

  $("#buildPlanBtn").addEventListener("click", () => {
    collectPlanForm();
    savePlan();
    renderPlan();
    toast("План обновлён");
  });

  applyPlanForm();
  updateCityMeta();
}

/* ---------- план: рендер ---------- */

function planCategoryBlock(catId, planVal, fact) {
  const c = CAT_BY_ID[catId];
  const over = planVal > 0 && fact > planVal * 1.05;
  const pct = planVal > 0 ? Math.min(100, Math.round(fact / planVal * 100)) : (fact > 0 ? 100 : 0);
  const color = over ? "var(--danger)" : c.color;
  return `
    <div class="limit__top">
      <span class="limit__name">${c.emoji} ${c.name}</span>
      <span class="limit__val">факт <b>${fmt(fact)}</b> / план ${fmt(planVal)}</span>
    </div>
    <div class="limit__track">
      <div class="limit__fill ${over ? "is-over" : ""}" style="width:${Math.max(pct, fact > 0 ? 4 : 0)}%;background:${color}"></div>
    </div>
  `;
}

function planAdvice(r, monthByCat) {
  const tips = [];

  tips.push({
    icon: "⏳",
    title: "Правило 24 часов",
    text: "Любая незапланированная покупка дороже " + fmt(Math.max(1500, Math.round(r.income * 0.02))) + " — отложите решение на сутки. Импульсное желание в 9 из 10 случаев угасает: мозг сначала эмоционально реагирует на новизну, и только потом включает расчёт.",
  });

  const flexDay = Math.round(r.flexible / 30);
  if (r.flexible > 0) {
    tips.push({
      icon: "📅",
      title: "Дневной бюджет: " + fmt(flexDay) + " в день",
      text: "Свободных трат на месяц — " + fmt(Math.round(r.flexible)) + ". Это " + fmt(flexDay) + " в день. Мозг легче удерживает маленькую понятную цифру, чем большую абстрактную: считайте день закрытым, если остаток дня не ушел в минус.",
    });
  }

  if (r.savings > 0) {
    tips.push({
      icon: "🏦",
      title: "Сначала заплатите себе",
      text: "Откладывайте " + fmt(Math.round(r.savings)) + " в день зарплаты — сразу на отдельный счёт. Пока деньги не остались «свободными», психика не считает их доступными: это снимает ежедневную борьбу с соблазнами.",
    });
  } else {
    tips.push({
      icon: "🏦",
      title: "Начните с 10%",
      text: "Подушка — спокойствие и свобода сказать «нет» токсичной работе и невыгодным сделкам. Начните с " + fmt(Math.round(Math.max(1, r.income - r.savings) * 0.10)) + " в месяц: автоматизация важна, потому что сила воли — ресурс, который заканчивается.",
    });
  }

  const spendKeys = Object.keys(monthByCat).filter(k => monthByCat[k] > 0 && catEnabled(k) && CAT_BY_ID[k]);
  if (spendKeys.length) {
    const top = spendKeys.sort((a, b) => monthByCat[b] - monthByCat[a])[0];
    const c = CAT_BY_ID[top];
    tips.push({
      icon: c.emoji,
      title: "Триггер месяца: " + c.name,
      text: "Главная статья трат сейчас — «" + c.name + "» (" + fmt(monthByCat[top]) + "). Выпишите в заметки, где и когда вы тратили на неё: скука, стресс, реклама или «за компанию». Трата почти всегда — следствие эмоции, а не расчёта; увидев триггер, вы заберёте у него силу.",
    });
  }

  const warnBad = planWarnings(r).filter(x => x.type === "bad");
  if (warnBad.length) {
    tips.push({
      icon: "🧠",
      title: "Снизьте нагрузку без насилия над собой",
      text: "План показывает перегруз: " + warnBad.length + " серьёзных" + (warnBad.length > 1 ? "х" : "") + " замечани" + (warnBad.length > 1 ? "й" : "е") + ". Меняйте одну вещь за раз — резко урезанный бюджет срывается в «я всё равно уже нарушал(а)» (эффект что-почему, what-the-hell effect). Маленькая устойчивая победа мотивирует лучше жёсткой диеты.",
    });
  }

  tips.push({
    icon: "✉️",
    title: "Метод конвертов",
    text: "Верните осязаемость деньгам: на свободные траты — " + fmt(Math.round(r.flexible)) + " на месяц. Разберите по неделям или заведите отдельную карту/конверт. Потратил конверт — ждём следующего. Физическое ощущение «кончилось» тормозит траты сильнее, чем абстрактный баланс на экране.",
  });

  return tips;
}

function planTricks() {
  return [
    {
      tag: "Якорь",
      name: "Зачёркнутая цена и «было 9990»",
      text: "Первая увиденная цифра становится точкой отсчёта, и «скидочная» цена кажется выгодной, даже если товар не нужен. <b>Приём:</b> не смотрели на зачёркнутую цену? Сравните с ценой в другом магазине: «выгодно» существует только рядом с якорем.",
    },
    {
      tag: "Дефицит",
      name: "«Осталось 2 штуки», таймеры, «только сегодня»",
      text: "Дедлайн и дефицит включают страх упустить (FOMO) и отключают обдумывание. <b>Приём:</b> настоящая скидка бывает и завтра. Спросите себя: «Купил бы без скидки?» Если нет — вы покупаете не товар, а снятие тревоги.",
    },
    {
      tag: "Подписки",
      name: "Первый месяц за 1 ₽ и «отменить в любой момент»",
      text: "Маленький вход и обещание лёгкого выхода — ловушка инерции: отмена требует действий, списание идёт само. <b>Приём:</b> заведите правило — раз в квартал проверять подписки, а пробные периоды ставить в календарь за 2 дня до списания.",
    },
    {
      tag: "Комбо",
      name: "«Второй за полцены», наборы «выгоднее»",
      text: "Выгода есть только если вы хотели два. Крупная упаковка и наборы разгоняют средний чек, а не экономию. <b>Приём:</b> считайте цену не за набор, а за нужный вам объём: «мне нужно одно — второе даром — это +100% к трате».",
    },
    {
      tag: "Оформление",
      name: "9 990 вместо 10 000, «рассрочка 0%»",
      text: "Мозг читает 9 990 как «девять с чем-то» — иллюзия дешевизны. А рассрочка дробит покупку на «несерьёзные» кусочки и подталкивает к более дорогой модели. <b>Приём:</b> округляйте цены вверх и оценивайте покупку полной суммой: «отдаю 10 тысяч».",
    },
    {
      tag: "Мелочь",
      name: "«Это всего лишь 200 ₽ в день»",
      text: "Перевод цены в дневные траты обезличивает сумму: 73 000 за год звучит страшнее, чем «200 ₽ в день». Работает и обратная ловушка: копилка мелких трат — кофе по 250 ₽ = ~7 500 ₽ в месяц. <b>Приём:</b> умножайте «мелочь» на 365 — тогда решение принимаете вы, а не маркетолог.",
    },
    {
      tag: "Соцдоказательство",
      name: "«Его купили 40 человек сегодня»",
      text: "Чипы «хит», «выбор 80% покупателей», живые счётчики покупок — стадный инстинкт заменяет вопрос «нужно ли это мне». <b>Приём:</b> свой список покупок — главный документ. Позиция вне списка = не покупка, а реакция на чужой выбор.",
    },
    {
      tag: "Корзина",
      name: "Бесплатная доставка «от N ₽» и товары у кассы",
      text: "«Докупите на 500 ₽ до бесплатной доставки» и мелочи у кассы — микротраты, которые не проходят через решение «нужно/не нужно». <b>Приём:</b> порог доставки — не цель, а ловушка: считайте докупку как трату 500 ₽, а не «экономию» на доставке.",
    },
  ];
}

/* ---------- план: живой экран ---------- */

function cushionTarget(r, months) {
  return Math.round(Math.max(0, r.income - r.savings)) * months;
}

function planResultHtml(r) {
  const mand = Math.max(0, r.fixed - r.savings);
  const load = mand / r.income;
  const day = Math.round(r.flexible / 30);
  const joyWeek = Math.round(r.flexible * 0.10 / 4.3);
  const raiseCard = `
    <div class="plan-result__card">
      <div class="plan-result__row"><span>Как поднять доход</span><b>3 пути</b></div>
      <p class="plan-result__raise"><b>Поднять на основной работе</b> — разговор о повышении или новая позиция: даже +10% (${fmt(Math.round(r.income * 0.1))} в месяц) заметно ускоряют план.</p>
      <p class="plan-result__raise"><b>Подработка</b> — несколько разовых задач в месяц дают ${fmt(Math.max(5000, Math.round(r.income * 0.05)))}+, и они идут целиком в накопления.</p>
      <p class="plan-result__raise"><b>Разгрузить фикс</b> — жильё, авто, долги: самые крупные статьи дают самый быстрый эффект.</p>
    </div>
  `;

  if (r.flexible <= 0) {
    return `
      <div class="plan-result__hero">
        <p class="plan-result__greet">План пока не сходится</p>
        <p class="plan-result__amount">${fmt(Math.round(mand))}</p>
        <p class="plan-result__hint">Обязательные платежи съедают весь доход. Это не провал, а отправная точка: раскройте «Уточнить условия» и посмотрите, где разгрузить фикс. Ниже — три пути высвободить деньги.</p>
      </div>
      ${raiseCard}
    `;
  }

  const mandPct = Math.round(load * 100);
  const heroText = load <= 0.6
    ? `Обязательные платежи занимают ${mandPct}% дохода — устойчивая структура, запас прочности есть.`
    : `Обязательные платежи занимают ${mandPct}% дохода — многовато, но цифра у вас на руках: вы уже управляете ситуацией.`;
  const cushionText = r.savings > 0
    ? `Подушка на ${cushionMonths()} мес. жизни (${fmt(cushionTarget(r, cushionMonths()))}) соберётся примерно за ${Math.ceil(cushionTarget(r, cushionMonths()) / r.savings)} мес. — спокойно, без героизма.`
    : `Накопления пока на нуле: выберите ставку в шаге 3 — даже 10% (${fmt(Math.round(r.income * 0.1))}) за год дадут ${fmt(Math.round(r.income * 0.1 * 12))} — старт подушки безопасности.`;

  return `
    <div class="plan-result__hero">
      <p class="plan-result__greet">Можно спокойно тратить</p>
      <p class="plan-result__amount">${fmt(day)} <span style="font-size:1rem;font-weight:600;opacity:.85">в день</span></p>
      <p class="plan-result__hint">Это «живые» деньги на еду, транспорт и кофе — плюс ${fmt(joyWeek)} в неделю на удовольствия без вины. ${heroText}</p>
    </div>
    <div class="plan-result__card">
      <div class="plan-result__row"><span>Придержать на будущее</span><b>${fmt(Math.round(r.savings))}</b></div>
      <div class="plan-result__row"><span>Обязательные платежи</span><b>${fmt(Math.round(mand))}</b></div>
      <p class="plan-result__raise">${cushionText}</p>
    </div>
    ${load > 0.6 ? raiseCard : ""}
  `;
}

function dayFlexHtml(r) {
  if (!r || r.flexible <= 0) {
    return `<p class="city-meta" style="margin:0">Свободных денег сейчас нет — план требует пересборки: посмотрите «Что если» и «Уточнить условия».</p>`;
  }
  const day = Math.round(r.flexible / 30);
  const joy = Math.round(r.flexible * 0.10 / 4.3);
  return `<p class="city-meta" style="margin:0">Это <b>${fmt(day)}</b> в день на всё живое — еда, транспорт, кофе. И <b>${fmt(joy)}</b> в неделю на удовольствия без вины.</p>`;
}

function cushionStoryHtml(r) {
  const spend = Math.max(0, Math.round(r.income - r.savings));
  const why = `Подушка считается от <b>ваших реальных расходов</b> — ${fmt(spend)}/мес (доход минус накопления): именно на них вы будете жить, продолжая откладывать. Привычные «6 зарплат» завышают цель: при доходе ${fmt(r.income)} и накоплениях ${fmt(Math.round(r.savings))} 6 зарплат — это ${fmt(r.income * 6)}, хотя полгода жизни стоят ${fmt(cushionTarget(r, 6))}. Разница — месяцы лишнего сбора.`;
  if (r.savings > 0) {
    const target = cushionTarget(r, cushionMonths());
    const months = Math.ceil(target / r.savings);
    return `${why} Откладывая <b>${fmt(Math.round(r.savings))}</b> в месяц, через <b>${months}</b> мес. у вас <b>${fmt(target)}</b> — ${cushionMonths()} мес. жизни, за которые можно спокойно найти новую работу, переехать или выдохнуть. Подушка — это не про деньги: это право сказать «нет» плохой работе, токсичному клиенту и невыгодной сделке.`;
  }
  const rec = Math.round(Math.max(1, spend) * 0.10);
  return `${why} Сейчас подушки нет — и это самая дорогая строка бюджета: «не откладывание» стоит вам <b>${fmt(rec * 12)}</b> в год. Выберите ставку в чипах ниже: мозг верит в маленькие понятные шаги, а не в «когда-нибудь начну копить».`;
}

const CUSHION_TIERS = [
  {
    m: 1, cls: "min",
    good: "Минимальный тормоз: поломка техники или зуб не превращаются в кредит под 30%.",
    bad: "Не спасёт при потере работы — искать новую без паники не получится.",
    who: "стартовая ступень: соберите за 1–2 месяца и сразу идите дальше.",
  },
  {
    m: 3, cls: "ok",
    good: "Классический минимум: пережить 3 месяца поиска работы или болезни без долгов.",
    bad: "В кризис, когда работу ищут 6–9 мес., может не хватить.",
    who: "норма при стабильной работе и здоровье без хронических рисков.",
  },
  {
    m: 6, cls: "rec",
    good: "Золотая середина (рекомендация в классических финпланах): поиск работы, переезд, смена профессии — без паники и плохих решений.",
    bad: "Требует дисциплины: при большой закредитованности собирается 1,5–2 года.",
    who: "цель по умолчанию для большинства — именно к ней ведёт ваш план.",
  },
  {
    m: 12, cls: "free",
    good: "Год свободы: смена профессии, свой проект, творческий отпуск — решения из силы, а не из страха.",
    bad: "Избыточен при нестабильных доходах-нулях: деньги мёртвые, инфляция съедает часть пользы.",
    who: "для фрилансеров с рваным доходом, ИП и тех, кто копит на большую перемену.",
  },
];

function cushionTiersHtml(r) {
  const sel = cushionMonths();
  const spend = Math.max(0, Math.round(r.income - r.savings));
  const rows = CUSHION_TIERS.map(t => {
    const sum = cushionTarget(r, t.m);
    const months = r.savings > 0 ? Math.ceil(sum / r.savings) : null;
    return `
      <div class="ctier ctier--${t.cls}${t.m === sel ? " is-sel" : ""}" data-months="${t.m}" role="button" aria-pressed="${t.m === sel}">
        <div class="ctier__head">
          <span class="ctier__months">${t.m} мес.</span>
          <span class="ctier__sum">${fmt(sum)}</span>
          <span class="ctier__time">${months === null ? "— задайте накопления" : "≈ " + months + " мес. сбора"}</span>
        </div>
        <div class="ctier__row ctier__row--good">+ ${t.good}</div>
        <div class="ctier__row ctier__row--bad">− ${t.bad}</div>
        <div class="ctier__row ctier__row--who">${t.who}</div>
      </div>
    `;
  }).join("");
  return `<p class="ctier__intro">Объём подушки = ваши месячные расходы × месяцы автономности. Больше месяцев — больше свободы, но выше цена: деньги не работают и частично съедаются инфляцией. Нажмите на объём — план, сроки и все цифры пересчитаются под выбранную цель. По умолчанию выделена классическая цель — 6 месяцев жизни.</p>${rows}`;
}

function whatIfHtml(r) {
  if (!r) return "";
  const rows = [0, 5, 10, 20, 30].map(pct => {
    const amt = Math.round(r.income * pct / 100);
    const months = amt ? Math.ceil(cushionTarget(r, cushionMonths()) / amt) : null;
    const cur = parseInt(planState.saveMode, 10) === pct;
    const slow = months !== null && months > 24;
    return `
      <div class="whatif__row${cur ? " is-cur" : ""}">
        <span class="whatif__pct">${pct}%</span>
        <span class="whatif__amt">${fmt(amt)}</span>
        <span class="whatif__months${slow ? " is-slow" : ""}">${months === null ? "—" : "подушка за " + months + " мес."}</span>
        <span class="whatif__year">${fmt(amt * 12)}</span>
      </div>
    `;
  }).join("");
  return `
    <div class="whatif__head"><span>Ставка</span><span>В месяц</span><span>Срок подушки</span><span>За год</span></div>
    ${rows}
  `;
}

const JOY_IDEAS = [
  { icon: "☕", name: "Кафе с другом", note: "живое общение восстанавливает лучше любой покупки", frac: 0.6 },
  { icon: "🎬", name: "Событие: кино, концерт, выставка", note: "события запоминаются — «памятные покупки» радуют дольше вещей", frac: 1.0 },
  { icon: "🛁", name: "Домашний вечер восстановления", note: "ванна, свечи, любимый сериал — почти бесплатно и без толпы", frac: 0.15 },
  { icon: "📚", name: "Книга или хобби-мелочь", note: "долгая радость на недели, а не на вечер", frac: 0.5 },
];

function joyHtml(r) {
  if (!r || r.flexible <= 0) {
    return `<p class="city-meta">Сейчас на награды в бюджете нет места. Разгрузите фикс — иначе напряжение недели утащит «награды» импульсивными тратами, самыми дорогими из возможных.</p>`;
  }
  const joyWeek = Math.round(r.flexible * 0.10 / 4.3);
  return JOY_IDEAS.map(i => {
    const price = Math.max(150, Math.round(Math.min(joyWeek * i.frac, joyWeek)));
    return `
      <div class="advice-item">
        <div class="advice-item__icon">${i.icon}</div>
        <div class="advice-item__body">
          <div class="advice-item__title">${i.name} — ≈ ${fmt(price)}</div>
          <div class="advice-item__text">${i.note}.</div>
        </div>
      </div>
    `;
  }).join("");
}

function updateIncomeUI(r) {
  const slider = $("#incomeSlider");
  const income = r ? r.income : (numOrZero(planState.income) || Number(slider.value));
  if (document.activeElement !== slider) slider.value = String(Math.round(income));
  $("#incomeValue").textContent = fmt(Math.round(income));
}

function renderPlan() {
  const r = buildPlan();
  const monthByCat = summarize(state.transactions.filter(t => t.date >= periodStart("month"))).byCat;

  $("#planResult").innerHTML = r
    ? planResultHtml(r)
    : `<div class="empty"><div class="empty__icon">🧭</div><p class="empty__title">Двигайте ползунок дохода</p><p class="empty__text">План пересчитается мгновенно</p></div>`;

  updateIncomeUI(r);
  $("#dayFlex").innerHTML = dayFlexHtml(r);
  $("#fixedSum").textContent = r ? fmt(Math.round(Math.max(0, r.fixed - r.savings))) : "";
  $("#saveSum").textContent = r && r.savings > 0 ? fmt(Math.round(r.savings)) : "";
  $("#cushionStory").innerHTML = r ? cushionStoryHtml(r) : "";
  $("#cushionTiers").innerHTML = r ? cushionTiersHtml(r) : "";
  $("#cushionTiers").querySelectorAll(".ctier").forEach(el => {
    el.addEventListener("click", () => {
      planState.cushionMonths = Number(el.dataset.months);
      savePlan();
      renderPlan();
      toast("Цель подушки: " + planState.cushionMonths + " мес. жизни");
    });
  });
  $("#whatIfBody").innerHTML = whatIfHtml(r);
  $("#planLimits").innerHTML = r
    ? Object.keys(r.plan)
        .filter(catId => catEnabled(catId))
        .map(catId => planCategoryBlock(catId, r.plan[catId], monthByCat[catId] || 0))
        .join("")
    : "";
  $("#joyIntro").textContent = r && r.flexible > 0
    ? "Работа съедает силы — и мозг требует награду, беря её спонтанно и самыми дорогими способами. Договоритесь с ним заранее: на радости выделяется " + fmt(Math.round(r.flexible * 0.10 / 4.3)) + " в неделю, и тратятся они без вины. Запланированная награда снимает напряжение недели и не рушит план; вина же съедает всю пользу награды."
    : "Работа съедает силы, и без запланированной радости мозг утащит «награды» импульсивными тратами — сначала разгрузите фикс.";
  $("#joyBody").innerHTML = joyHtml(r);
  $("#adviceBody").innerHTML = r
    ? planAdvice(r, monthByCat).map(t => `
      <div class="advice-item">
        <div class="advice-item__icon">${t.icon}</div>
        <div class="advice-item__body">
          <div class="advice-item__title">${t.title}</div>
          <div class="advice-item__text">${t.text}</div>
        </div>
      </div>
    `).join("")
    : "";
}

function renderCatGrid() {
  const el = $("#catGrid");
  const cats = activeCats();
  if (!cats.some(c => c.id === state.selectedCategory)) {
    state.selectedCategory = cats[0].id;
  }
  el.innerHTML = cats.map(c => `
    <button type="button" class="cat-btn ${c.id === state.selectedCategory ? "is-selected" : ""}" data-cat="${c.id}">
      <span class="cat-btn__emoji">${c.emoji}</span>
      ${c.name}
    </button>
  `).join("");

  el.querySelectorAll(".cat-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      state.selectedCategory = btn.dataset.cat;
      el.querySelectorAll(".cat-btn").forEach(b => b.classList.toggle("is-selected", b === btn));
    });
  });
}

function openSheet() {
  $("#sheet").hidden = false;
  $("#sheetBackdrop").hidden = false;
  $("#dateInput").value = todayISO();
  $("#amountInput").value = "";
  $("#noteInput").value = "";
  renderCatGrid();
  setTimeout(() => $("#amountInput").focus(), 250);
}

function closeSheet() {
  $("#sheet").hidden = true;
  $("#sheetBackdrop").hidden = true;
}

function submitTx(e) {
  e.preventDefault();
  const amount = parseFloat($("#amountInput").value.replace(",", "."));
  if (!amount || amount <= 0) return;

  state.transactions.push({
    id: Date.now(),
    amount: Math.round(amount * 100) / 100,
    category: state.selectedCategory,
    note: $("#noteInput").value.trim(),
    date: $("#dateInput").value || todayISO(),
  });
  save();
  closeSheet();
  render();
  toast("Трата добавлена");
}

/* ---------- мои категории ---------- */

function renderCatEdit() {
  const el = $("#catEdit");
  el.innerHTML = CATEGORIES.filter(c => c.id !== "other").map(c => `
    <button type="button" class="cat-edit__item ${catEnabled(c.id) ? "" : "is-off"}" data-cat="${c.id}">
      <span class="cat-edit__emoji">${c.emoji}</span>
      <span class="cat-edit__name">${c.name}</span>
      <span class="cat-edit__toggle">${catEnabled(c.id) ? "Вкл" : "Выкл"}</span>
    </button>
  `).join("");

  el.querySelectorAll(".cat-edit__item").forEach(btn => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.cat;
      if (catEnabled(id)) {
        state.disabledCats.push(id);
        toast("Категория скрыта");
      } else {
        state.disabledCats = state.disabledCats.filter(x => x !== id);
        toast("Категория включена");
      }
      saveDisabled();
      renderCatEdit();
      render();
    });
  });
}

/* ---------- сравнение со средними ---------- */

const BUDGET_PROFILES = {
  econ: { label: "Эконом", total: 30000, shares: { food: 0.42, cafe: 0.03, transport: 0.07, home: 0.10, health: 0.06, fun: 0.03, clothes: 0.04, other: 0.25 } },
  std: { label: "Стандарт", total: 60000, shares: { food: 0.34, cafe: 0.06, transport: 0.06, home: 0.11, health: 0.06, fun: 0.07, clothes: 0.06, other: 0.24 } },
  prem: { label: "Премиум", total: 120000, shares: { food: 0.24, cafe: 0.10, transport: 0.05, home: 0.12, health: 0.06, fun: 0.11, clothes: 0.10, other: 0.22 } },
};

const CITY_COLORS = ["#4f6df5", "#10b981", "#f59e0b", "#ec4899"];

let benchState = { budget: "std", cities: [], mine: true, cat: "all" };

function benchCityList() {
  return benchState.cities
    .map((name, i) => {
      const c = CITIES.find(x => x.name === name);
      if (!c) return null;
      return {
        name: c.name,
        region: c.region,
        color: CITY_COLORS[i % CITY_COLORS.length],
        mult: 0.80 + cityTier(c.pop) * 0.20,
      };
    })
    .filter(Boolean);
}

function budgetFor(mult) {
  const p = BUDGET_PROFILES[benchState.budget];
  const out = {};
  for (const [cat, share] of Object.entries(p.shares)) {
    out[cat] = Math.round(p.total * share * mult / 10) * 10;
  }
  return out;
}

function myMonthlyByCat() {
  const months = new Set(state.transactions.map(t => t.date.slice(0, 7))).size;
  const s = summarize(state.transactions);
  const byCat = {};
  for (const c of CATEGORIES) {
    const v = s.byCat[c.id] || 0;
    if (v > 0 && months) byCat[c.id] = v / months;
  }
  return { byCat, total: months ? s.total / months : 0, months };
}

function benchAnalyticsHtml() {
  const now = new Date();
  const iso = d => d.toISOString().slice(0, 10);
  const cur = summarize(state.transactions.filter(t => t.date >= periodStart("month")));
  const pmStart = iso(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const prev = summarize(state.transactions.filter(t => t.date >= pmStart && t.date < periodStart("month")));
  const all = summarize(state.transactions);
  const months = new Set(state.transactions.map(t => t.date.slice(0, 7))).size;
  const avgCheck = all.count ? Math.round(all.total / all.count) : 0;
  const perMonth = months ? Math.round(all.total / months) : 0;

  const rows = [
    ["Средний чек за всё время", fmt(avgCheck)],
    ["Расходы в месяц (среднее)", fmt(perMonth)],
    ["Трат за этот месяц", fmt(Math.round(cur.total))],
  ];
  if (prev.total) {
    const diff = Math.round((cur.total - prev.total) / prev.total * 100);
    rows.push(["Прошлый месяц", fmt(Math.round(prev.total)) + " (" + (diff >= 0 ? "+" : "") + diff + "%)"]);
  }
  if (cur.total && now.getDate()) {
    const pace = Math.round(cur.total / now.getDate() * 30);
    rows.push(["Темп месяца, если так пойдёт", fmt(pace)]);
  }

  return `
    <div class="card">
      <h2 class="card__title">Аналитика ваших трат</h2>
      <div class="plan-summary">
        ${rows.map(([n, v]) => `
          <div class="plan-row">
            <span class="plan-row__name">${n}</span>
            <span class="plan-row__value">${v}</span>
          </div>
        `).join("")}
      </div>
      ${months < 2 ? '<p class="city-meta">Чем больше истории, тем точнее аналитика — продолжайте записывать траты.</p>' : ""}
    </div>
  `;
}

function renderBench() {
  const body = $("#benchBody");
  const p = BUDGET_PROFILES[benchState.budget];
  const cities = benchCityList();

  const scopeNote = $("#benchScopeNote");
  if (scopeNote) {
    scopeNote.textContent =
      "Типовой бюджет одного взрослого — " + fmt(p.total) + " в месяц в среднем по стране, умножается на коэффициент цен выбранного города. Сравниваем с вашим городом из списка ниже и (по желанию) с вашими записанными тратами.";
  }

  document.querySelectorAll("#benchScope .chip").forEach(ch =>
    ch.classList.toggle("is-active", ch.dataset.scope === benchState.budget));
  $("#benchMine").classList.toggle("is-active", !!benchState.mine);
  document.querySelectorAll("#benchCat .chip").forEach(ch =>
    ch.classList.toggle("is-active", ch.dataset.cat === benchState.cat));

  const mine = benchState.mine ? myMonthlyByCat() : null;
  const mineReady = mine && mine.months > 0;

  const totals = cities.map(c => ({ ...c, vals: budgetFor(c.mult), total: Math.round(p.total * c.mult) }));

  if (!totals.length && !benchState.mine) {
    body.innerHTML = `
      <div class="card">
        <div class="empty">
          <div class="empty__icon">🏙</div>
          <p class="empty__title">Добавьте города</p>
          <p class="empty__text">До четырёх городов и свои траты — увидите бюджеты и структуру рядом</p>
        </div>
      </div>
    `;
    return;
  }

  const totalEntries = totals.map(t => ({ name: t.name, color: t.color, val: t.total, mult: t.mult }))
    .concat(mineReady ? [{ name: "Вы", color: "var(--crimson)", val: Math.round(mine.total), mine: true }] : []);
  const mineEmptyNote = benchState.mine && !mineReady
    ? '<p class="city-meta">Свои траты появятся после первых записей на вкладке «Обзор».</p>'
    : "";

  const totalsHtml = `
    <div class="card">
      <h2 class="card__title">Бюджет в месяц: ${p.label.toLowerCase()}</h2>
      ${mineEmptyNote}
      ${totalEntries.map(e => `
        <div class="bench-total${e.mine ? " bench-total--mine" : ""}">
          <span class="bench-total__dot" style="background:${e.color}"></span>
          <span class="bench-total__name">${escapeHtml(e.name)}${e.mult ? ` <small>цены ×${e.mult.toFixed(2)}</small>` : ""}</span>
          <span class="bench-total__val">${fmt(e.val)}</span>
        </div>
      `).join("")}
    </div>
  `;

  const catIds = benchState.cat === "all"
    ? CATEGORIES.filter(c => catEnabled(c.id) && (totals.some(t => (t.vals[c.id] || 0) > 0) || (mineReady && (mine.byCat[c.id] || 0) > 0)))
    : CATEGORIES.filter(c => c.id === benchState.cat);

  const rowsHtml = catIds.map(c => {
    const entries = totals.map(t => ({ name: t.name, color: t.color, val: t.vals[c.id] || 0 }))
      .concat(mineReady ? [{ name: "Вы", color: "var(--crimson)", val: Math.round(mine.byCat[c.id] || 0) }] : []);
    const max = Math.max(1, ...entries.map(e => e.val));
    return `
      <div class="cmp-row">
        <div class="cmp-row__name">${c.emoji} ${c.name}</div>
        ${entries.map(e => `
          <div class="cmp-bar">
            <span class="cmp-bar__name" title="${escapeHtml(e.name)}">${escapeHtml(e.name)}</span>
            <div class="cmp-bar__track"><div class="cmp-bar__fill" style="width:${Math.max(2, Math.round(e.val / max * 100))}%;background:${e.color}"></div></div>
            <span class="cmp-bar__val${e.val > 0 && e.val === max ? " is-max" : ""}">${fmt(e.val)}</span>
          </div>
        `).join("")}
      </div>
    `;
  }).join("");

  const barsHtml = `
    <div class="card">
      <h2 class="card__title">На что тратят больше</h2>
      <p class="city-meta" style="margin-bottom:12px">Жирная цифра — максимум среди выбранных городов по категории.</p>
      ${rowsHtml}
    </div>
  `;

  let insightHtml = "";
  if (mineReady && totals.length) {
    const diffs = catIds
      .map(c => {
        const cityAvg = totals.reduce((s2, t) => s2 + (t.vals[c.id] || 0), 0) / totals.length;
        const my = mine.byCat[c.id] || 0;
        return { c, my: Math.round(my), cityAvg: Math.round(cityAvg), diff: Math.round(my - cityAvg) };
      })
      .filter(d => Math.abs(d.diff) > Math.max(300, d.cityAvg * 0.10))
      .sort((a, b) => b.diff - a.diff);

    const maxAbs = Math.max(1, ...diffs.map(d => Math.abs(d.diff)));
    insightHtml = `
      <div class="card">
        <h2 class="card__title">Вы против среднего по городам</h2>
        ${diffs.length ? `
          <div class="rank">
            ${diffs.map(d => `
              <div class="rank__row">
                <div class="rank__top">
                  <span class="rank__name">${d.c.emoji} ${d.c.name}</span>
                  <span class="rank__sum" style="color:${d.diff > 0 ? "var(--danger)" : "#10b981"}">${d.diff > 0 ? "+" : ""}${fmt(d.diff)}</span>
                </div>
                <div class="rank__track">
                  <div class="rank__fill" style="width:${Math.min(100, Math.abs(d.diff) / maxAbs * 100)}%;background:${d.diff > 0 ? "var(--danger)" : "#10b981"}"></div>
                </div>
              </div>
            `).join("")}
          </div>
          <p class="city-meta" style="margin-top:10px">Ваши средние траты в месяц против типового бюджета «${p.label.toLowerCase()}» в выбранных городах.</p>
        ` : '<div class="empty"><div class="empty__icon">🎯</div><p class="empty__title">Ваши траты близки к типовым</p><p class="empty__text">Отклонения меньше 10% по всем категориям</p></div>'}
      </div>
    `;
  }

  body.innerHTML = benchAnalyticsHtml() + totalsHtml + barsHtml + insightHtml;
}

function addBenchCity(name) {
  if (benchState.cities.includes(name)) {
    toast("Город уже добавлен");
    return;
  }
  if (benchState.cities.length >= 4) {
    toast("Максимум 4 города");
    return;
  }
  benchState.cities.push(name);
  renderBenchCities();
  renderBench();
  toast("Добавлен: " + name);
}

function removeBenchCity(name) {
  benchState.cities = benchState.cities.filter(c => c !== name);
  renderBenchCities();
  renderBench();
}

function renderBenchCities() {
  const resolved = benchCityList();
  $("#benchCities").innerHTML = benchState.cities.map(name => {
    const c = resolved.find(x => x.name === name);
    const color = c ? c.color : "var(--text-2)";
    return `
      <span class="bench-city-chip">
        <span class="bench-city-chip__dot" style="background:${color}"></span>
        ${escapeHtml(name)}${c ? "" : " <small>нет оценки</small>"}
        <button type="button" class="bench-city-chip__x" data-city="${escapeHtml(name)}" aria-label="Убрать ${escapeHtml(name)}">×</button>
      </span>
    `;
  }).join("");

  $("#benchCities").querySelectorAll(".bench-city-chip__x").forEach(btn => {
    btn.addEventListener("click", () => removeBenchCity(btn.dataset.city));
  });
}

function initBenchCityPicker() {
  const input = $("#benchCity");
  const box = $("#benchSuggest");

  input.addEventListener("input", () => {
    const q = input.value.trim().toLowerCase().replace("ё", "е");
    if (q.length < 2) { box.hidden = true; return; }
    const items = CITIES
      .filter(c => c.name.toLowerCase().replace("ё", "е").includes(q))
      .slice(0, 6);
    if (!items.length) { box.hidden = true; return; }
    box.innerHTML = items.map((it, i) => `
      <button type="button" class="suggest__item" data-i="${i}">
        <b>${escapeHtml(it.name)}</b><small>${escapeHtml(it.region)} · цены ×${(0.80 + cityTier(it.pop) * 0.20).toFixed(2)}</small>
      </button>
    `).join("");
    box.hidden = false;
    box.querySelectorAll(".suggest__item").forEach(btn => {
      btn.addEventListener("click", () => {
        addBenchCity(items[Number(btn.dataset.i)].name);
        input.value = "";
        box.hidden = true;
      });
    });
  });

  input.addEventListener("blur", () => setTimeout(() => { box.hidden = true; }, 150));
}

function syncBenchWithCity() {
  if (!city || !city.name) return;
  if (!benchState.cities.includes(city.name)) {
    benchState.cities.unshift(city.name);
    if (benchState.cities.length > 4) benchState.cities.length = 4;
    renderBenchCities();
  }
}

function initBench() {
  document.querySelectorAll("#benchScope .chip").forEach(chip => {
    chip.addEventListener("click", () => {
      document.querySelectorAll("#benchScope .chip").forEach(c => c.classList.toggle("is-active", c === chip));
      benchState.budget = chip.dataset.scope;
      renderBench();
    });
  });

  $("#benchMine").addEventListener("click", () => {
    benchState.mine = !benchState.mine;
    renderBench();
  });

  initBenchCityPicker();

  syncBenchWithCity();
  renderBenchCities();

  const catChips = [{ id: "all", name: "Все" }].concat(activeCats());
  $("#benchCat").innerHTML = catChips
    .map(c => `<button type="button" class="chip ${c.id === "all" ? "is-active" : ""}" data-cat="${c.id}">${c.emoji ? c.emoji + " " : ""}${c.name}</button>`)
    .join("");

  $("#benchCat").querySelectorAll(".chip").forEach(chip => {
    chip.addEventListener("click", () => {
      benchState.cat = chip.dataset.cat;
      renderBench();
    });
  });

  renderBench();
}

/* ---------- продуктовая корзина ---------- */

const BASKET_TIERS = {
  econ: { label: "Эконом", mult: 1.00, items: [
    ["Гречка/рис/макароны", "крупы, 3 кг", 210],
    ["Хлеб и выпечка", "8 буханок", 320],
    ["Молоко 2.5%", "8 л", 560],
    ["Кефир/простокваша", "4 л", 320],
    ["Творог", "1 кг", 320],
    ["Сыр", "0.3 кг", 240],
    ["Масло сливочное", "0.2 кг", 220],
    ["Масло растительное", "1 л", 130],
    ["Яйца", "60 шт", 540],
    ["Курица (тушка/филе)", "3 кг", 720],
    ["Свинина/говядина (минимум)", "0.5 кг", 300],
    ["Рыба (минтай, сельдь)", "1 кг", 180],
    ["Картофель", "5 кг", 200],
    ["Капуста, морковь, лук", "4 кг", 240],
    ["Свежие овощи (огурцы, помидоры)", "1.5 кг", 300],
    ["Фрукты (яблоки, бананы)", "3 кг", 450],
    ["Сахар", "2 кг", 180],
    ["Соль, специи", "—", 100],
    ["Чай", "100 г", 150],
    ["Кофе (растворимый)", "50 г", 160],
  ]},
  std: { label: "Стандарт", mult: 1.45, items: [
    ["Крупы и макароны", "4 кг, ассорти", 380],
    ["Хлеб и выпечка", "10 буханок", 450],
    ["Молоко 3.2%", "10 л", 780],
    ["Йогурты, снежки", "8 шт", 400],
    ["Творог, сырки", "1.5 кг", 560],
    ["Сыр", "0.5 кг", 480],
    ["Масло сливочное", "0.3 кг", 360],
    ["Масло растительное", "1.5 л", 240],
    ["Яйца", "60 шт", 540],
    ["Курица (филе, бедра)", "3.5 кг", 900],
    ["Мясо (говядина, свинина)", "1.5 кг", 1100],
    ["Рыба (горбуша, треска)", "1.5 кг", 500],
    ["Колбаса, сосиски", "1 кг", 550],
    ["Картофель", "5 кг", 200],
    ["Овощи свежие", "5 кг", 700],
    ["Фрукты и ягоды", "5 кг", 1000],
    ["Сахар", "2 кг", 180],
    ["Консервы (тушка, горошек)", "6 банок", 480],
    ["Чай, кофе", "200 г + 100 г", 500],
    ["Сладкое (печенье, конфеты)", "1 кг", 400],
  ]},
  prem: { label: "Премиум", mult: 2.10, items: [
    ["Крупы (булгур, киноа, рис)", "4 кг", 700],
    ["Хлеб и выпечка", "10 шт", 650],
    ["Молоко (отборное)", "12 л", 1200],
    ["Йогурты, творог (фермерский)", "12 шт/кг", 1000],
    ["Сыр (пармезан, бри)", "0.8 кг", 1200],
    ["Масло сливочное 82.5%", "0.5 кг", 700],
    ["Масло (оливковое)", "1 л", 800],
    ["Яйца (фермерские)", "60 шт", 750],
    ["Курица (филе охлаждённое)", "4 кг", 1300],
    ["Мясо (мраморная говядина)", "2 кг", 2200],
    ["Рыба (лосось, сёмга)", "2 кг", 1900],
    ["Морепродукты", "1 кг", 900],
    ["Деликатесы (прошутто, хамон)", "0.4 кг", 800],
    ["Овощи (свежие, ассорти)", "6 кг", 1100],
    ["Фрукты, ягоды, экзотика", "7 кг", 1900],
    ["Орехи, сухофрукты", "1 кг", 800],
    ["Сахар, мёд", "2 кг + 0.5 кг", 600],
    ["Чай, кофе (зерно)", "250 г + 250 г", 1300],
    ["Сладкое (шоколад, десерты)", "1.5 кг", 900],
    ["Вода, соки", "12 л", 600],
  ]},
};

let basketTier = "econ";

function cityPriceMult() {
  if (!city || !city.pop) return 1.0;
  return 0.80 + cityTier(city.pop) * 0.20;
}

function renderBasket() {
  const body = $("#basketBody");
  document.querySelectorAll("#basketScope .chip").forEach(ch =>
    ch.classList.toggle("is-active", ch.dataset.tier === basketTier));

  const tier = BASKET_TIERS[basketTier];
  const cityMult = cityPriceMult();
  const rows = tier.items.map(([name, qty, base]) => {
    const total = Math.round(base * tier.mult * cityMult / 10) * 10;
    return `
      <div class="basket-row">
        <span class="basket-row__name">${name} <small>${qty}</small></span>
        <span class="basket-row__sum">${fmt(total)}</span>
      </div>
    `;
  }).join("");
  const totalSum = tier.items.reduce((s, [, , base]) => s + base * tier.mult * cityMult, 0);

  const where = city && city.name
    ? "Оценка цен: " + city.name
    : "Оценка цен: средняя по РФ (город не выбран)";

  const r = buildPlan();
  let planLink = "";
  if (r && r.plan && r.plan.food > 0) {
    const food = r.plan.food;
    const share = Math.round(totalSum / food * 100);
    const over = totalSum > food;
    planLink = `
      <div class="basket-plan-link${over ? " is-over" : ""}">
        <div class="basket-plan-link__top">
          <span>🧮 Корзина против плана на еду</span>
          <b>${over ? "+" : ""}${fmt(Math.round(totalSum) - food)}</b>
        </div>
        <p class="city-meta" style="margin:4px 0 0">Корзина «${tier.label.toLowerCase()}» — ${fmt(Math.round(totalSum))}/мес, план держит на продукты ${fmt(food)}. Корзина занимает ${share}% продуктового лимита; свободных трат в бюджете — ${fmt(Math.round(r.flexible))}/мес.</p>
      </div>
    `;
  } else {
    planLink = `<p class="city-meta" style="margin:8px 0 0">Задайте доход на вкладке «План» — свяжем корзину с бюджетом: покажем, какую долю продуктового лимита занимает этот набор.</p>`;
  }

  body.innerHTML = `
    <p class="city-meta">${where} · множитель ×${cityMult.toFixed(2)}</p>
    ${rows}
    <div class="basket-row basket-row--total">
      <span class="basket-row__name">Итого на месяц</span>
      <span class="basket-row__sum">${fmt(Math.round(totalSum))}</span>
    </div>
    ${planLink}
  `;
  renderMenu();
  renderShop();
}

function basketCityOptions() {
  const names = CITIES.map(c => c.name);
  if (city.name && city.source === "manual" && !names.includes(city.name)) names.unshift(city.name);
  return names;
}

function renderBasketCity() {
  const sel = $("#basketCity");
  sel.innerHTML = `<option value="">Средняя по РФ</option>` + basketCityOptions()
    .map(n => `<option value="${escapeHtml(n)}"${n === city.name ? " selected" : ""}>${escapeHtml(n)}</option>`)
    .join("");
  const meta = $("#basketCityMeta");
  if (!city.name) {
    meta.textContent = "Цены — средние по России. Выберите город для точной оценки.";
  } else if (city.pop) {
    meta.textContent = (city.region ? city.name + " · " + city.region : city.name)
      + " · цены ×" + cityPriceMult().toFixed(2);
  } else {
    meta.textContent = city.name + " · города нет в базе — цены средние по РФ";
  }
}

function applyBasketCity(hit) {
  city = {
    name: hit.name,
    region: hit.region || "",
    pop: hit.pop !== undefined ? hit.pop : null,
    lat: hit.lat !== undefined ? hit.lat : null,
    lon: hit.lon !== undefined ? hit.lon : null,
    source: hit.source || "local",
  };
  saveCity();
  updateCityMeta();
  renderBasketCity();
  renderBasket();
  syncBenchWithCity();
}

function initBasket() {
  document.querySelectorAll("#basketScope .chip").forEach(chip => {
    chip.addEventListener("click", () => {
      basketTier = chip.dataset.tier;
      renderBasket();
    });
  });

  $("#basketCity").addEventListener("change", () => {
    const name = $("#basketCity").value;
    if (!name) {
      city = { name: "", region: "", pop: null, lat: null, lon: null, source: "" };
      saveCity();
      updateCityMeta();
      renderBasketCity();
      renderBasket();
      syncBenchWithCity();
      return;
    }
    const hit = findCity(name);
    if (!hit) return;
    applyBasketCity(hit);
    toast("Цены: " + hit.name);
  });

  $("#basketGeoBtn").addEventListener("click", () => {
    if (!navigator.geolocation) {
      toast("Геолокация недоступна");
      return;
    }
    toast("Определяю город…");
    navigator.geolocation.getCurrentPosition(pos => {
      const near = nearestCity(pos.coords.latitude, pos.coords.longitude);
      if (near) {
        applyBasketCity({ ...near, source: "gps" });
        toast("Город: " + near.name);
      } else {
        toast("Поблизости нет города из базы");
      }
    }, () => toast("Доступ к геолокации отклонён"), { enableHighAccuracy: false, timeout: 10000 });
  });

  renderBasketCity();
  renderBasket();
}

/* ---------- меню на неделю ---------- */

const WEEK_MENU = {
  econ: {
    note: "Эконом: сытно и просто, всё из базовой корзины, готовка 20–40 минут.",
    dishes: ["Борщ на курином бульоне", "Плов с курицей", "Макароны по-флотски", "Картофельное рагу с капустой", "Куриный суп с лапшой", "Гречка с луком и морковью", "Омлет с овощами и хлеб"],
    staples: ["крупы", "картофель", "капуста, морковь, лук", "курица", "яйца", "хлеб"],
  },
  std: {
    note: "Стандарт: разнообразнее белок и овощи, готовка 30–50 минут.",
    dishes: ["Суп-лапша с курицей", "Тушёная говядина с рисом", "Котлеты с картофельным пюре", "Рыба, запечённая с овощами", "Паста с фаршем и томатами", "Плов с говядиной", "Овощное рагу с куриным филе"],
    staples: ["крупы", "картофель", "овощи свежие", "курица", "мясо (говядина", "рыба (горбуша", "яйца"],
  },
  prem: {
    note: "Премиум: рыба, мясо и крупы получше, без ресторанной суеты.",
    dishes: ["Стейк из лосося с булгуром", "Ризотто с грибами и пармезаном", "Стейк из говядины с овощами", "Креветки в сливочном соусе с пастой", "Куриные грудки с киноа", "Котлеты из сёмги с рисом", "Том-ям с морепродуктами"],
    staples: ["крупы (булгур", "овощи (свежие", "курица (филе", "мясо (мраморная", "рыба (лосось", "морепродукты", "яйца (фермерские"],
  },
};

function renderMenu() {
  const m = WEEK_MENU[basketTier] || WEEK_MENU.econ;
  const icons = ["🍲", "🥘", "🍝", "🥗", "🍜", "🍛", "🍳"];
  const days = ["Пн", "Вт", "Ср", "Чт", "Пт", "Сб", "Вс"];
  const cityMult = cityPriceMult();
  const tier = BASKET_TIERS[basketTier];
  const basketSum = Math.round(tier.items.reduce((s, [, , base]) => s + base * tier.mult * cityMult, 0));
  const perDay = Math.round(basketSum / 30);
  const where = city && city.name ? "для " + city.name : "по средней цене РФ";
  $("#menuBody").innerHTML = `
    <p class="city-meta" style="margin-bottom:6px">${m.note} Набор ${where}: около ${fmt(perDay)} в день на продукты из корзины «${tier.label.toLowerCase()}».</p>
    ${m.dishes.map((d, i) => `
      <div class="menu-row">
        <span class="menu-row__day">${days[i]}</span>
        <span class="menu-row__dish">${icons[i]} ${d}</span>
      </div>
    `).join("")}
    <p class="city-meta" style="margin:8px 0 0">Блюда собраны из корзины: ${m.staples.slice(0, 5).join(", ")}.</p>
  `;
}

/* ---------- как ходить в магазин ---------- */

function shopContextTips() {
  const tips = [];
  const tier = BASKET_TIERS[basketTier];
  const cityMult = cityPriceMult();
  const r = buildPlan();
  const basketSum = Math.round(tier.items.reduce((s, [, , base]) => s + base * tier.mult * cityMult, 0));

  if (city && city.name && city.pop) {
    tips.push({
      icon: "📍",
      t: "Цены вашего города: " + city.name,
      d: "Корзина «" + tier.label.toLowerCase() + "» здесь стоит " + fmt(basketSum) + "/мес (множитель ×" + cityMult.toFixed(2) + "). Ходите с фиксированной суммой наличных или отдельной картой — предел удерживает траты лучше списка.",
    });
  } else if (city && city.name) {
    tips.push({
      icon: "📍",
      t: "Город без оценки цен: " + city.name,
      d: "Точного коэффициента нет — считаем по средней по РФ. Корзина «" + tier.label.toLowerCase() + "» — ориентир " + fmt(basketSum) + "/мес.",
    });
  } else {
    tips.push({
      icon: "📍",
      t: "Город не выбран",
      d: "Корзина сейчас по средней цене РФ. Выберите город в списке над корзиной — цены и советы пересчитаются под него.",
    });
  }

  if (r && r.flexible > 0) {
    const day = Math.round(r.flexible / 30);
    tips.push({
      icon: "💳",
      t: "Ваш дневной лимит: " + fmt(day),
      plan: true,
      d: "План даёт " + fmt(Math.round(r.flexible)) + " свободных в месяц — это " + fmt(day) + " в день на еду, транспорт и кофе. Держите предел продуктового чека около " + fmt(Math.max(300, Math.round(day * 0.35))) + " за выход в магазин.",
    });
  } else if (r) {
    tips.push({
      icon: "💳",
      t: "План не сходится",
      plan: true,
      d: "Свободных денег нет — каждый поход в магазин сейчас уходит в фикс или долги. Вернитесь на «План» и разгрузите обязательные платежи, иначе корзина не поможет.",
    });
  }

  tips.push({ icon: "📝", t: "Список — закон", d: "Покупайте только то, что написано заранее. Внеплановые позиции в среднем добавляют к чеку 20–30%: это и есть цена отсутствия списка." });
  tips.push({ icon: "🍔", t: "Не ходите голодным", d: "Голодный мозг покупает калории и «мелочи» — чек растёт в среднем на 15%. Даже перекус перед входом экономит реальные деньги." });
  tips.push({ icon: "⚖️", t: "Считайте цену за кг и за литр", d: "Глаз цепляется за цену упаковки: «выгодная» маленькая упаковка бывает дороже до 40% на килограмм. Ищите на ценнике мелкую строку «цена за кг»." });
  tips.push({ icon: "🏷️", t: "Скидка — не причина покупать", d: "Вопрос один: «купил бы это без скидки?» Если нет — вы не экономите, а тратите. Настоящая цена товара — та, за которую берёте его прямо сейчас." });
  tips.push({ icon: "🧊", t: "Заморозка — друг бюджета", d: "Мясо, рыба, овощи и хлеб из морозилки дешевле и не портятся: меньше выброшенной еды — прямой выигрыш без урезания качества." });

  if (r && r.savings > 0) {
    tips.push({
      icon: "🏦",
      t: "Сэкономленное — сразу в подушку",
      plan: true,
      d: "Чек ниже плана — переводите разницу в накопления в тот же день: при ставке " + fmt(Math.round(r.savings)) + "/мес подушка на " + cushionMonths() + " мес. соберётся заметно раньше.",
    });
  }

  return tips;
}

function renderShop() {
  $("#shopBody").innerHTML = shopContextTips().map(s => `
    <div class="advice-item">
      <div class="advice-item__icon">${s.icon}</div>
      <div class="advice-item__body">
        <div class="advice-item__title">${s.t}</div>
        ${s.plan ? '<span class="shop-tip-plan">по плану</span>' : ""}
        <div class="advice-item__text">${s.d}</div>
      </div>
    </div>
  `).join("");
}

function initShop() {
  renderShop();
}

/* ---------- уловки: аккордеон ---------- */

function initTricks() {
  $("#tricksList").innerHTML = planTricks().map(t => `
    <div class="trick">
      <div class="trick__name">${t.name}<span class="trick__tag">${t.tag}</span></div>
      <div class="trick__text">${t.text}</div>
    </div>
  `).join("");

  $("#tricksToggle").addEventListener("click", () => {
    const willOpen = $("#tricksBody").hidden;
    $("#tricksBody").hidden = !willOpen;
    const head = $("#tricksToggle");
    head.setAttribute("aria-expanded", willOpen ? "true" : "false");
    head.querySelector(".tricks-fold__sign").textContent = willOpen ? "−" : "+";
  });
}

function initEvents() {
  $("#addBtn").addEventListener("click", openSheet);
  $("#cancelBtn").addEventListener("click", closeSheet);
  $("#sheetBackdrop").addEventListener("click", closeSheet);
  $("#txForm").addEventListener("submit", submitTx);
  $("#themeToggle").addEventListener("click", toggleTheme);

  $("#clearAll").addEventListener("click", () => {
    if (confirm("Удалить все записи? Действие необратимо.")) {
      state.transactions = [];
      save();
      render();
      toast("Все записи удалены");
    }
  });

  document.querySelectorAll(".period-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      currentPeriod = btn.dataset.period;
      document.querySelectorAll(".period-btn").forEach(b => {
        b.classList.toggle("is-active", b === btn);
        b.setAttribute("aria-selected", b === btn ? "true" : "false");
      });
      render();
    });
  });

  document.querySelectorAll(".tab").forEach(tab => {
    tab.addEventListener("click", () => {
      document.querySelectorAll(".tab").forEach(t => t.classList.toggle("is-active", t === tab));
      document.querySelectorAll(".screen").forEach(s => s.classList.remove("is-visible"));
      $(`#screen-${tab.dataset.screen}`).classList.add("is-visible");
      document.querySelector(".period-nav").style.display = ["plan", "cart"].includes(tab.dataset.screen) ? "none" : "flex";
    });
  });

  document.addEventListener("keydown", e => {
    if (e.key === "Escape") closeSheet();
  });

  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", () => {
    if (!localStorage.getItem(THEME_KEY)) {
      initTheme();
      drawChart(summarize(filtered()).byCat, summarize(filtered()).total);
    }
  });
}

/* ---------- старт ---------- */

function safeStart(name, fn) {
  try {
    fn();
  } catch (e) {
    try {
      console.error("init failed: " + name, e);
    } catch (e2) { /* ignore */ }
  }
}

safeStart("theme", initTheme);
safeStart("load", load);
safeStart("loadPlan", loadPlan);
safeStart("loadCity", loadCity);
safeStart("events", initEvents);
safeStart("plan", initPlan);
safeStart("bench", initBench);
safeStart("basket", initBasket);
safeStart("shop", initShop);
safeStart("tricks", initTricks);
safeStart("catEdit", renderCatEdit);
safeStart("render", render);
safeStart("renderPlan", renderPlan);
if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
