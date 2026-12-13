/* Lands n Lords: map, listings, filters, listing card, list view, sharing, settings.
   Settings live in index.html (CONFIG). Text shown to people goes through t() (js/i18n.js). */

const DEALS = {
  rent:  { label: "For rent",  chip: "Rent",  letter: "R" },
  sale:  { label: "For sale",  chip: "Sale",  letter: "S" },
  lease: { label: "For lease", chip: "Lease", letter: "L" },
  bnb:   { label: "BnB stay",  chip: "BnB",   letter: "B" },
  pg:    { label: "PG / Hostel", chip: "PG",  letter: "P" }
};
const CATS = {
  house: { label: "Houses", one: "House", deals: ["rent", "sale", "lease", "bnb", "pg"] },
  land:  { label: "Lands",  one: "Land",  deals: ["sale", "lease"] }
};
/* Structured details owners pick from; visitors filter on them. */
const HOUSE_KINDS = { flat: "Apartment flat", house: "Independent house", villa: "Villa", portion: "Portion / floor" };
const LAND_KINDS = { residential: "Residential plot", agricultural: "Agricultural land", commercial: "Commercial plot" };
const FACING = { east: "East", west: "West", north: "North", south: "South", ne: "North-east", nw: "North-west", se: "South-east", sw: "South-west" };
const FURNISHING = { unfurnished: "Unfurnished", semi: "Semi-furnished", full: "Fully furnished" };
const TENANTS = { family: "Family", bachelors: "Bachelors", any: "Anyone" };
const APPROVAL = { vmrda: "VMRDA", dtcp: "DTCP", rera: "RERA", panchayat: "Panchayat", other: "Other", unsure: "Not sure" };
const BHKS = [1, 2, 3, 4, 5];
const SQYD_PER_ACRE = 4840;
/* Land units used in Andhra Pradesh: 1 acre = 100 cents = 40 guntas = 4,840 sq yd (gajalu). */
const SQYD_PER = { sqyd: 1, cent: 48.4, gunta: 121, acre: SQYD_PER_ACRE };
const LAND_UNITS = { sqyd: "sq yd", cent: "cents", gunta: "guntas", acre: "acres" };
const PER_UNIT = { sqyd: "{amt} / sq yd", cent: "{amt} / cent", gunta: "{amt} / gunta", acre: "{amt} / acre" };
function landSizeText(sp, tr) {
  tr = tr || t;
  const u = SQYD_PER[sp.size_unit] ? sp.size_unit : "sqyd";
  return (u === "sqyd" ? Number(sp.size).toLocaleString("en-IN") : trimNum(sp.size)) + " " + tr(LAND_UNITS[u]);
}
/* The same land size in the other common units, e.g. "= 242 sq yd · 5 cents · 0.05 acres". */
function landSizeAlso(sp) {
  const yd = landSqyd(sp);
  if (!yd) return "";
  const u = SQYD_PER[sp.size_unit] ? sp.size_unit : "sqyd";
  const out = [];
  if (u !== "sqyd") out.push(Math.round(yd).toLocaleString("en-IN") + " " + t("sq yd"));
  if (u !== "cent") out.push(trimNum(yd / SQYD_PER.cent) + " " + t("cents"));
  if (u !== "acre" && yd >= SQYD_PER.cent * 20) out.push(trimNum(yd / SQYD_PER_ACRE) + " " + t("acres"));
  if (u !== "gunta" && yd >= SQYD_PER.gunta * 2 && u !== "sqyd") out.push(trimNum(yd / SQYD_PER.gunta) + " " + t("guntas"));
  return out.length ? "= " + out.join(" · ") : "";
}
/* How long a live listing stays up before the owner must confirm it (matches listing_lifetime
   in supabase/schema.sql). null = BnB stays run continuously until the owner stops them. */
const LIFETIME_DAYS = (category, deal) => deal === "bnb" || deal === "pg" ? null : category === "house" && deal === "rent" ? 15 : category === "land" ? 60 : 30;
const CLOSE_REASON = { rent: "rented", sale: "sold", lease: "leased", bnb: "withdrawn", pg: "withdrawn" };
/* PG / hostel details. Prices are per bed per month. */
const PG_FOR = { boys: "Boys", girls: "Girls", coliving: "Co-living (anyone)" };
const SHARING = { single: "Single room", double: "2 sharing", triple: "3 sharing", four: "4+ sharing" };
const PG_FOOD = { none: "No food", veg: "Veg food", nonveg: "Veg and non-veg food" };
const MEALS = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };
const PG_AC = { no: "Non-AC", yes: "AC", both: "AC and non-AC rooms" };
const PG_FACILITIES = { wifi: "Wi-Fi", laundry: "Laundry", housekeeping: "Room cleaning", power: "Power backup", hotwater: "Hot water",
  bath: "Attached bathroom", cctv: "CCTV", warden: "Warden / security", parking: "Parking", study: "Study room", gym: "Gym" };
const pgRooms = sp => Object.keys(SHARING).filter(k => sp && sp.rooms && Number(sp.rooms[k]) > 0);
const bedsFree = l => (l.deal === "pg" && l.specs && l.specs.beds_free != null && l.specs.beds_free !== "") ? Number(l.specs.beds_free) : null;

const isDirect = l => CONFIG.directContact.includes(l.category + "-" + l.deal);
const $ = id => document.getElementById(id);
const digits = s => String(s || "").replace(/\D/g, "");
const DAY = 86400000;

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}
function inp(tag, props) { const n = document.createElement(tag); Object.assign(n, props || {}); return n; }
function fieldOf(label, control) { const w = el("label", "field"); w.append(el("span", "", label), control); return w; }
function btnEl(text, cls, fn) { const b = el("button", cls, text); b.type = "button"; b.addEventListener("click", fn); return b; }
function say(node, kind, text) { node.className = "msg " + kind; node.textContent = text; }
let toastTimer;
function toast(msg) {
  const tt = $("toast");
  tt.textContent = msg; tt.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { tt.hidden = true; }, 3600);
}
const ICONS = {
  chat: '<path d="M4 20l1.3-3.9A8 8 0 1 1 8 19.1z"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  pin: '<path d="M12 21s-7-6.1-7-11a7 7 0 0 1 14 0c0 4.9-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  video: '<rect x="3" y="6" width="13" height="12" rx="2"/><path d="m16 10 5-3v10l-5-3z"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  heart: '<path d="M12 20s-7.5-4.6-9.2-9.3C1.6 7.3 4 4 7.4 4c2 0 3.5 1.1 4.6 2.7C13.1 5.1 14.6 4 16.6 4 20 4 22.4 7.3 21.2 10.7 19.5 15.4 12 20 12 20z"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  bell: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 8-3 8h18s-3-1-3-8M13.7 21a2 2 0 0 1-3.4 0"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M16 3v4M8 3v4M3 10h18"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  compare: '<path d="M7 4 3 8l4 4M3 8h13M17 12l4 4-4 4M21 16H8"/>',
  star: '<path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
  tag: '<path d="M3 12V4a1 1 0 0 1 1-1h8l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.5"/>',
  ruler: '<path d="M3 17 17 3l4 4L7 21z"/><path d="m7 13 2 2M10 10l2 2M13 7l2 2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'
};
function icon(name) {
  const n = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  n.setAttribute("viewBox", "0 0 24 24"); n.setAttribute("aria-hidden", "true"); n.setAttribute("class", "ico");
  n.innerHTML = ICONS[name];
  return n;
}
function waLink(number, message) {
  let n = digits(number);
  if (n.length === 10) n = "91" + n;
  return "https://wa.me/" + n + "?text=" + encodeURIComponent(message);
}
function youtubeId(v) {
  if (!v) return "";
  const m = String(v).match(/(?:youtu\.be\/|[?&]v=|\/shorts\/|\/embed\/|\/live\/)([A-Za-z0-9_-]{11})/);
  if (m) return m[1];
  return /^[A-Za-z0-9_-]{11}$/.test(v.trim()) ? v.trim() : "";
}
const isUploadedVideo = v => /^https:\/\/\S+\/storage\/v1\/object\/public\/videos\//.test(String(v || ""));
/* Instagram reel or post link -> embed address, e.g. instagram.com/reel/ABC123/ */
function instaEmbed(url) {
  const m = String(url || "").match(/instagram\.com\/(?:[\w.]+\/)?(reels?|p|tv)\/([\w-]{5,40})/i);
  if (!m) return "";
  const kind = /^p$/i.test(m[1]) ? "p" : "reel";
  return "https://www.instagram.com/" + kind + "/" + m[2] + "/embed/";
}
const hasVideo = l => !!(l && (instaEmbed(l.reel) || youtubeId(l.video) || isUploadedVideo(l.video)));

/* ---- Usage counts (numbers only; see daily_stats in supabase/schema.sql) ---- */
const counted = new Set();
function track(kind, key) {
  if (typeof sb === "undefined" || !sb) return;
  const k = kind + ":" + (key || "");
  if ((kind === "view" || kind === "visit") && counted.has(k)) return;
  counted.add(k);
  sb.rpc("track", { p_kind: kind, p_key: key || "" }).then(() => {}, () => {});
}

/* ---- Prices and details ---- */
/* English text with {placeholders} filled in: what is stored in the database. */
const en = (s, vars) => vars ? s.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m)) : s;
const trimNum = n => String(Math.round(n * 100) / 100);
function inr(n) { return "₹" + Math.round(n).toLocaleString("en-IN"); }
function shortInr(n, tr) {
  if (n >= 1e7) return "₹" + trimNum(n / 1e7) + " " + tr("Crore");
  if (n >= 1e5) return "₹" + trimNum(n / 1e5) + " " + tr("Lakh");
  return inr(n);
}
/* english=true gives the text stored in the database (also read by the assistant). */
function formatPrice(value, deal, unit, english) {
  const tr = english ? en : t;
  if (!(value > 0)) return "";
  if (deal === "rent") return inr(value) + " " + tr("/ month");
  if (deal === "bnb") return inr(value) + " " + tr("/ night");
  if (deal === "pg") return tr("from {price} / bed / month", { price: inr(value) });
  if (deal === "lease") return unit === "month" ? inr(value) + " " + tr("/ month") : shortInr(value, tr) + " " + tr("lease");
  return shortInr(value, tr);
}
const priceOf = l => l.priceValue ? formatPrice(l.priceValue, l.deal, (l.specs || {}).price_unit) : (l.price || t("Price on request"));
function composeDetails(category, deal, sp, english) {
  const tr = english ? en : t;
  sp = sp || {};
  const parts = [];
  if (category === "house" && deal === "pg") {
    if (PG_FOR[sp.pg_for]) parts.push(tr(PG_FOR[sp.pg_for]));
    const rooms = pgRooms(sp);
    if (rooms.length) parts.push(rooms.map(k => tr(SHARING[k])).join(", "));
    if (PG_FOOD[sp.food]) parts.push(tr(PG_FOOD[sp.food]));
    if (PG_AC[sp.ac]) parts.push(tr(PG_AC[sp.ac]));
  } else if (category === "house") {
    if (sp.project) parts.push(sp.builder ? tr("New project by {builder}", { builder: sp.builder }) : tr("New project"));
    if (sp.bhk) parts.push(sp.bhk >= 5 ? "5+ BHK" : sp.bhk + " BHK");
    if (sp.kind && HOUSE_KINDS[sp.kind]) parts.push(tr(HOUSE_KINDS[sp.kind]));
    if (sp.sqft) parts.push(Number(sp.sqft).toLocaleString("en-IN") + " " + tr("sq ft"));
    if (sp.facing && FACING[sp.facing]) parts.push(tr("{dir} facing", { dir: tr(FACING[sp.facing]) }));
    if (sp.furnishing && FURNISHING[sp.furnishing]) parts.push(tr(FURNISHING[sp.furnishing]));
    if (deal === "rent" && sp.tenants && sp.tenants !== "any" && TENANTS[sp.tenants]) parts.push(tr("For {who}", { who: tr(TENANTS[sp.tenants]).toLowerCase() }));
    if (deal === "bnb" && sp.guests) parts.push(tr("Sleeps {n}", { n: sp.guests }));
  } else {
    if (sp.kind && LAND_KINDS[sp.kind]) parts.push(tr(LAND_KINDS[sp.kind]));
    if (sp.size) parts.push(landSizeText(sp, tr));
    if (sp.facing && FACING[sp.facing]) parts.push(tr("{dir} facing", { dir: tr(FACING[sp.facing]) }));
    if (sp.approval && APPROVAL[sp.approval] && sp.approval !== "unsure" && sp.approval !== "other") parts.push(tr("{body} approved", { body: APPROVAL[sp.approval] }));
  }
  if (sp.extra) parts.push(String(sp.extra));
  return parts.join(" · ");
}
const detailsOf = l => l.specs && Object.keys(l.specs).length ? composeDetails(l.category, l.deal, l.specs) : (l.details || "");
const dealLabel = l => t(CATS[l.category].one) + " · " + t(DEALS[l.deal].label);

/* ---- Google Sheet (CSV) reading ---- */
function parseCsv(text) {
  const rows = []; let row = [], cell = "", q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; }
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === ",") { row.push(cell); cell = ""; }
    else if (c === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (c !== "\r") cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
function rowsToListings(rows) {
  if (!rows.length) return [];
  const head = rows[0].map(h => h.trim().toLowerCase().replace(/[\s_]+/g, ""));
  const out = [];
  for (const r of rows.slice(1)) {
    const o = {};
    head.forEach((h, i) => { o[h] = (r[i] || "").trim(); });
    const category = (o.category || "").toLowerCase();
    const deal = (o.deal || "").toLowerCase();
    const lat = parseFloat(o.lat), lng = parseFloat(o.lng);
    const status = (o.status || "active").toLowerCase();
    if (!CATS[category] || !CATS[category].deals.includes(deal) || !isFinite(lat) || !isFinite(lng) || status !== "active" || !o.id) continue;
    out.push({
      id: o.id, category, deal, title: o.title || CATS[category].one, area: o.area || "", lat, lng,
      price: o.price || "", details: o.details || "", description: o.description || "",
      video: o.video || "", specs: {}, priceValue: null,
      photos: (o.photos || "").split(/[\s|]+/).filter(u => /^https:\/\//.test(u)),
      // Owner details are kept only for direct-contact listings, even if someone types them elsewhere.
      ownerName: isDirect({ category, deal }) ? (o.ownername || "") : "",
      ownerPhone: isDirect({ category, deal }) ? (o.ownerphone || "") : ""
    });
  }
  return out;
}

/* ---- State ---- */
let listings = [];
let category = "house";
let dealFilter = "all";
let selectedId = null;
let map = null, layer = null;
const markers = new Map();
const store = {
  get(k, d) { try { const v = localStorage.getItem("landsnlords." + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem("landsnlords." + k, JSON.stringify(v)); } catch (e) {} }
};

/* ---- Reviews (stars); only approved reviews are loaded ---- */
const ratingOf = l => l.rating && l.rating.n ? l.rating : null;
function starsText(v) { const n = Math.round(v); return "★★★★★".slice(0, n) + "☆☆☆☆☆".slice(0, 5 - n); }
function ratingChip(l, long) {
  const r = ratingOf(l);
  if (!r) return null;
  const c = el("span", "rating");
  c.append(el("b", "", "★ " + r.avg.toFixed(1)), document.createTextNode(long ? " · " + (r.n === 1 ? t("1 review") : t("{n} reviews", { n: r.n })) : " (" + r.n + ")"));
  return c;
}

/* ---- BnB availability, like Airbnb: check-in from 2 PM, check-out by 11 AM ---- */
const CHECKIN_HOUR = 14, CHECKOUT_HOUR = 11;
function dayStr(d) { const x = new Date(d); x.setMinutes(x.getMinutes() - x.getTimezoneOffset()); return x.toISOString().slice(0, 10); }
const atHour = (iso, h) => new Date(iso + "T" + String(h).padStart(2, "0") + ":00:00");
function addDays(iso, n) { const d = atHour(iso, 12); d.setDate(d.getDate() + n); return dayStr(d); }
const todayStr = () => dayStr(Date.now());
const blocksOf = l => (l.blocks || []).map(b => [new Date(b.starts_at), new Date(b.ends_at)]);
/* A night (check-in day iso) is free when no occupied period overlaps 2 PM that day to 11 AM next day. */
function nightFree(l, iso) {
  const s = atHour(iso, CHECKIN_HOUR), e = atHour(addDays(iso, 1), CHECKOUT_HOUR);
  return !blocksOf(l).some(([a, b]) => a < e && b > s);
}
function rangeFree(l, from, to) { for (let d = from; d < to; d = addDays(d, 1)) if (!nightFree(l, d)) return false; return true; }
/* When the stay becomes free again, if it is occupied right now (joining back-to-back bookings). */
function occupiedUntil(l) {
  if (!l || l.deal !== "bnb") return null;
  const now = Date.now();
  let end = null;
  blocksOf(l).sort((x, y) => x[0] - y[0]).forEach(([a, b]) => {
    if (end === null) { if (a <= now && b > now) end = b; }
    else if (a <= end && b > end) end = b;
  });
  return end;
}
const fmtDateTime = d => new Date(d).toLocaleString(LOCALE, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
function availabilityBadge(l) {
  if (l.deal === "pg") {
    const b = bedsFree(l);
    if (b === null) return null;
    return b > 0 ? el("span", "badge free", b === 1 ? t("1 bed free") : t("{n} beds free", { n: b })) : el("span", "badge busy", t("Full now"));
  }
  if (l.deal !== "bnb" || l.sample) return null;
  const until = occupiedUntil(l);
  return until ? el("span", "badge busy", t("Occupied until {when}", { when: fmtDateTime(until) })) : el("span", "badge free", t("Available now"));
}
/* Available stays first; everything else keeps its order. */
/* Lists: free before occupied (BnB), and featured (paid) listings first within each. */
const isFeatured = l => !!(l && l.featuredUntil && new Date(l.featuredUntil) > Date.now());
const featuredBadge = () => el("span", "badge feat", "★ " + t("Featured"));
const isFull = l => (l.deal === "bnb" && !!occupiedUntil(l)) || bedsFree(l) === 0;
const availRank = l => (isFull(l) ? 2 : 0) + (isFeatured(l) ? 0 : 1);
const availableFirst = items => items.map((l, i) => [l, i]).sort((a, b) => availRank(a[0]) - availRank(b[0]) || a[1] - b[1]).map(x => x[0]);
const monthStart = iso => iso.slice(0, 8) + "01";
function shiftMonth(iso, n) { const d = atHour(monthStart(iso), 12); d.setMonth(d.getMonth() + n); return dayStr(d).slice(0, 8) + "01"; }
/* Airbnb-style calendar: booked nights crossed out, pick check-in then check-out. */
function stayCalendar(l, state, onChange) {
  const wrap = el("div", "cal");
  const render = () => {
    wrap.textContent = "";
    const head = el("div", "cal-head");
    const first = atHour(state.month, 12);
    const prev = btnEl("‹", "cal-nav", () => { state.month = shiftMonth(state.month, -1); render(); });
    const next = btnEl("›", "cal-nav", () => { state.month = shiftMonth(state.month, 1); render(); });
    prev.setAttribute("aria-label", t("Previous month")); next.setAttribute("aria-label", t("Next month"));
    prev.disabled = state.month <= monthStart(todayStr());
    head.append(prev, el("strong", "", first.toLocaleDateString(LOCALE, { month: "long", year: "numeric" })), next);
    const grid = el("div", "cal-grid");
    for (let i = 0; i < 7; i++) grid.append(el("span", "cal-dow", new Date(2023, 0, 1 + i).toLocaleDateString(LOCALE, { weekday: "narrow" })));
    for (let i = 0; i < first.getDay(); i++) grid.append(el("span"));
    const today = todayStr();
    for (let d = state.month; d.slice(0, 7) === state.month.slice(0, 7); d = addDays(d, 1)) {
      const iso = d;
      const past = iso < today, free = nightFree(l, iso);
      const asCheckout = state.from && !state.to && iso > state.from && rangeFree(l, state.from, iso);
      const b = btnEl(String(Number(iso.slice(8))), "cal-day", () => {
        if (state.from && !state.to && iso > state.from) {
          if (rangeFree(l, state.from, iso)) { state.to = iso; render(); onChange(); }
          else toast(t("Some nights in between are booked. Choose other dates."));
          return;
        }
        if (!free) { toast(t("This night is booked.")); return; }
        state.from = iso; state.to = null; render(); onChange();
      });
      b.setAttribute("aria-label", atHour(iso, 12).toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" }) + (free ? "" : " · " + t("Booked")));
      if (past) { b.disabled = true; b.classList.add("past"); }
      else if (!free && !asCheckout) b.classList.add("busy");
      if (iso === state.from) b.classList.add("sel", "start");
      if (iso === state.to) b.classList.add("sel", "end");
      if (state.from && state.to && iso > state.from && iso < state.to) b.classList.add("inrange");
      grid.append(b);
    }
    const foot = el("div", "cal-foot");
    foot.append(el("span", "cal-key busy-key", t("Booked")));
    if (state.from) foot.append(btnEl(t("Clear dates"), "linkish", () => { state.from = null; state.to = null; render(); onChange(); }));
    wrap.append(head, grid, foot);
  };
  render();
  return wrap;
}

/* ---- Filters (per category; kept on this device) ---- */
const emptyFilters = () => ({
  house: { price: {}, kinds: [], bhk: [], furnishing: [], tenants: [], facing: [], sqftMin: "", sqftMax: "", guests: "", stayFrom: "", stayTo: "", availNow: false, verified: false, video: false, project: false, recent: 0,
           pgFor: [], sharing: [], pgFood: false, pgAc: false, bedsNow: false },
  land: { price: {}, kinds: [], facing: [], approval: [], sizeMin: "", sizeMax: "", verified: false, video: false, rated4: false, recent: 0 }
});
let filters = Object.assign(emptyFilters(), store.get("filters", {}));
const num = v => { const n = parseFloat(String(v).replace(/[^\d.]/g, "")); return isFinite(n) ? n : null; };
function landSqyd(sp) { return sp.size ? sp.size * (SQYD_PER[sp.size_unit] || 1) : null; }
function matchesFilters(l, f) {
  f = f || filters[l.category];
  const sp = l.specs || {};
  if (f.verified && !l.verified) return false;
  if (f.video && !hasVideo(l)) return false;
  if (f.recent && (!l.listed || Date.now() - new Date(l.listed) > f.recent * DAY)) return false;
  if (f.rated4 && !(ratingOf(l) && ratingOf(l).avg >= 4)) return false;
  if (f.project && !(l.specs && l.specs.project)) return false;
  const p = f.price[l.deal];
  if (p && (num(p.min) || num(p.max))) {
    if (!l.priceValue) return false;
    if (num(p.min) && l.priceValue < num(p.min)) return false;
    if (num(p.max) && l.priceValue > num(p.max)) return false;
  }
  if (f.kinds.length && !f.kinds.includes(sp.kind)) return false;
  if (f.facing.length && !f.facing.includes(sp.facing)) return false;
  if (l.category === "house") {
    if (f.bhk.length && !f.bhk.some(b => b === 5 ? sp.bhk >= 5 : sp.bhk === b)) return false;
    if (f.furnishing.length && l.deal !== "sale" && !f.furnishing.includes(sp.furnishing)) return false;
    if (f.tenants.length && l.deal === "rent" && !(f.tenants.includes(sp.tenants) || sp.tenants === "any")) return false;
    if (num(f.sqftMin) && !(sp.sqft >= num(f.sqftMin))) return false;
    if (num(f.sqftMax) && !(sp.sqft <= num(f.sqftMax))) return false;
    if (num(f.guests) && l.deal === "bnb" && !(sp.guests >= num(f.guests))) return false;
    if (l.deal === "pg") {
      if (f.pgFor && f.pgFor.length && !(f.pgFor.includes(sp.pg_for) || sp.pg_for === "coliving")) return false;
      if (f.sharing && f.sharing.length && !f.sharing.some(k => pgRooms(sp).includes(k))) return false;
      if (f.pgFood && !(sp.food && sp.food !== "none")) return false;
      if (f.pgAc && !(sp.ac === "yes" || sp.ac === "both")) return false;
      if (f.bedsNow && !(bedsFree(l) > 0)) return false;
    }
    if (l.deal === "bnb" && f.availNow && occupiedUntil(l)) return false;
    if (l.deal === "bnb" && f.stayFrom && f.stayTo && f.stayTo > f.stayFrom && !rangeFree(l, f.stayFrom, f.stayTo)) return false;
  } else {
    if (f.approval.length && !f.approval.includes(sp.approval)) return false;
    const yd = landSqyd(sp);
    if (num(f.sizeMin) && !(yd >= num(f.sizeMin))) return false;
    if (num(f.sizeMax) && !(yd <= num(f.sizeMax))) return false;
  }
  return true;
}
function activeFilterCount(cat) {
  const f = filters[cat || category];
  let n = 0;
  Object.values(f.price).forEach(p => { if (num(p.min) || num(p.max)) n++; });
  ["kinds", "bhk", "furnishing", "tenants", "facing", "approval", "pgFor", "sharing"].forEach(k => { if (f[k] && f[k].length) n++; });
  ["pgFood", "pgAc", "bedsNow"].forEach(k => { if (f[k]) n++; });
  ["sqftMin", "sqftMax", "sizeMin", "sizeMax", "guests"].forEach(k => { if (num(f[k])) n++; });
  if (f.verified) n++; if (f.video) n++; if (f.recent) n++; if (f.rated4) n++; if (f.project) n++;
  if (f.availNow) n++; if (f.stayFrom && f.stayTo) n++;
  return n;
}
const isExpired = l => l.expiresAt && new Date(l.expiresAt) <= Date.now();
const inCat = () => listings.filter(l => l.category === category && !isExpired(l));
const visible = () => inCat().filter(l => (dealFilter === "all" || l.deal === dealFilter) && matchesFilters(l));

/* ---- Brand and static text ---- */
function applyStaticText() {
  $("brandName").textContent = CONFIG.appName;
  $("brandTag").textContent = t(CONFIG.tagline);
  document.title = CONFIG.appName;
  document.documentElement.lang = LANG;
  $("q").placeholder = t("Search an area or city");
  $("q").setAttribute("aria-label", t("Search an area or city"));
  $("searchBtn").textContent = t("Search");
  $("loadingText").textContent = t("Loading listings");
  $("brandBtn").title = t("About");
  $("seg").setAttribute("aria-label", t("Houses or lands"));
  $("chips").setAttribute("aria-label", t("Filter listings"));
  $("listBtn").setAttribute("aria-label", t("Show listings as a list")); $("listBtn").title = t("List");
  $("compareBtn").setAttribute("aria-label", t("Compare listings")); $("compareBtn").title = t("Compare");
  $("layerBtn").setAttribute("aria-label", t("Switch between satellite and street map")); $("layerBtn").textContent = t("Map");
  $("zoomIn").setAttribute("aria-label", t("Zoom in")); $("zoomOut").setAttribute("aria-label", t("Zoom out"));
  $("locate").setAttribute("aria-label", t("Show my location"));
  $("drawUndo").textContent = t("Undo"); $("drawDone").textContent = t("Done");
  $("settingsBtn").setAttribute("aria-label", t("Settings")); $("settingsBtn").title = t("Settings");
  $("postBtn").textContent = t("+ Post property");
  $("chatBtnText").textContent = t("Ask us");
  $("chatBtn").setAttribute("aria-label", t("Chat with us, replies instantly"));
  $("chatLive").textContent = t("Replies instantly");
  $("chatInput").placeholder = t("Type your question"); $("chatInput").setAttribute("aria-label", t("Your message"));
  $("chatSend").setAttribute("aria-label", t("Send")); $("chatClose").setAttribute("aria-label", t("Close chat"));
  $("panelClose").setAttribute("aria-label", t("Close"));
  $("viewerClose").setAttribute("aria-label", t("Close photos"));
  $("viewerPrev").setAttribute("aria-label", t("Previous photo")); $("viewerNext").setAttribute("aria-label", t("Next photo"));
}

/* ---- Chips ---- */
function renderChips() {
  const seg = $("seg");
  seg.textContent = "";
  Object.keys(CATS).forEach(key => {
    const b = el("button", "", t(CATS[key].label));
    b.type = "button";
    b.setAttribute("aria-pressed", String(category === key));
    b.addEventListener("click", () => {
      if (category === key) return;
      category = key; dealFilter = "all";
      closeSheet(); renderChips(); renderPins(); afterFilter();
    });
    seg.append(b);
  });
  const box = $("chips");
  box.textContent = "";
  const pool = inCat().filter(l => matchesFilters(l));
  [["all", "All"]].concat(CATS[category].deals.map(d => [d, DEALS[d].chip])).forEach(([key, label]) => {
    const n = key === "all" ? pool.length : pool.filter(l => l.deal === key).length;
    const b = el("button", "chip");
    b.type = "button";
    b.setAttribute("aria-pressed", String(dealFilter === key));
    if (key !== "all") b.append(el("span", "dot " + key));
    b.append(el("span", "", t(label)), el("span", "n", String(n)));
    b.addEventListener("click", () => { dealFilter = key; closeSheet(); renderChips(); renderPins(); afterFilter(); });
    box.append(b);
  });
  const fc = activeFilterCount();
  const fb = el("button", "chip filt");
  fb.type = "button"; fb.id = "filterBtn";
  fb.setAttribute("aria-pressed", String(fc > 0));
  fb.append(icon("filter"), el("span", "", t("Filters")));
  if (fc) fb.append(el("span", "n", String(fc)));
  fb.addEventListener("click", viewFilters);
  box.append(fb);
}
function refreshAll() { closeSheet(); renderChips(); renderPins(); }

/* ---- Filters panel ---- */
function pillGroup(title, options, selected, onChange) {
  const wrap = el("div", "fgroup");
  wrap.append(el("span", "field-label", title));
  const row = el("div", "pills");
  Object.entries(options).forEach(([value, label]) => {
    const v = isNaN(Number(value)) ? value : Number(value);
    const b = btnEl(label, "pill-opt", () => {
      const i = selected.indexOf(v);
      if (i >= 0) selected.splice(i, 1); else selected.push(v);
      b.setAttribute("aria-pressed", String(selected.includes(v)));
      onChange();
    });
    b.setAttribute("aria-pressed", String(selected.includes(v)));
    row.append(b);
  });
  wrap.append(row);
  return wrap;
}
function rangeRow(title, f, minKey, maxKey, unit, onChange) {
  const wrap = el("div", "fgroup");
  wrap.append(el("span", "field-label", title + (unit ? " (" + unit + ")" : "")));
  const r = el("div", "two");
  const mk = (key, ph) => {
    const n = inp("input", { type: "text", inputMode: "numeric", value: f[key] || "", placeholder: ph });
    n.addEventListener("input", () => { f[key] = n.value.replace(/[^\d.]/g, ""); onChange(); });
    return n;
  };
  r.append(mk(minKey, t("Min")), mk(maxKey, t("Max")));
  wrap.append(r);
  return wrap;
}
function viewFilters() {
  const f = filters[category];
  const body = openPanel(t("Filters") + " · " + t(CATS[category].label));
  const count = el("p", "msg soft");
  const apply = btnEl("", "btn wa", () => { store.set("filters", filters); closePanel(); refreshAll(); afterFilter(); });
  const update = () => {
    const n = inCat().filter(l => (dealFilter === "all" || l.deal === dealFilter) && matchesFilters(l, f)).length;
    apply.textContent = t("Show {n} listings", { n });
    store.set("filters", filters);
  };
  // Price: by deal, because rent and sale prices are very different.
  const deals = dealFilter === "all" ? CATS[category].deals : [dealFilter];
  deals.forEach(d => {
    f.price[d] = f.price[d] || {};
    const unit = d === "rent" ? t("₹ per month") : d === "bnb" ? t("₹ per night") : d === "pg" ? t("₹ per bed / month") : "₹";
    body.append(rangeRow(t("Price") + " · " + t(DEALS[d].chip), f.price[d], "min", "max", unit, update));
  });
  if (category === "house" && deals.includes("pg")) {
    ["pgFor", "sharing"].forEach(k => { f[k] = f[k] || []; });
    body.append(pillGroup(t("PG for"), mapLabels({ boys: PG_FOR.boys, girls: PG_FOR.girls }), f.pgFor, update));
    body.append(pillGroup(t("Room sharing"), mapLabels(SHARING), f.sharing, update));
    const pr = el("div", "pills");
    [["pgFood", t("Food included")], ["pgAc", t("AC rooms")], ["bedsNow", t("Beds free now")]].forEach(([key, label]) => {
      const b = btnEl(label, "pill-opt", () => { f[key] = !f[key]; b.setAttribute("aria-pressed", String(f[key])); update(); });
      b.setAttribute("aria-pressed", String(!!f[key])); pr.append(b);
    });
    const pg1 = el("div", "fgroup"); pg1.append(el("span", "field-label", t("PG / Hostel")), pr); body.append(pg1);
  }
  if (category === "house" && deals.some(d => d !== "pg")) {
    body.append(pillGroup(t("BHK"), Object.fromEntries(BHKS.map(b => [b, b >= 5 ? "5+" : String(b)])), f.bhk, update));
    body.append(pillGroup(t("Type"), mapLabels(HOUSE_KINDS), f.kinds, update));
    body.append(rangeRow(t("Size"), f, "sqftMin", "sqftMax", t("sq ft"), update));
    if (deals.some(d => d !== "sale")) body.append(pillGroup(t("Furnishing"), mapLabels(FURNISHING), f.furnishing, update));
    if (deals.includes("rent")) body.append(pillGroup(t("Tenants (rent)"), mapLabels({ family: TENANTS.family, bachelors: TENANTS.bachelors }), f.tenants, update));
    if (deals.includes("bnb")) {
      const g = inp("input", { type: "number", min: 1, max: 30, value: f.guests || "", placeholder: t("Any") });
      g.addEventListener("input", () => { f.guests = g.value; update(); });
      body.append(fieldOf(t("Guests (BnB), at least"), g));
      // BnB: only stays free on my dates, or free right now.
      const dr = el("div", "two");
      const mk = key => { const n = inp("input", { type: "date", min: todayStr(), value: f[key] || "" }); n.addEventListener("change", () => { f[key] = n.value; update(); }); return n; };
      dr.append(fieldOf(t("BnB check-in"), mk("stayFrom")), fieldOf(t("BnB check-out"), mk("stayTo")));
      body.append(dr);
      const an = btnEl(t("Available now only"), "pill-opt", () => { f.availNow = !f.availNow; an.setAttribute("aria-pressed", String(f.availNow)); update(); });
      an.setAttribute("aria-pressed", String(!!f.availNow));
      const anr = el("div", "pills"); anr.append(an); body.append(anr);
    }
  } else if (category === "land") {
    body.append(pillGroup(t("Type"), mapLabels(LAND_KINDS), f.kinds, update));
    body.append(rangeRow(t("Size"), f, "sizeMin", "sizeMax", t("sq yd"), update));
    body.append(pillGroup(t("Approval"), mapLabels({ vmrda: APPROVAL.vmrda, dtcp: APPROVAL.dtcp, rera: APPROVAL.rera, panchayat: APPROVAL.panchayat }), f.approval, update));
  }
  body.append(pillGroup(t("Facing"), mapLabels(FACING), f.facing, update));
  const extras = el("div", "fgroup");
  extras.append(el("span", "field-label", t("More")));
  const xr = el("div", "pills");
  const toggle = (label, key) => {
    const b = btnEl(label, "pill-opt", () => { f[key] = !f[key]; b.setAttribute("aria-pressed", String(f[key])); update(); });
    b.setAttribute("aria-pressed", String(!!f[key])); return b;
  };
  xr.append(toggle(t("Verified only"), "verified"), toggle(t("With video tour"), "video"), toggle(t("Rated 4★ and above"), "rated4"));
  if (category === "house") xr.append(toggle("🏗 " + t("New projects only"), "project"));
  [[7, t("Listed in last 7 days")], [30, t("Last 30 days")]].forEach(([d, label]) => {
    const b = btnEl(label, "pill-opt", () => { f.recent = f.recent === d ? 0 : d; viewFilters(); });
    b.setAttribute("aria-pressed", String(f.recent === d)); xr.append(b);
  });
  extras.append(xr);
  body.append(extras, el("p", "msg soft", t("Listings without this detail are hidden while a filter is on.")));
  const r = el("div", "row sticky-actions");
  r.append(apply, btnEl(t("Reset"), "btn quiet", () => { filters[category] = emptyFilters()[category]; store.set("filters", filters); viewFilters(); }));
  body.append(r, btnEl(t("Alert me when something matches"), "btn", () => viewAlert()));
  update();
}
const mapLabels = obj => Object.fromEntries(Object.entries(obj).map(([k, v]) => [k, t(v)]));

/* ---- Map ---- */
function initMap() {
  if (typeof L === "undefined") {
    $("notice").textContent = t("The map could not load. Check your internet connection and reload.");
    $("notice").hidden = false;
    return;
  }
  map = L.map("map", { zoomControl: false, attributionControl: true }).setView([21.5, 80], 5); // opens on India, then flies in
  map.attributionControl.setPrefix(false);
  let tilesLoaded = 0;
  const sat = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 20, maxNativeZoom: 18,
    attribution: "Imagery &copy; Esri, Maxar, Earthstar Geographics | Search &copy; OpenStreetMap"
  });
  sat.on("tileload", () => { tilesLoaded++; $("notice").hidden = true; });
  sat.on("tileerror", () => {
    if (!tilesLoaded) {
      $("notice").textContent = t("Satellite imagery could not load here. Pins still work; the imagery appears once the app is hosted on its own link.");
      $("notice").hidden = false;
    }
  });
  // Place names and roads drawn over the imagery
  const labels = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 20, maxNativeZoom: 18
  });
  // Street map, for people who prefer roads and names over imagery
  const street = L.tileLayer("https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}", {
    maxZoom: 20, maxNativeZoom: 18, attribution: "Map &copy; Esri | Search &copy; OpenStreetMap"
  });
  let satOn = store.get("mapStyle", "satellite") !== "street";
  const applyLayer = () => {
    if (satOn) { map.removeLayer(street); sat.addTo(map); labels.addTo(map); }
    else { map.removeLayer(sat); map.removeLayer(labels); street.addTo(map); }
    $("layerBtn").textContent = satOn ? t("Map") : t("Sat");
  };
  applyLayer();
  $("layerBtn").addEventListener("click", () => { satOn = !satOn; applyLayer(); });
  // Nearby pins merge into a numbered bubble when zoomed out; tap it to zoom in.
  layer = (typeof L.markerClusterGroup === "function"
    ? L.markerClusterGroup({
        maxClusterRadius: 46, showCoverageOnHover: false, spiderfyOnMaxZoom: true,
        iconCreateFunction: c => L.divIcon({ className: "pin-wrap", html: '<div class="cluster"><b>' + c.getChildCount() + "</b></div>", iconSize: [42, 42] })
      })
    : L.layerGroup()).addTo(map);
  map.on("click", e => { hideSuggest(); if (pickMode) { pickMode(e.latlng); return; } closeSheet(); });

  $("zoomIn").addEventListener("click", () => map.zoomIn());
  $("zoomOut").addEventListener("click", () => map.zoomOut());
  $("locate").addEventListener("click", () => {
    if (!navigator.geolocation) { toast(t("Location is not available on this device.")); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      const p = [pos.coords.latitude, pos.coords.longitude];
      showMe(p); watchMe(); map.setView(p, 15);
    }, () => toast(t("Could not get your location. Allow location access and try again.")), { enableHighAccuracy: true, timeout: 10000 });
  });
}
let meDot = null;
function showMe(p) {
  if (meDot) meDot.setLatLng(p);
  else meDot = L.circleMarker(p, { radius: 8, color: "#fff", weight: 3, fillColor: "#00b7f0", fillOpacity: 1, interactive: false }).addTo(map);
}
/* Keeps the visitor's dot moving as they move, like a navigation app. */
let watching = false;
function watchMe() {
  if (watching || !navigator.geolocation) return;
  watching = true;
  navigator.geolocation.watchPosition(pos => showMe([pos.coords.latitude, pos.coords.longitude]), () => {}, { enableHighAccuracy: true, maximumAge: 10000 });
}
function km(a, b) {
  const r = Math.PI / 180, dLat = (b[0] - a[0]) * r, dLng = (b[1] - a[1]) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * r) * Math.cos(b[0] * r) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function flyTo(center, zoom) {
  const calm = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calm) map.setView(center, zoom);
  else map.flyTo(center, zoom, { duration: CONFIG.introSeconds });
}
/* Opening: detect where the visitor is standing and fly there. */
function intro() {
  if (!map) return;
  const toListings = () => {
    const shown = visible();
    if (!shown.length) { flyTo(CONFIG.startCenter, CONFIG.startZoom); return; }
    const b = L.latLngBounds(shown.map(l => [l.lat, l.lng])).pad(0.25);
    flyTo(b.getCenter(), Math.min(map.getBoundsZoom(b), 14));
  };
  if (!navigator.geolocation) { toListings(); return; }
  let settled = false;
  const timer = setTimeout(() => { if (!settled) { settled = true; toListings(); } }, 5000);
  navigator.geolocation.getCurrentPosition(pos => {
    settled = true; clearTimeout(timer);
    const p = [pos.coords.latitude, pos.coords.longitude];
    showMe(p); watchMe();
    flyTo(p, 14);
    if (!listings.some(l => km(p, [l.lat, l.lng]) <= CONFIG.serviceRadiusKm)) toast(t("No listings near you yet. Search another area, or post the first one here."));
  }, () => { if (!settled) { settled = true; clearTimeout(timer); toListings(); } },
  { enableHighAccuracy: false, timeout: 20000, maximumAge: 300000 });
}
/* Search: first our own listing areas, then any place in India. */
async function runSearch(q) {
  if (!q || !map) return;
  track("search", q);
  const ql = q.toLowerCase();
  const local = visible().filter(l => l.area.toLowerCase().includes(ql));
  if (local.length) {
    map.flyToBounds(L.latLngBounds(local.map(l => [l.lat, l.lng])), { padding: [60, 60], maxZoom: 15, duration: 1.2 });
    return;
  }
  try {
    const res = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=" + encodeURIComponent(q));
    const hits = await res.json();
    if (!hits.length) { toast(t("No place found for \"{q}\".", { q })); return; }
    map.flyTo([parseFloat(hits[0].lat), parseFloat(hits[0].lon)], 14, { duration: 1.5 });
  } catch (e) {
    toast(t("Search is not available right now. Move the map by hand instead."));
  }
}
/* Suggestions while typing: our own listing areas first, then places in India. */
let suggestTimer = null, suggestSeq = 0;
function hideSuggest() { $("suggest").hidden = true; $("suggest").textContent = ""; }
function placeLabel(pr) {
  const parts = [];
  [pr.city, pr.county, pr.state].forEach(x => { if (x && x !== pr.name && !parts.includes(x)) parts.push(x); });
  return parts.join(", ");
}
function showSuggest(items) {
  const box = $("suggest");
  box.textContent = "";
  items.slice(0, 6).forEach(it => {
    const b = el("button", "", it.title);
    b.type = "button";
    if (it.sub) b.append(el("small", "", it.sub));
    b.addEventListener("click", () => { $("q").value = it.title; hideSuggest(); $("q").blur(); track("search", it.title); it.go(); });
    box.append(b);
  });
  box.hidden = !items.length;
}
function localMatches(ql) {
  const seen = new Map();
  visible().forEach(l => { if (l.area.toLowerCase().includes(ql)) { if (!seen.has(l.area)) seen.set(l.area, []); seen.get(l.area).push(l); } });
  return Array.from(seen, ([area, ls]) => ({
    title: area, sub: ls.length === 1 ? t("1 listing") : t("{n} listings", { n: ls.length }),
    go: () => map.flyToBounds(L.latLngBounds(ls.map(l => [l.lat, l.lng])), { padding: [60, 60], maxZoom: 15, duration: 1.2 })
  }));
}
function onType() {
  clearTimeout(suggestTimer);
  const q = $("q").value.trim();
  if (q.length < 3 || !map) { hideSuggest(); return; }
  const mine = localMatches(q.toLowerCase());
  showSuggest(mine);
  suggestTimer = setTimeout(async () => {
    const seq = ++suggestSeq;
    try {
      const res = await fetch("https://photon.komoot.io/api/?limit=6&lang=en&bbox=68,6,97.5,37.5&q=" + encodeURIComponent(q));
      const data = await res.json();
      if (seq !== suggestSeq || $("q").value.trim() !== q) return;
      const places = (data.features || []).filter(f => f.properties && f.properties.name && (f.properties.countrycode || "IN") === "IN").map(f => ({
        title: f.properties.name, sub: placeLabel(f.properties),
        go: () => map.flyTo([f.geometry.coordinates[1], f.geometry.coordinates[0]], 14, { duration: 1.5 })
      }));
      showSuggest(mine.concat(places));
    } catch (e) { /* suggestions are optional; the Search button still works */ }
  }, 350);
}
/* After a filter change: if nothing of that kind is on screen, move to the nearest ones. */
function afterFilter() {
  const shown = visible();
  if (!shown.length) { toast(activeFilterCount() ? t("Nothing matches your filters. Change them, or tap Filters > Alert me.") : t("No listings in this category yet.")); return; }
  if (!map) return;
  const view = map.getBounds();
  if (!shown.some(l => view.contains([l.lat, l.lng]))) {
    map.flyToBounds(L.latLngBounds(shown.map(l => [l.lat, l.lng])), { padding: [50, 50], maxZoom: 14, duration: 1 });
    toast(t("None in this area. Showing the nearest ones."));
  }
}
function pinIcon(l, on) {
  return L.divIcon({
    className: "pin-wrap",
    html: '<div class="pin ' + l.deal + (on ? " on" : "") + (isFull(l) ? " busy" : "") + (isFeatured(l) ? " feat" : "") + '"><b>' + DEALS[l.deal].letter + "</b></div>",
    iconSize: [30, 30], iconAnchor: [15, 36]
  });
}
function renderPins() {
  if (!map) return;
  layer.clearLayers(); markers.clear();
  visible().forEach(l => {
    const m = L.marker([l.lat, l.lng], { icon: pinIcon(l, l.id === selectedId), title: shownText(l, l.title) + ", " + shownText(l, l.area), keyboard: true });
    m.on("click", ev => { L.DomEvent.stopPropagation(ev); openListing(l.id); });
    if (l.id === selectedId) m.setZIndexOffset(1000);
    m.addTo(layer); markers.set(l.id, m);
  });
}
/* Highlight one pin without rebuilding the others. */
let areaCircle = null;
function setSelected(id) {
  const prev = selectedId;
  selectedId = id;
  if (areaCircle) { areaCircle.remove(); areaCircle = null; }
  const sel = id != null && listings.find(x => x.id === id);
  // Sale and BnB pins are shown about 300 m from the real spot, so mark the general area.
  if (map && sel && !isDirect(sel) && !sel.sample)
    areaCircle = L.circle([sel.lat, sel.lng], { radius: 400, color: "#f4b740", weight: 2, dashArray: "6 6", fillColor: "#f4b740", fillOpacity: .12, interactive: false }).addTo(map);
  // Rent and lease land: the plot outline the owner drew, on the satellite map.
  else if (map && sel && sel.boundaryMap)
    areaCircle = L.polygon(sel.boundaryMap, { color: "#f4b740", weight: 3, fillColor: "#f4b740", fillOpacity: .18, interactive: false }).addTo(map);
  [prev, id].forEach(k => {
    if (k == null) return;
    const m = markers.get(k), l = listings.find(x => x.id === k);
    if (m && l) { m.setIcon(pinIcon(l, k === selectedId)); m.setZIndexOffset(k === selectedId ? 1000 : 0); }
  });
}
/* Open a listing and zoom in far enough that its pin is out of any cluster. */
function focusListing(id) {
  const l = listings.find(x => x.id === id);
  if (!l) { toast(t("This listing is not on the map yet.")); return; }
  openListing(id);
  if (map) map.setView([l.lat, l.lng], Math.max(map.getZoom(), 16));
}

/* ---- Buttons used on listings ---- */
function waButton(label, number, message, onTap) {
  const a = el("a", "btn wa");
  a.append(icon("chat"), document.createTextNode(label));
  if (!digits(number)) {
    a.href = "#";
    a.addEventListener("click", ev => { ev.preventDefault(); if (message()) toast(t("Add your WhatsApp number in the settings to switch this on.")); });
    return a;
  }
  a.href = waLink(number, ""); a.target = "_blank"; a.rel = "noopener";
  a.addEventListener("click", ev => { const m = message(); if (!m) { ev.preventDefault(); return; } a.href = waLink(number, m); if (onTap) onTap(); });
  return a;
}
function callButton(label, number, onTap) {
  const a = el("a", "btn");
  a.append(icon("phone"), document.createTextNode(label));
  if (digits(number)) { a.href = "tel:" + (/^\s*\+/.test(number) ? "+" : "") + digits(number); if (onTap) a.addEventListener("click", onTap); }
  else { a.href = "#"; a.addEventListener("click", ev => { ev.preventDefault(); toast(t("Add your phone number in the settings to switch this on.")); }); }
  return a;
}
function verifiedBadge() {
  const b = el("span", "badge verified");
  b.append(icon("check"), document.createTextNode(t("Verified")));
  b.title = t("Documents checked by {app}", { app: CONFIG.appName });
  return b;
}

/* Saved listings, kept on this device only. */
let saved = new Set(store.get("saved", []));
function toggleSaved(id) {
  if (saved.has(id)) saved.delete(id); else saved.add(id);
  store.set("saved", Array.from(saved));
  return saved.has(id);
}
function saveButton(l) {
  const b = el("button", "save"); b.type = "button";
  const sync = () => { const on = saved.has(l.id); b.setAttribute("aria-pressed", String(on)); b.setAttribute("aria-label", on ? t("Remove from saved") : t("Save this listing")); b.title = on ? t("Saved") : t("Save"); };
  b.append(icon("heart")); sync();
  b.addEventListener("click", ev => { ev.stopPropagation(); toast(toggleSaved(l.id) ? t("Saved. Find it under List > Saved.") : t("Removed from saved.")); sync(); });
  return b;
}
const isNew = l => l.listed && Date.now() - new Date(l.listed) < 7 * DAY;
const dateFmt = (d, opts) => new Date(d).toLocaleDateString(LOCALE, opts || { day: "numeric", month: "short", year: "numeric" });
function ageText(iso) {
  if (!iso) return "";
  const d = Math.floor((Date.now() - new Date(iso)) / DAY);
  if (!(d >= 0)) return "";
  if (d === 0) return t("Listed today");
  if (d === 1) return t("Listed yesterday");
  if (d < 30) return t("Listed {n} days ago", { n: d });
  return t("Listed {date}", { date: dateFmt(iso, { month: "short", year: "numeric" }) });
}

/* Commission guard: a phone number, email or WhatsApp link typed into the text of a
   sale or BnB listing would let people skip us. It is refused when posting and hidden
   on screen in case one slips through. */
const CONTACT_RE = /(?:\+?\d[\d\s().-]{8,}\d)|(?:[\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(?:wa\.me\/\S*)/gi;
const isContact = m => /@|wa\.me/i.test(m) || digits(m).length >= 10;
const findContacts = text => (String(text || "").match(CONTACT_RE) || []).filter(isContact);
const hideContacts = text => String(text || "").replace(CONTACT_RE, m => isContact(m) ? "•••" : m);
const shownText = (l, s) => isDirect(l) ? (s || "") : hideContacts(s);

/* ---- Video players ---- */
function reelPlayer(url, title) {
  const box = el("div", "insta");
  const f = el("iframe");
  f.src = instaEmbed(url); f.title = t("Video tour of {title}", { title }); f.loading = "lazy";
  f.allow = "autoplay; encrypted-media; picture-in-picture; fullscreen"; f.allowFullscreen = true;
  f.setAttribute("scrolling", "no");
  box.append(f);
  return box;
}
function videoPlayer(src, title) {
  const box = el("div", "video");
  const v = el("video");
  v.src = src; v.controls = true; v.preload = "metadata"; v.playsInline = true;
  v.setAttribute("playsinline", ""); v.setAttribute("aria-label", t("Video tour of {title}", { title }));
  box.append(v);
  return box;
}

/* ---- Listing card ---- */
const stayState = { id: null, from: null, to: null, guests: 2, month: null };
function openListing(id) {
  const l = listings.find(x => x.id === id);
  if (!l) return;
  if (category !== l.category || (dealFilter !== "all" && dealFilter !== l.deal) || !matchesFilters(l)) {
    category = l.category; dealFilter = "all";
    if (!matchesFilters(l)) { filters[l.category] = emptyFilters()[l.category]; store.set("filters", filters); }
    renderChips(); selectedId = null; renderPins(); setSelected(id);
  } else setSelected(id);
  if (map) map.panTo([l.lat, l.lng]);
  try { history.replaceState(null, "", "#" + encodeURIComponent(id)); } catch (e) {}
  track("view", l.id);
  if (!l.sample) { const rec = [l.id].concat(store.get("recent", []).filter(x => x !== l.id)).slice(0, 12); store.set("recent", rec); }

  const s = $("sheet");
  s.textContent = "";
  s.scrollTop = 0;

  const head = el("div", "sheet-head");
  const hl = el("div");
  const badges = el("div", "badges");
  if (isFeatured(l)) badges.append(featuredBadge());
  badges.append(el("span", "badge " + l.deal, dealLabel(l)), el("span", "badge", l.id));
  if (l.verified) badges.append(verifiedBadge());
  if (l.ownerVerified) badges.append(el("span", "badge phonev", "📱 " + t("Phone verified")));
  if (l.specs && l.specs.project) badges.append(el("span", "badge proj", "🏗 " + t("New project")));
  if (hasVideo(l)) badges.append(el("span", "badge vid", "▶ " + t("Video tour")));
  if (isNew(l)) badges.append(el("span", "badge new", t("New")));
  const av = availabilityBadge(l); if (av) badges.prepend(av);
  if (l.sample) badges.append(el("span", "badge sample", t("Sample listing")));
  const age = ageText(l.listed);
  hl.append(badges, el("h2", "", shownText(l, l.title)), el("p", "where", shownText(l, l.area)));
  const rc = ratingChip(l, true);
  if (rc) { const rb = el("button", "rating-link"); rb.type = "button"; rb.append(rc); rb.addEventListener("click", () => { const sec = $("reviewsSec"); if (sec) sec.scrollIntoView({ behavior: "smooth" }); }); hl.append(rb); }
  const approx = !isDirect(l) && !l.sample;
  if (age || approx) hl.append(el("p", "age", [age, approx ? t("Approximate location") : ""].filter(Boolean).join(" · ")));
  const x = el("button", "close", "×");
  x.type = "button"; x.setAttribute("aria-label", t("Close"));
  x.addEventListener("click", closeSheet);
  const acts = el("div", "head-acts");
  acts.append(saveButton(l), x);
  head.append(hl, acts);
  s.append(head);

  // Video tour first: it answers most questions before anyone travels for a visit.
  const vid = youtubeId(l.video);
  if (instaEmbed(l.reel)) {
    s.append(reelPlayer(l.reel, l.title));
    const a = el("a", "video-link", t("Watch on Instagram")); a.href = l.reel; a.target = "_blank"; a.rel = "noopener";
    s.append(a);
  } else if (isUploadedVideo(l.video)) s.append(videoPlayer(l.video, l.title));
  else if (vid) {
    const box = el("div", "video");
    const f = el("iframe");
    f.src = "https://www.youtube-nocookie.com/embed/" + vid;
    f.title = t("Video tour of {title}", { title: l.title });
    f.loading = "lazy";
    f.allow = "accelerometer; encrypted-media; picture-in-picture; fullscreen";
    f.allowFullscreen = true;
    box.append(f);
    s.append(box);
  }

  if (l.photos && l.photos.length) {
    const ph = el("div", "photos");
    l.photos.forEach((u, i) => {
      const b = el("button", "photo"); b.type = "button"; b.setAttribute("aria-label", t("Open photo {i} of {n}", { i: i + 1, n: l.photos.length }));
      const im = el("img"); im.src = u; im.alt = l.title + " " + (i + 1); im.loading = "lazy";
      b.append(im); b.addEventListener("click", () => openViewer(l.photos, i));
      ph.append(b);
    });
    s.append(ph);
  }

  const money = el("div");
  money.append(el("div", "price", priceOf(l)));
  const det = detailsOf(l);
  if (det) money.append(el("p", "facts", shownText(l, det)));
  if (l.category === "land" && l.specs && l.specs.size) { const also = landSizeAlso(l.specs); if (also) money.append(el("p", "msg soft", also)); }
  s.append(money);
  const guide = priceGuide(l);
  if (guide) s.append(guide);
  if (l.description) s.append(el("p", "desc", shownText(l, l.description)));
  if (l.deal === "pg") s.append(pgSection(l));
  if (l.specs && l.specs.project) s.append(projectSection(l));
  if (l.boundaryShape) s.append(plotSection(l));
  const docs = docsSection(l);
  if (docs) s.append(docs);
  if (l.deal === "sale" && l.priceValue > 0) s.append(emiBox(l));
  if (!l.sample && typeof sb !== "undefined" && sb) {
    const help = el("div", "help-links");
    if (l.deal === "rent" && l.category === "house") help.append(serviceLink(t("Need a rent agreement? We prepare it for you."), "agreement", l),
      serviceLink(t("Moving in? Packers and movers"), "movers", l), serviceLink(t("Tenant police verification help"), "tenant_verification", l));
    if (l.deal === "sale") help.append(serviceLink(t("Living abroad? NRI help and video-call site visits"), "nri", l));
    if (help.childNodes.length) s.append(help);
  }
  s.append(nearbySection(l), exploreSection(l));
  if (!l.sample && typeof sb !== "undefined" && sb) s.append(reviewsSection(l));

  const c = el("div", "contact");
  const btns = el("div", "btns");
  const showOwner = isDirect(l) && digits(l.ownerPhone);
  const tapped = () => track("contact", l.id);
  if (showOwner) {
    // Rent and lease: the owner's own number.
    const who = el("div", "owner");
    const av = el("span", "avatar", (l.ownerName || "O").trim().charAt(0).toUpperCase());
    const tx = el("div");
    tx.append(el("span", "owner-label", t("Owner")), el("strong", "", l.ownerName || t("Owner")), el("span", "num", l.ownerPhone));
    who.append(av, tx);
    c.append(who);
    if (l.ownerRating && l.ownerRating.n) {
      const orw = el("div", "owner-rating");
      orw.append(el("span", "owner-label", t("Rated by tenants who rented through {app}", { app: CONFIG.appName })), personSummary(l.ownerRating));
      c.append(orw);
    }
    btns.append(
      waButton(t("WhatsApp"), l.ownerPhone, () => "Hi, I saw your " + l.title + " in " + l.area + " (" + l.id + ") on " + CONFIG.appName + ". Is it still available?"
        + (typeof myProfile !== "undefined" && myProfile && myProfile.tenant && myProfile.tenant.n ? "\nMy tenant ratings on " + CONFIG.appName + ": " + appLink("tenant-" + myProfile.share_code) : ""), tapped),
      callButton(t("Call"), l.ownerPhone, tapped));
  } else {
    // Sale and BnB (and any listing without an owner number): enquiries come to us.
    // The owner's name and number are never sent to the visitor's browser.
    const stay = l.deal === "bnb";
    const base = "Hi, I'm interested in " + l.id + ": " + l.title + ", " + l.area + (l.price ? " (" + l.price + ")" : "") + ".";
    const st = stayState;
    if (stay) {
      // Airbnb-style: status, calendar with booked nights crossed out, guests, total.
      if (st.id !== l.id) Object.assign(st, { id: l.id, from: null, to: null, guests: 2, month: monthStart(todayStr()) });
      const box = el("div", "stay-box");
      const until = occupiedUntil(l);
      box.append(el("p", "stay-status " + (until ? "busy" : "free"), until ? t("Occupied until {when}", { when: fmtDateTime(until) }) : t("Available now")));
      box.append(el("p", "msg soft", t("Check-in from 2 PM · Check-out by 11 AM")));
      const sum = el("div", "stay-sum");
      const showSum = () => {
        sum.textContent = "";
        if (!st.from) { sum.append(el("span", "", t("Choose your check-in date."))); return; }
        if (!st.to) { sum.append(el("span", "", t("Now choose your check-out date."))); return; }
        const nights = Math.round((atHour(st.to, 12) - atHour(st.from, 12)) / DAY);
        const dates = atHour(st.from, 12).toLocaleDateString(LOCALE, { day: "numeric", month: "short" }) + " → " + atHour(st.to, 12).toLocaleDateString(LOCALE, { day: "numeric", month: "short" });
        sum.append(el("strong", "", dates + " · " + (nights === 1 ? t("1 night") : t("{n} nights", { n: nights }))));
        if (l.priceValue) sum.append(el("span", "", inr(l.priceValue) + " × " + nights + " = " + inr(l.priceValue * nights)));
      };
      box.append(stayCalendar(l, st, showSum));
      const g = inp("input", { type: "number", min: 1, max: 30, value: st.guests, id: "stayGuests" });
      g.addEventListener("input", () => { st.guests = Math.max(1, Math.min(30, parseInt(g.value, 10) || 1)); });
      const gr = el("div", "stay-guests"); gr.append(el("span", "", t("Guests")), g);
      box.append(gr, sum);
      showSum();
      c.append(box);
    }
    const message = () => {
      if (!stay) return base + " Please share more details.";
      if (!st.from || !st.to) { toast(t("Choose your check-in and check-out dates.")); return null; }
      const nights = Math.round((atHour(st.to, 12) - atHour(st.from, 12)) / DAY);
      return base + " Booking request: " + st.from + " to " + st.to + " (" + nights + (nights === 1 ? " night" : " nights") + "), " + st.guests + " guests.";
    };
    if (stay && !l.sample && typeof sb !== "undefined" && sb) {
      const rb = el("button", "btn wa"); rb.type = "button";
      rb.append(icon("calendar"), document.createTextNode(t("Request to book")));
      rb.addEventListener("click", () => { if (!st.from || !st.to) { toast(t("Choose your check-in and check-out dates.")); return; } tapped(); viewBookStay(l, st); });
      btns.append(rb);
    }
    const waStay = waButton(t("WhatsApp"), CONFIG.whatsappNumber, message, tapped);
    if (stay && !l.sample && typeof sb !== "undefined" && sb) waStay.classList.remove("wa");
    btns.append(waStay, callButton(t("Call"), CONFIG.callNumber || CONFIG.whatsappNumber, tapped));
    if (l.deal === "sale" && !l.sample && typeof sb !== "undefined" && sb) {
      const of = el("button", "btn offer"); of.type = "button";
      of.append(icon("tag"), document.createTextNode(t("Make an offer")));
      of.addEventListener("click", () => viewOffer(l));
      btns.append(of);
      const bv = el("button", "btn visit"); bv.type = "button";
      bv.append(icon("calendar"), document.createTextNode(t("Book a site visit")));
      bv.addEventListener("click", () => viewBookVisit(l));
      btns.append(bv);
    }
  }
  if (chatReady()) {
    const ask = el("button", "btn"); ask.type = "button";
    ask.append(icon("chat"), document.createTextNode(t("Chat now")));
    ask.addEventListener("click", () => openChat(l));
    btns.append(ask);
  }
  if (showOwner) {
    const dir = el("a", "btn");
    dir.append(icon("pin"), document.createTextNode(t("Directions")));
    dir.href = "https://www.google.com/maps/dir/?api=1&destination=" + l.lat + "," + l.lng;
    dir.target = "_blank"; dir.rel = "noopener";
    dir.addEventListener("click", tapped);
    btns.append(dir);
  }
  const share = el("button", "btn quiet"); share.type = "button";
  share.append(icon("share"), document.createTextNode(t("Share")));
  share.addEventListener("click", () => viewShare(l));
  btns.append(share, compareButton(l));
  c.append(btns);
  if (!showOwner && CONFIG.reraNumber) c.append(el("p", "rera", t("AP RERA registered agent · Reg. No. {no}", { no: CONFIG.reraNumber })));
  s.append(c);
  s.hidden = false;
}
/* ---- People ratings: tenants and owners rate each other after a rental ---- */
const TENANT_TAGS = { rent_on_time: "Paid rent on time", clean: "Kept the house clean", easy: "Easy to deal with", left_well: "Left on good terms" };
const OWNER_TAGS = { deposit: "Returned the deposit fairly", repairs: "Fixed problems quickly", as_listed: "House as shown in the listing", respectful: "Respected privacy" };
const tagLabel = k => t(TENANT_TAGS[k] || OWNER_TAGS[k] || k);
const appLink = hash => location.origin + location.pathname + "#" + hash;
/* "★ 4.6 · 3 rentals" plus the most given tags. */
function personSummary(sm, kind) {
  const box = el("div", "person-sum");
  if (!sm || !sm.n) { box.append(el("span", "msg soft", t("No ratings yet."))); return box; }
  box.append(el("strong", "", "★ " + Number(sm.stars).toFixed(1) + " · " + (sm.n === 1 ? t("1 rental") : t("{n} rentals", { n: sm.n }))));
  const tags = Object.entries(sm.tags || {}).sort((a, b) => b[1] - a[1]);
  if (tags.length) {
    const tl = el("div", "tag-row");
    tags.forEach(([k, c]) => tl.append(el("span", "tag-chip", tagLabel(k) + " · " + c)));
    box.append(tl);
  }
  return box;
}

/* ---- PG / hostel details on the listing ---- */
function pgSection(l) {
  const sp = l.specs || {};
  const sec = el("section", "docs pg-sec");
  sec.append(el("h3", "", "🛏 " + t("PG / Hostel details")));
  const b = bedsFree(l);
  if (b !== null) {
    const line = el("p", "beds " + (b > 0 ? "free" : "full"), b > 0 ? (b === 1 ? t("1 bed free") : t("{n} beds free", { n: b })) : t("Full now. Ask the owner about the next vacancy."));
    if (sp.beds_at) { const d = Math.floor((Date.now() - new Date(sp.beds_at)) / DAY); line.append(el("span", "msg soft", " · " + (d <= 0 ? t("updated today") : d === 1 ? t("updated yesterday") : t("updated {n} days ago", { n: d })))); }
    sec.append(line);
  }
  if (PG_FOR[sp.pg_for]) sec.append(el("p", "", t("For: {who}", { who: t(PG_FOR[sp.pg_for]) })));
  const rooms = pgRooms(sp);
  if (rooms.length) {
    const tb = el("table", "pg-table");
    rooms.forEach(k => { const tr = el("tr"); tr.append(el("td", "", t(SHARING[k])), el("td", "", t("{price} / bed / month", { price: inr(Number(sp.rooms[k])) }))); tb.append(tr); });
    sec.append(tb);
  }
  const food = PG_FOOD[sp.food] ? t(PG_FOOD[sp.food]) + (sp.food !== "none" && sp.meals && sp.meals.length ? " · " + sp.meals.filter(m => MEALS[m]).map(m => t(MEALS[m])).join(", ") : "") : "";
  const ul = el("ul", "doc-list");
  const row = (k, v) => { if (!v) return; const li = el("li", "doc"); li.append(el("span", "doc-ico", "•"), el("span", "doc-name", k), el("span", "doc-st strong", v)); ul.append(li); };
  row(t("Food"), food);
  row(t("Rooms"), PG_AC[sp.ac] ? t(PG_AC[sp.ac]) : "");
  row(t("Gate closes"), sp.gate || "");
  row(t("Deposit"), sp.deposit ? inr(Number(sp.deposit)) : "");
  row(t("Notice period"), sp.notice || "");
  if (ul.childNodes.length) sec.append(ul);
  const fac = (sp.facilities || []).filter(k => PG_FACILITIES[k]);
  if (fac.length) { const tl = el("div", "tag-row"); fac.forEach(k => tl.append(el("span", "tag-chip", t(PG_FACILITIES[k])))); sec.append(tl); }
  return sec;
}

/* ---- Builder projects (house for sale marked as a new project) ---- */
function possessionText(v) {
  if (!v) return "";
  if (v === "ready") return t("Ready to move");
  const d = new Date(v + "-01T12:00:00");
  return isNaN(d) ? v : d.toLocaleDateString(LOCALE, { month: "short", year: "numeric" });
}
function projectSection(l) {
  const sp = l.specs || {};
  const sec = el("section", "docs project");
  sec.append(el("h3", "", "🏗 " + t("Project details")));
  const ul = el("ul", "doc-list");
  const row = (k, v) => { if (!v) return; const li = el("li", "doc"); li.append(el("span", "doc-ico", "•"), el("span", "doc-name", k), el("span", "doc-st strong", v)); ul.append(li); };
  row(t("Builder / developer"), shownText(l, sp.builder || ""));
  row(t("RERA project number"), sp.rera || t("Not given"));
  row(t("Possession"), possessionText(sp.possession));
  row(t("Units available"), shownText(l, sp.units || ""));
  sec.append(ul);
  if (sp.rera) {
    const a = el("a", "linkish service-link", t("Check the project on the AP RERA website") + " →");
    a.href = "https://rera.ap.gov.in/"; a.target = "_blank"; a.rel = "noopener";
    sec.append(a);
  }
  sec.append(el("p", "msg soft", t("Ask us for the floor plans, price list and payment plan.")));
  return sec;
}

/* ---- Plot boundary (drawn by the owner on the satellite map) ---- */
const SQ_M_TO_SQYD = 1.19599, M_TO_FT = 3.28084;
/* Area in square metres of an outline given as [x, y] metres. */
function shapeArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return Math.abs(a) / 2;
}
/* [lat, lng] corners to [x, y] metres around their centre (as the database does). */
function toMetres(latlngs) {
  const clat = latlngs.reduce((n, p) => n + p[0], 0) / latlngs.length, clng = latlngs.reduce((n, p) => n + p[1], 0) / latlngs.length;
  return latlngs.map(p => [(p[1] - clng) * 111320 * Math.cos(clat * Math.PI / 180), (p[0] - clat) * 110574]);
}
function plotSvg(pts, opts) {
  opts = opts || {};
  const W = opts.w || 300, H = opts.h || 200, pad = 34;
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  const sc = Math.min((W - pad * 2) / Math.max(1, maxX - minX), (H - pad * 2) / Math.max(1, maxY - minY));
  const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
  const P = pts.map(p => [ox + (p[0] - minX) * sc, H - (oy + (p[1] - minY) * sc)]);
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 " + W + " " + H); svg.setAttribute("class", "plot-svg"); svg.setAttribute("role", "img");
  const poly = document.createElementNS(NS, "polygon");
  poly.setAttribute("points", P.map(p => p.join(",")).join(" "));
  svg.append(poly);
  if (!opts.bare) P.forEach((p, i) => {
    const q = P[(i + 1) % P.length], a = pts[i], b = pts[(i + 1) % pts.length];
    const ft = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) * M_TO_FT);
    const tx = document.createElementNS(NS, "text");
    const mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, cx = W / 2, cy = H / 2;
    const dx = mx - cx, dy = my - cy, d = Math.hypot(dx, dy) || 1;
    tx.setAttribute("x", (mx + dx / d * 14).toFixed(1)); tx.setAttribute("y", (my + dy / d * 14 + 4).toFixed(1));
    tx.textContent = ft + " ft";
    svg.append(tx);
  });
  return svg;
}
function plotSection(l) {
  const pts = l.boundaryShape;
  const sec = el("section", "plot");
  const h = el("div", "row spread");
  const title = el("h3"); title.append(icon("ruler"), document.createTextNode(t("Plot shape and size")));
  h.append(title);
  sec.append(h, plotSvg(pts));
  const m2 = shapeArea(pts), yd = m2 * SQ_M_TO_SQYD;
  sec.append(el("p", "plot-area", t("About {yd} sq yd · {cents} cents · {m2} sq m", { yd: Math.round(yd).toLocaleString("en-IN"), cents: trimNum(yd / SQYD_PER.cent), m2: Math.round(m2).toLocaleString("en-IN") })));
  sec.append(el("p", "msg soft", l.boundaryMap
    ? t("Drawn by the owner on the satellite map (shown in gold on the map). Measurements are approximate; the survey sketch is final.")
    : t("Drawn by the owner on the satellite map. Measurements are approximate; the survey sketch is final. The exact spot is shared on a site visit.")));
  return sec;
}

/* ---- Documents (owner says they have them; admin ticks the ones checked) ---- */
const DOCS = {
  deed: "Sale deed / title deed", link: "Link documents (previous deeds)", ec: "Encumbrance certificate (EC)",
  passbook: "Pattadar passbook / 1-B", fmb: "Survey sketch (FMB)", layout: "Layout approval (LP number)",
  nala: "Land conversion (NALA)", plan: "Approved building plan", oc: "Occupancy certificate", tax: "Property tax receipts"
};
function docsFor(l) {
  if (l.category === "land") return l.deal === "sale" ? ["deed", "link", "ec", "passbook", "fmb", "layout", "nala", "tax"] : ["passbook", "ec", "fmb"];
  return l.deal === "sale" ? ["deed", "link", "ec", "plan", "oc", "tax"] : [];
}
const docsHave = l => ((l.specs && l.specs.docs) || []).filter(k => docsFor(l).includes(k));
const docsChecked = l => (l.docsVerified || []).filter(k => docsFor(l).includes(k));
function docsSummary(l) {
  const have = docsHave(l), chk = docsChecked(l), all = docsFor(l);
  if (!all.length || !(have.length || chk.length)) return "";
  const n = new Set(have.concat(chk)).size;
  return t("{n} of {all} available", { n, all: all.length }) + (chk.length ? " · " + t("{n} checked by us", { n: chk.length }) : "");
}
function docsSection(l) {
  const all = docsFor(l), have = docsHave(l), chk = docsChecked(l);
  if (!all.length || !(have.length || chk.length)) return null;
  const sec = el("section", "docs");
  const h = el("div", "row spread");
  h.append(el("h3", "", t("Documents")), el("span", "msg soft", docsSummary(l)));
  sec.append(h);
  const ul = el("ul", "doc-list");
  all.forEach(k => {
    const st = chk.includes(k) ? "checked" : have.includes(k) ? "have" : "missing";
    const li = el("li", "doc " + st);
    li.append(el("span", "doc-ico", st === "checked" ? "✓" : st === "have" ? "○" : "–"), el("span", "doc-name", t(DOCS[k])),
      el("span", "doc-st", st === "checked" ? t("Checked by {app}", { app: CONFIG.appName }) : st === "have" ? t("Owner has it") : t("Not mentioned")));
    ul.append(li);
  });
  sec.append(ul, el("p", "msg soft", t("See the originals before you pay any advance. {app} checks them with you at the site visit.", { app: CONFIG.appName })));
  if (l.deal === "sale" && !l.sample && typeof sb !== "undefined" && sb) sec.append(serviceLink(t("Get the documents checked by an advocate"), "legal", l));
  return sec;
}
function serviceLink(text, kind, l) {
  const b = btnEl(text + " →", "linkish service-link", () => viewService(kind, l));
  return b;
}

/* ---- Area price guide (from listings on the map) ---- */
function priceBasis(l) {
  const sp = l.specs || {};
  if (!(l.priceValue > 0)) return null;
  if (l.category === "land" && l.deal === "sale") { const yd = landSqyd(sp); return yd ? { v: l.priceValue / yd, unit: "sqyd" } : null; }
  if (l.category === "house" && l.deal === "sale") return sp.sqft > 0 ? { v: l.priceValue / sp.sqft, unit: "sqft" } : null;
  if (l.category === "house" && l.deal === "rent") return sp.bhk ? { v: l.priceValue, unit: "month", bhk: sp.bhk } : null;
  if (l.deal === "pg") return { v: l.priceValue, unit: "bed", bhk: sp.pg_for || "" };
  return null;
}
function priceGuide(l) {
  const me = priceBasis(l);
  if (!me) return null;
  const near = listings.filter(o => o !== l && o.category === l.category && o.deal === l.deal && !o.sample && !isExpired(o) && km([l.lat, l.lng], [o.lat, o.lng]) <= 3)
    .map(priceBasis).filter(b => b && (!(me.unit === "month" || me.unit === "bed") || b.bhk === me.bhk)).map(b => b.v).sort((a, b) => a - b);
  if (near.length < 2) return null;
  const mid = near.length % 2 ? near[(near.length - 1) / 2] : (near[near.length / 2 - 1] + near[near.length / 2]) / 2;
  const fmt = v => me.unit === "sqyd" ? t("{amt} / sq yd", { amt: inr(v) }) : me.unit === "sqft" ? t("{amt} / sq ft", { amt: inr(v) }) : me.unit === "bed" ? t("{price} / bed / month", { price: inr(v) }) : inr(v) + " " + t("/ month");
  const what = me.unit === "sqyd" ? t("plots for sale") : me.unit === "sqft" ? t("houses for sale") : me.unit === "bed" ? t("PGs (lowest bed price)") : t("{n} BHK homes for rent", { n: me.bhk >= 5 ? "5+" : me.bhk });
  const diff = Math.round((me.v - mid) / mid * 100);
  const box = el("div", "guide");
  box.append(el("strong", "", t("Price guide")));
  box.append(el("p", "", t("Typical for {what} within 3 km: {price} ({n} listings).", { what, price: fmt(mid), n: near.length })));
  box.append(el("p", "guide-me " + (diff <= -5 ? "low" : diff >= 5 ? "high" : "fair"),
    Math.abs(diff) < 5 ? t("This one: {price}, about the usual price.", { price: fmt(me.v) })
      : diff < 0 ? t("This one: {price}, {pct}% below typical.", { price: fmt(me.v), pct: -diff })
        : t("This one: {price}, {pct}% above typical.", { price: fmt(me.v), pct: diff })));
  return box;
}

/* ---- EMI calculator (sale listings) ---- */
function emiOf(loan, ratePct, years) {
  const r = ratePct / 1200, n = Math.round(years * 12);
  if (!(loan > 0) || !n) return 0;
  return r ? loan * r * Math.pow(1 + r, n) / (Math.pow(1 + r, n) - 1) : loan / n;
}
function emiBox(l) {
  const price = l.priceValue;
  const st = Object.assign({ down: 20, rate: 8.5, years: 20 }, store.get("emi", {}));
  const d = el("details", "emi");
  const sum = el("summary");
  const out = el("div", "emi-out");
  const calc = () => {
    const loan = price * (1 - st.down / 100);
    const emi = emiOf(loan, st.rate, st.years);
    sum.textContent = "";
    sum.append(el("span", "", t("EMI calculator")), el("strong", "", t("about {amt} / month", { amt: inr(emi) })));
    out.textContent = "";
    const row = (a, b, strong) => { const r = el("div", "row spread"); r.append(el("span", "", a), el(strong ? "strong" : "span", "", b)); out.append(r); };
    row(t("Down payment"), inr(price - loan));
    row(t("Loan amount"), inr(loan));
    row(t("Monthly EMI"), inr(emi), true);
    row(t("Total interest"), inr(Math.max(0, emi * Math.round(st.years * 12) - loan)));
  };
  const field = (label, key, min, max, step) => {
    const i = inp("input", { type: "number", min, max, step, value: st[key], inputMode: "decimal" });
    i.addEventListener("input", () => { const v = parseFloat(i.value); if (isFinite(v) && v >= min && v <= max) { st[key] = v; store.set("emi", st); calc(); } });
    return fieldOf(label, i);
  };
  const grid = el("div", "emi-grid");
  grid.append(field(t("Down payment (%)"), "down", 0, 90, 5), field(t("Interest (% a year)"), "rate", 1, 20, 0.1), field(t("Years"), "years", 1, 30, 1));
  d.append(sum, grid, out, el("p", "msg soft", t("A rough guide only. The bank decides the final rate and loan amount.")));
  if (!l.sample && typeof sb !== "undefined" && sb) d.append(serviceLink(t("Get help with a home loan"), "loan", l));
  calc();
  return d;
}

/* ---- What's nearby (OpenStreetMap, loaded when opened) ---- */
const NEARBY = [
  { icon: "🏫", label: "Schools & colleges", one: "School", r: 2000, q: ['nwr["amenity"~"^(school|college|university)$"]'], test: g => /^(school|college|university)$/.test(g.amenity || "") },
  { icon: "🏥", label: "Hospitals & clinics", one: "Hospital", r: 3000, q: ['nwr["amenity"~"^(hospital|clinic)$"]'], test: g => /^(hospital|clinic)$/.test(g.amenity || "") },
  { icon: "🛒", label: "Supermarkets & markets", one: "Market", r: 2000, q: ['nwr["shop"~"^(supermarket|mall)$"]', 'nwr["amenity"="marketplace"]'], test: g => /^(supermarket|mall)$/.test(g.shop || "") || g.amenity === "marketplace" },
  { icon: "🚌", label: "Bus stops", one: "Bus stop", r: 1000, q: ['node["highway"="bus_stop"]'], test: g => g.highway === "bus_stop" },
  { icon: "🚆", label: "Railway stations", one: "Station", r: 6000, q: ['nwr["railway"~"^(station|halt)$"]'], test: g => /^(station|halt)$/.test(g.railway || "") },
  { icon: "🏖️", label: "Beaches", one: "Beach", r: 6000, q: ['nwr["natural"="beach"]'], test: g => g.natural === "beach" }
];
const nearbyCache = new Map();
async function fetchNearby(l) {
  if (nearbyCache.has(l.id)) return nearbyCache.get(l.id);
  const at = Number(l.lat).toFixed(5) + "," + Number(l.lng).toFixed(5);
  const q = "[out:json][timeout:20];(" + NEARBY.map(c => c.q.map(x => x + "(around:" + c.r + "," + at + ");").join("")).join("") + ");out center tags 500;";
  const res = await fetch("https://overpass-api.de/api/interpreter", { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q) });
  if (!res.ok) throw new Error("HTTP " + res.status);
  const data = await res.json();
  const groups = NEARBY.map(c => ({ c, items: [] }));
  (data.elements || []).forEach(e => {
    const g = e.tags || {}, p = e.center || e;
    if (!isFinite(p.lat) || !isFinite(p.lon)) return;
    const grp = groups.find(x => x.c.test(g));
    if (!grp) return;
    const d = km([l.lat, l.lng], [p.lat, p.lon]);
    if (d * 1000 > grp.c.r) return;
    grp.items.push({ name: g["name:" + LANG] || g.name || g["name:en"] || "", d });
  });
  groups.forEach(x => x.items.sort((a, b) => a.d - b.d));
  nearbyCache.set(l.id, groups);
  return groups;
}
const distText = d => d < 1 ? t("{n} m", { n: Math.max(50, Math.round(d * 20) * 50) }) : t("{n} km", { n: d.toFixed(1) });
function nearbySection(l) {
  const d = el("details", "nearby");
  const sum = el("summary");
  sum.append(el("span", "", t("What's nearby")), el("span", "msg soft", t("Schools, hospitals, bus stops, beach")));
  const box = el("div", "stack");
  d.append(sum, box);
  let loaded = false;
  const load = async () => {
    box.textContent = "";
    box.append(el("p", "msg soft", t("Loading...")));
    try {
      const groups = await fetchNearby(l);
      box.textContent = "";
      groups.forEach(({ c, items }) => {
        const row = el("div", "near-row");
        row.append(el("span", "near-ico", c.icon));
        const tx = el("div");
        tx.append(el("strong", "", t(c.label)));
        if (items.length) {
          const first = items[0];
          tx.append(el("span", "", t("Nearest: {name}, {dist}", { name: first.name || t(c.one), dist: distText(first.d) })));
          row.append(tx, el("span", "near-n", t("{n} within {dist}", { n: items.length, dist: distText(c.r / 1000) })));
        } else {
          tx.append(el("span", "msg soft", t("None within {dist}", { dist: distText(c.r / 1000) })));
          row.append(tx);
        }
        box.append(row);
      });
      box.append(el("p", "msg soft", (isDirect(l) ? t("Straight-line distances from the property.") : t("Straight-line distances from the approximate location.")) + " " + t("Map data © OpenStreetMap contributors.")));
    } catch (e) {
      loaded = false;
      box.textContent = "";
      box.append(el("p", "msg err", t("Could not load nearby places.")), btnEl(t("Try again"), "btn small", load));
    }
  };
  d.addEventListener("toggle", () => { if (d.open && !loaded) { loaded = true; load(); } });
  return d;
}

/* ---- Travel time, 3D view and Street View (all free services) ---- */
/* Road distance and drive time with the free OSRM route service (no traffic). */
async function routeTo(from, l) {
  const url = "https://router.project-osrm.org/route/v1/driving/" + from[1].toFixed(5) + "," + from[0].toFixed(5) + ";" + Number(l.lng).toFixed(5) + "," + Number(l.lat).toFixed(5) + "?overview=false";
  const res = await fetch(url);
  if (!res.ok) throw new Error("HTTP " + res.status);
  const j = await res.json();
  if (!j.routes || !j.routes[0]) throw new Error("no route");
  return { km: j.routes[0].distance / 1000, min: Math.max(1, Math.round(j.routes[0].duration / 60)) };
}
async function findPlace(q) {
  const res = await fetch("https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=in&q=" + encodeURIComponent(q));
  const hits = await res.json();
  return hits.length ? { name: q, at: [parseFloat(hits[0].lat), parseFloat(hits[0].lon)] } : null;
}
const travelText = r => t("{km} km · about {min} min by car", { km: r.km < 10 ? r.km.toFixed(1) : Math.round(r.km), min: r.min });
function exploreSection(l) {
  const sec = el("section", "explore");
  const out = el("div", "stack");
  const approx = !isDirect(l) && !l.sample;
  const show = (label, from) => {
    out.textContent = "";
    out.append(el("p", "msg soft", t("Working out the route...")));
    routeTo(from, l).then(r => {
      out.textContent = "";
      const p = el("p", "travel");
      p.append(el("strong", "", travelText(r)), document.createTextNode(" " + t("from {place}", { place: label })));
      out.append(p, el("p", "msg soft", approx ? t("Road distance to the approximate area, without traffic.") : t("Road distance, without traffic.")));
    }).catch(() => {
      out.textContent = "";
      out.append(el("p", "msg soft", t("{km} km in a straight line from {place}. The route service is busy; try again later.", { km: km(from, [l.lat, l.lng]).toFixed(1), place: label })));
    });
  };
  const head = el("div", "row spread"); head.append(el("h3", "", t("Getting there")));
  const btns = el("div", "row");
  const me1 = btnEl("🚗 " + t("From my location"), "btn small", () => {
    if (!navigator.geolocation) { toast(t("Location is not available on this device.")); return; }
    navigator.geolocation.getCurrentPosition(p => show(t("your location"), [p.coords.latitude, p.coords.longitude]),
      () => toast(t("Could not get your location. Allow location access and try again.")), { timeout: 12000, maximumAge: 300000 });
  });
  // A place the visitor cares about (office, school), remembered on this phone.
  const fav = store.get("myPlace", null);
  const placeBtn = btnEl("🏢 " + (fav ? t("From {place}", { place: fav.name }) : t("From another place")), "btn small", () => {
    if (fav && placeBtn.dataset.ask !== "1") { show(fav.name, fav.at); return; }
    const box = el("div", "reel-row");
    const q = inp("input", { maxLength: 80, placeholder: t("e.g. your office, college or a landmark") });
    const go = btnEl(t("Go"), "btn small wa", async () => {
      if (!q.value.trim()) return;
      go.disabled = true;
      let pl = null;
      try { pl = await findPlace(q.value.trim() + (/visakhapatnam|vizag/i.test(q.value) ? "" : ", Visakhapatnam")); } catch (e) {}
      if (!pl) { try { pl = await findPlace(q.value.trim()); } catch (e) {} }
      go.disabled = false;
      if (!pl) { toast(t("No place found for \"{q}\".", { q: q.value.trim() })); return; }
      pl.name = q.value.trim();
      store.set("myPlace", pl); box.remove();
      placeBtn.textContent = "🏢 " + t("From {place}", { place: pl.name });
      show(pl.name, pl.at);
    });
    box.append(fieldOf(t("Place"), q), go);
    out.textContent = ""; out.append(box); q.focus();
  });
  btns.append(me1, placeBtn);
  if (fav) { const ch = btnEl(t("Change place"), "btn small quiet", () => { placeBtn.dataset.ask = "1"; placeBtn.click(); placeBtn.dataset.ask = ""; }); btns.append(ch); }
  // Free Google views: 3D (Google Earth) for every listing; Street View only where the exact spot is public.
  const views = el("div", "row");
  const earth = el("a", "btn small");
  earth.append(document.createTextNode("🌍 " + (approx ? t("See the area in 3D") : t("See it in 3D"))));
  earth.href = "https://earth.google.com/web/@" + Number(l.lat).toFixed(5) + "," + Number(l.lng).toFixed(5) + ",40a," + (approx ? 1500 : 450) + "d,35y,0h,60t,0r";
  earth.target = "_blank"; earth.rel = "noopener";
  views.append(earth);
  if (!approx) {
    const sv = el("a", "btn small");
    sv.append(document.createTextNode("🚶 " + t("Street View")));
    sv.href = "https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=" + Number(l.lat).toFixed(6) + "," + Number(l.lng).toFixed(6);
    sv.target = "_blank"; sv.rel = "noopener";
    views.append(sv);
  }
  sec.append(head, btns, out, views);
  if (fav) setTimeout(() => show(fav.name, fav.at), 0);
  return sec;
}

/* ---- Compare up to 3 listings ---- */
let compare = (store.get("compare", []) || []).slice(0, 3);
function updateCompareBtn() {
  const b = $("compareBtn");
  if (!b) return;
  const n = compare.filter(id => listings.some(l => l.id === id)).length;
  b.hidden = !n;
  $("compareCount").textContent = String(n);
}
function toggleCompare(id) {
  if (compare.includes(id)) compare = compare.filter(x => x !== id);
  else {
    compare = compare.filter(x => listings.some(l => l.id === x));
    if (compare.length >= 3) { toast(t("You can compare up to 3. Remove one first.")); return false; }
    compare.push(id);
  }
  store.set("compare", compare); updateCompareBtn();
  return true;
}
function compareButton(l) {
  const b = el("button", "btn quiet"); b.type = "button";
  const paint = () => {
    const on = compare.includes(l.id);
    b.textContent = ""; b.append(icon("compare"), document.createTextNode(on ? t("Added to compare") : t("Compare")));
    b.setAttribute("aria-pressed", String(on));
  };
  b.addEventListener("click", () => {
    if (!toggleCompare(l.id)) return;
    paint();
    if (compare.includes(l.id)) toast(compare.length > 1 ? t("Added. Tap the compare button on the map to see {n} side by side.", { n: compare.length }) : t("Added. Open one or two more listings and tap Compare."));
  });
  paint();
  return b;
}
function perUnitPrice(l) {
  const sp = l.specs || {};
  if (l.deal !== "sale" || !(l.priceValue > 0)) return "";
  if (l.category === "house" && sp.sqft > 0) return t("{amt} / sq ft", { amt: inr(l.priceValue / sp.sqft) });
  if (l.category === "land" && sp.size > 0) { const u = SQYD_PER[sp.size_unit] ? sp.size_unit : "sqyd"; const per = l.priceValue / sp.size; return t(PER_UNIT[u], { amt: per >= 1e5 ? shortInr(per, t) : inr(per) }); }
  return "";
}
function viewCompare() {
  const items = compare.map(id => listings.find(l => l.id === id)).filter(Boolean);
  const body = openPanel(t("Compare") + " (" + items.length + ")");
  if (!items.length) { body.append(el("p", "msg soft", t("Open a listing and tap Compare to add it here."))); return; }
  const wrap = el("div", "compare-wrap");
  const tbl = el("table", "compare");
  const head = el("tr");
  head.append(el("th"));
  items.forEach(l => {
    const th = el("th");
    const cover = el("div", "cmp-cover lcard-cover " + l.deal);
    if (l.photos && l.photos[0]) { const im = el("img"); im.src = l.photos[0]; im.alt = ""; im.loading = "lazy"; cover.append(im); }
    else cover.append(el("span", "", DEALS[l.deal].letter));
    th.append(cover, el("strong", "", shownText(l, l.title)), el("span", "cmp-id", l.id));
    head.append(th);
  });
  tbl.append(head);
  const sp = l => l.specs || {};
  const sizeOf = l => l.category === "house"
    ? (sp(l).sqft ? Number(sp(l).sqft).toLocaleString("en-IN") + " " + t("sq ft") : "")
    : (sp(l).size ? landSizeText(sp(l)) : "");
  const sameDeal = items.every(l => l.deal === items[0].deal) && items.length > 1;
  const cheapest = sameDeal && items.every(l => l.priceValue > 0) ? Math.min(...items.map(l => l.priceValue)) : null;
  const rows = [
    [t("Type"), l => dealLabel(l)],
    [t("Price"), l => priceOf(l), l => cheapest !== null && l.priceValue === cheapest],
    [t("Price per unit"), perUnitPrice],
    [t("Area"), l => shownText(l, l.area)],
    [t("Property type"), l => l.category === "house" ? (HOUSE_KINDS[sp(l).kind] ? t(HOUSE_KINDS[sp(l).kind]) : "") : (LAND_KINDS[sp(l).kind] ? t(LAND_KINDS[sp(l).kind]) : "")],
    [t("Bedrooms"), l => l.category === "house" && sp(l).bhk ? (sp(l).bhk >= 5 ? "5+" : sp(l).bhk) + " BHK" : ""],
    [t("Size"), sizeOf],
    [t("Facing"), l => FACING[sp(l).facing] ? t(FACING[sp(l).facing]) : ""],
    [t("Furnishing"), l => FURNISHING[sp(l).furnishing] ? t(FURNISHING[sp(l).furnishing]) : ""],
    [t("Approval"), l => APPROVAL[sp(l).approval] && sp(l).approval !== "unsure" ? t(APPROVAL[sp(l).approval]) : ""],
    [t("PG for"), l => l.deal === "pg" && PG_FOR[sp(l).pg_for] ? t(PG_FOR[sp(l).pg_for]) : ""],
    [t("Beds free"), l => bedsFree(l) === null ? "" : bedsFree(l) > 0 ? String(bedsFree(l)) : t("Full now")],
    [t("Food"), l => l.deal === "pg" && PG_FOOD[sp(l).food] ? t(PG_FOOD[sp(l).food]) : ""],
    [t("Sleeps"), l => l.deal === "bnb" && sp(l).guests ? String(sp(l).guests) : ""],
    [t("Availability"), l => l.deal === "bnb" ? (occupiedUntil(l) ? t("Occupied until {when}", { when: fmtDateTime(occupiedUntil(l)) }) : t("Available now")) : ""],
    [t("Builder / developer"), l => sp(l).project ? shownText(l, sp(l).builder || "") : ""],
    [t("Possession"), l => sp(l).project ? possessionText(sp(l).possession) : ""],
    [t("Plot shape"), l => l.boundaryShape ? t("Drawn on map") + " · " + Math.round(shapeArea(l.boundaryShape) * SQ_M_TO_SQYD).toLocaleString("en-IN") + " " + t("sq yd") : ""],
    [t("Documents"), l => { const d = docsSummary(l); return d ? d : ""; }],
    [t("Rating"), l => ratingOf(l) ? "★ " + ratingOf(l).avg.toFixed(1) + " (" + ratingOf(l).n + ")" : ""],
    [t("Video tour"), l => hasVideo(l) ? "✓" : ""],
    [t("Verified"), l => l.verified ? "✓" : ""],
    [t("Listed"), l => l.listed ? dateFmt(l.listed) : ""]
  ];
  rows.forEach(([label, fn, best]) => {
    const vals = items.map(fn);
    if (vals.every(v => !v)) return;
    const tr = el("tr");
    tr.append(el("th", "", label));
    items.forEach((l, i) => { const td = el("td", best && best(l) ? "best" : "", vals[i] || "—"); tr.append(td); });
    tbl.append(tr);
  });
  const acts = el("tr");
  acts.append(el("th"));
  items.forEach(l => {
    const td = el("td");
    td.append(btnEl(t("Open"), "btn small", () => { closePanel(); focusListing(l.id); }), btnEl(t("Remove"), "btn small quiet", () => { toggleCompare(l.id); viewCompare(); }));
    acts.append(td);
  });
  tbl.append(acts);
  wrap.append(tbl);
  body.append(wrap);
  if (cheapest !== null) body.append(el("p", "msg soft", t("Lowest price is highlighted.")));
  if (items.length < 3) body.append(el("p", "msg soft", t("Open another listing and tap Compare to add it (up to 3).")));
  body.append(btnEl(t("Clear all"), "btn quiet", () => { compare = []; store.set("compare", compare); updateCompareBtn(); closePanel(); }));
}

function closeSheet() {
  if (selectedId === null) return;
  setSelected(null);
  $("sheet").hidden = true;
  try { history.replaceState(null, "", location.pathname + location.search); } catch (e) {}
}
const listingUrl = l => location.origin + location.pathname + "#" + encodeURIComponent(l.id);
function shareLink(l) {
  const url = listingUrl(l);
  const text = l.title + " · " + l.area + " · " + priceOf(l) + " | " + CONFIG.appName;
  track("share", l.id);
  if (navigator.share) { navigator.share({ title: CONFIG.appName, text, url }).catch(() => {}); return; }
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text + " " + url).then(() => toast(t("Link copied.")), () => toast(url));
  } else toast(url);
}
function openFromHash() {
  let id = "";
  try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) {}
  if (id && listings.some(l => l.id === id)) { openListing(id); return true; }
  return false;
}

/* ---- Share as a picture (for WhatsApp status and Instagram) ---- */
function loadImage(src) {
  return new Promise(resolve => {
    if (!src) { resolve(null); return; }
    const im = new Image(); im.crossOrigin = "anonymous";
    const done = v => { clearTimeout(tm); resolve(v); };
    const tm = setTimeout(() => done(null), 8000);
    im.onload = () => done(im); im.onerror = () => done(null);
    im.src = src;
  });
}
function wrapText(ctx, text, maxW, maxLines) {
  const words = String(text).split(/\s+/); const lines = []; let line = "";
  words.forEach(w => {
    const test = line ? line + " " + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; } else line = test;
  });
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "") + "…"; }
  return lines;
}
async function shareCard(l) {
  const W = 1080, H = 1350, c = document.createElement("canvas");
  c.width = W; c.height = H;
  const x = c.getContext("2d");
  const font = (w, s) => w + " " + s + "px Sora, Inter, 'Noto Sans Telugu', 'Noto Sans Devanagari', sans-serif";
  try { await document.fonts.ready; } catch (e) {}
  const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#0f464d"); g.addColorStop(1, "#06262a");
  x.fillStyle = g; x.fillRect(0, 0, W, H);
  // Header
  x.strokeStyle = "#f4b740"; x.lineWidth = 7; x.lineCap = "round"; x.lineJoin = "round";
  x.beginPath(); x.moveTo(64, 98); x.lineTo(104, 64); x.lineTo(144, 98); x.moveTo(76, 90); x.lineTo(76, 128); x.lineTo(132, 128); x.lineTo(132, 90); x.moveTo(58, 146); x.lineTo(150, 146); x.stroke();
  x.fillStyle = "#eef6f6"; x.font = font(700, 46); x.fillText(CONFIG.appName, 176, 118);
  // Photo
  const img = await loadImage(l.photos && l.photos[0]);
  const px = 48, py = 196, pw = W - 96, ph = 620;
  x.save(); x.beginPath(); x.roundRect ? x.roundRect(px, py, pw, ph, 36) : x.rect(px, py, pw, ph); x.clip();
  if (img) {
    const r = Math.max(pw / img.width, ph / img.height), iw = img.width * r, ih = img.height * r;
    x.drawImage(img, px + (pw - iw) / 2, py + (ph - ih) / 2, iw, ih);
  } else {
    const colors = { rent: "#16a34a", sale: "#e0393e", lease: "#2b7de9", bnb: "#8b45e0" };
    x.fillStyle = colors[l.deal]; x.fillRect(px, py, pw, ph);
    x.fillStyle = "rgba(255,255,255,.9)"; x.font = font(700, 220); x.textAlign = "center"; x.fillText(DEALS[l.deal].letter, W / 2, py + ph / 2 + 80); x.textAlign = "left";
  }
  x.restore();
  // Deal pill on the photo
  const pill = dealLabel(l);
  x.font = font(700, 34); const pwid = x.measureText(pill).width + 56;
  x.fillStyle = "#f4b740"; x.beginPath(); x.roundRect ? x.roundRect(px + 28, py + 28, pwid, 66, 33) : x.rect(px + 28, py + 28, pwid, 66); x.fill();
  x.fillStyle = "#3a2700"; x.fillText(pill, px + 56, py + 73);
  // Text
  let y = py + ph + 96;
  x.fillStyle = "#ffffff"; x.font = font(700, 76); x.fillText(priceOf(l), 64, y);
  y += 72; x.font = font(600, 46);
  wrapText(x, shownText(l, l.title), W - 128, 2).forEach(line => { x.fillText(line, 64, y); y += 58; });
  x.fillStyle = "rgba(238,246,246,.78)"; x.font = font(400, 36);
  wrapText(x, shownText(l, l.area), W - 128, 1).forEach(line => { x.fillText(line, 64, y); y += 48; });
  const det = shownText(l, detailsOf(l));
  if (det) wrapText(x, det, W - 128, 2).forEach(line => { x.fillText(line, 64, y); y += 46; });
  // Footer
  x.fillStyle = "rgba(255,255,255,.12)"; x.fillRect(0, H - 120, W, 120);
  x.fillStyle = "#eef6f6"; x.font = font(600, 34);
  const tags = [l.id, l.verified ? "✓ " + t("Verified") : "", hasVideo(l) ? "▶ " + t("Video tour") : ""].filter(Boolean).join("   ");
  x.fillText(tags, 64, H - 66);
  x.textAlign = "right"; x.fillStyle = "#f4b740"; x.font = font(700, 32);
  x.fillText((location.host + location.pathname).replace(/\/$/, ""), W - 64, H - 66);
  x.textAlign = "left";
  return new Promise(r => c.toBlob(b => r(b), "image/jpeg", 0.9));
}
async function viewShare(l) {
  const body = openPanel(t("Share"));
  body.append(btnEl(t("Share link"), "btn wa", () => shareLink(l)));
  body.append(el("p", "msg soft", t("Or share a picture of this listing, ready for WhatsApp status or Instagram.")));
  const msg = el("p", "msg soft", t("Making the picture..."));
  body.append(msg);
  const blob = await shareCard(l);
  if (!blob) { say(msg, "err", t("Could not make the picture on this device.")); return; }
  msg.remove();
  const url = URL.createObjectURL(blob);
  const im = el("img", "share-preview"); im.src = url; im.alt = t("Picture of {id}", { id: l.id });
  const file = new File([blob], "lands-n-lords-" + l.id + ".jpg", { type: "image/jpeg" });
  const row = el("div", "row");
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    row.append(btnEl(t("Share picture"), "btn", () => { track("share", l.id); navigator.share({ files: [file], text: l.title + " · " + listingUrl(l) }).catch(() => {}); }));
  }
  const dl = el("a", "btn", t("Download picture")); dl.href = url; dl.download = file.name;
  dl.addEventListener("click", () => track("share", l.id));
  row.append(dl);
  body.append(im, row);
}

/* ---- List of listings: nearest, newest, by price, or saved ---- */
let listMode = "near";
function listCard(l) {
  const card = el("div", "lcard");
  const open = el("button", "lcard-open"); open.type = "button";
  const cover = el("div", "lcard-cover " + l.deal);
  if (l.photos && l.photos[0]) { const im = el("img"); im.src = l.photos[0]; im.alt = ""; im.loading = "lazy"; cover.append(im); }
  else cover.append(el("span", "", DEALS[l.deal].letter));
  const txt = el("div", "lcard-text");
  const tags = el("div", "lcard-tags");
  if (isFeatured(l)) { tags.append(featuredBadge()); card.classList.add("feat"); }
  tags.append(el("span", "badge " + l.deal, (l.category === "land" ? t("Land") + " · " : "") + t(DEALS[l.deal].label)));
  if (l.verified) tags.append(verifiedBadge());
  if (hasVideo(l)) tags.append(el("span", "badge vid", "▶ " + t("Video")));
  if (isNew(l)) tags.append(el("span", "badge new", t("New")));
  if (l.specs && l.specs.project) tags.append(el("span", "badge proj", "🏗 " + t("New project")));
  const av = availabilityBadge(l); if (av) tags.prepend(av);
  txt.append(tags, el("strong", "", shownText(l, l.title)), el("span", "lcard-area", shownText(l, l.area)));
  const det = detailsOf(l);
  if (det) txt.append(el("span", "lcard-area", shownText(l, det)));
  const pr = el("span", "lcard-price", priceOf(l));
  const rcl = ratingChip(l); if (rcl) { pr.append(" "); pr.append(rcl); }
  txt.append(pr);
  open.append(cover, txt);
  open.addEventListener("click", () => { closePanel(); focusListing(l.id); });
  card.append(open, saveButton(l));
  return card;
}
function viewList(mode) {
  if (typeof mode === "string") listMode = mode;
  const kind = t(CATS[category].label);
  const shown = visible();
  const bounds = map ? map.getBounds() : null;
  let items, title, note = "";
  if (listMode === "saved") {
    items = listings.filter(l => saved.has(l.id) && !isExpired(l));
    title = t("Saved");
  } else if (listMode === "recent") {
    items = store.get("recent", []).map(id => listings.find(l => l.id === id)).filter(l => l && !isExpired(l));
    title = t("Recently viewed");
  } else if (listMode === "near") {
    items = bounds ? shown.filter(l => bounds.contains([l.lat, l.lng])) : shown;
    title = t("{kind} in this area", { kind });
    if (!items.length && shown.length) { items = shown; title = t("All {kind}", { kind }); note = t("None in the area on your screen, so here are all of them, nearest first."); }
    if (map) {
      const c = map.getCenter(), here = [c.lat, c.lng];
      items = items.slice().sort((a, b) => km(here, [a.lat, a.lng]) - km(here, [b.lat, b.lng]));
    }
  } else if (listMode === "new") {
    items = shown.slice().sort((a, b) => String(b.listed || "").localeCompare(String(a.listed || "")));
    title = t("Newest {kind}", { kind });
  } else if (listMode === "top") {
    items = shown.slice().sort((a, b) => ((ratingOf(b) || { avg: 0 }).avg - (ratingOf(a) || { avg: 0 }).avg) || ((ratingOf(b) || { n: 0 }).n - (ratingOf(a) || { n: 0 }).n));
    title = t("Top rated");
  } else {
    const up = listMode === "cheap";
    items = shown.slice().sort((a, b) => (a.priceValue == null) - (b.priceValue == null) || (up ? a.priceValue - b.priceValue : b.priceValue - a.priceValue));
    title = up ? t("Lowest price first") : t("Highest price first");
  }
  if (listMode !== "recent") items = availableFirst(items);
  const body = openPanel(title + " (" + items.length + ")");
  const tabs = el("div", "tabs");
  const savedCount = listings.filter(l => saved.has(l.id)).length;
  [["near", t("Nearest")], ["new", t("Newest")], ["top", t("Top rated")], ["cheap", t("Price ↑")], ["dear", t("Price ↓")], ["saved", t("Saved") + (savedCount ? " · " + savedCount : "")], ["recent", t("Recent")]].forEach(([k, label]) => {
    const b = btnEl(label, "tab", () => viewList(k));
    b.setAttribute("aria-pressed", String(listMode === k));
    tabs.append(b);
  });
  const fb = btnEl(t("Filters") + (activeFilterCount() ? " · " + activeFilterCount() : ""), "tab vf", viewFilters);
  fb.prepend(icon("filter"));
  fb.setAttribute("aria-pressed", String(activeFilterCount() > 0));
  tabs.append(fb);
  body.append(tabs);
  if (note) body.append(el("p", "msg soft", note));
  if (!items.length) {
    body.append(el("p", "msg soft", listMode === "saved" ? t("Tap the heart on any listing to save it here.") : listMode === "recent" ? t("Listings you open appear here.") : activeFilterCount() ? t("Nothing matches your filters.") : t("No listings in this category yet.")));
  }
  items.forEach(l => body.append(listCard(l)));
  if (listMode !== "saved" && listMode !== "recent") {
    const al = btnEl("", "btn alert-me", () => viewAlert());
    al.append(icon("bell"), document.createTextNode(t("Didn't find it? Alert me when something comes up")));
    body.append(al);
  }
}

/* ---- Full-screen photo viewer ---- */
let viewerUrls = [], viewerAt = 0, viewerFrom = null;
function showViewerPhoto() {
  $("viewerImg").src = viewerUrls[viewerAt];
  $("viewerImg").alt = t("Photo {i} of {n}", { i: viewerAt + 1, n: viewerUrls.length });
  $("viewerN").textContent = viewerUrls.length > 1 ? (viewerAt + 1) + " / " + viewerUrls.length : "";
  $("viewerPrev").hidden = $("viewerNext").hidden = viewerUrls.length < 2;
}
function openViewer(urls, i) {
  viewerUrls = urls; viewerAt = i || 0; viewerFrom = document.activeElement;
  showViewerPhoto();
  $("viewer").hidden = false;
  $("viewerClose").focus();
}
function closeViewer() {
  if ($("viewer").hidden) return false;
  $("viewer").hidden = true; $("viewerImg").removeAttribute("src");
  if (viewerFrom && viewerFrom.focus) viewerFrom.focus();
  return true;
}
function stepViewer(d) { viewerAt = (viewerAt + d + viewerUrls.length) % viewerUrls.length; showViewerPhoto(); }
function initViewer() {
  $("viewerClose").addEventListener("click", closeViewer);
  $("viewerPrev").addEventListener("click", () => stepViewer(-1));
  $("viewerNext").addEventListener("click", () => stepViewer(1));
  $("viewer").addEventListener("click", e => { if (e.target === $("viewer")) closeViewer(); });
  let x0 = null;
  $("viewer").addEventListener("touchstart", e => { x0 = e.touches[0].clientX; }, { passive: true });
  $("viewer").addEventListener("touchend", e => {
    if (x0 == null || viewerUrls.length < 2) return;
    const dx = e.changedTouches[0].clientX - x0; x0 = null;
    if (Math.abs(dx) > 50) stepViewer(dx < 0 ? 1 : -1);
  });
}

/* ---- Panels ---- */
let panelFrom = null;
function openPanel(title) {
  if ($("panel").hidden) panelFrom = document.activeElement;
  $("panelTitle").textContent = title;
  const b = $("panelBody"); b.textContent = "";
  $("panel").hidden = false;
  $("panel").querySelector(".panel-in").scrollTop = 0;
  setTimeout(() => { if (!$("panel").contains(document.activeElement)) $("panelClose").focus(); }, 0);
  return b;
}
function closePanel() {
  if ($("panel").hidden) return;
  $("panel").hidden = true;
  if (panelFrom && panelFrom.focus && document.contains(panelFrom)) panelFrom.focus();
}

/* ---- Settings ---- */
function viewSettings() {
  const body = openPanel(t("Settings"));
  body.append(el("span", "field-label", t("Language")));
  const langs = el("div", "lang-pick");
  Object.entries(LANGS).forEach(([code, name]) => {
    const b = btnEl(name, "lang-opt", () => { if (code === LANG) return; setLang(code); });
    b.setAttribute("aria-pressed", String(code === LANG));
    b.lang = code;
    langs.append(b);
  });
  body.append(langs, el("p", "msg soft", t("Listing details written by owners stay in the language they were written in.")));
  body.append(el("span", "field-label", t("Map opens as")));
  const ms = el("div", "pills");
  [["satellite", t("Satellite")], ["street", t("Street map")]].forEach(([k, label]) => {
    const b = btnEl(label, "pill-opt", () => { store.set("mapStyle", k); viewSettings(); toast(t("Saved. Applies next time you open the app.")); });
    b.setAttribute("aria-pressed", String(store.get("mapStyle", "satellite") === k));
    ms.append(b);
  });
  body.append(ms);
  if (!isStandalone()) {
    const ib = btnEl(t("Install app on this phone"), "btn wa", installApp);
    body.append(el("span", "field-label", t("App")), ib);
  }
  if (typeof pushSupported === "function" && pushSupported() && chatReady() && typeof sb !== "undefined" && sb) {
    body.append(el("span", "field-label", t("Notifications")));
    if (store.get("pushOn", false)) {
      body.append(el("p", "msg soft", t("This phone gets a notification when a property matching your alerts is listed.")));
      body.append(btnEl(t("Add another alert"), "btn", () => viewAlert()), btnEl(t("Turn off notifications"), "btn quiet", async () => { await pushUnsubscribe(); toast(t("Notifications turned off.")); viewSettings(); }));
    } else body.append(btnEl(t("Get notified about new properties"), "btn", () => viewAlert()));
  } else if (typeof isIOS === "function" && isIOS() && !isStandalone()) {
    body.append(el("span", "field-label", t("Notifications")), el("p", "msg soft", t("On iPhone, install the app first to get notifications.")));
  }
  if (typeof sb !== "undefined" && sb) body.append(btnEl(session ? t("My account") : t("Sign in (owners and tenants)"), "btn quiet", () => (session ? viewHome() : viewAuth("in"))));
  body.append(btnEl(t("Clear filters"), "btn quiet", () => { filters = emptyFilters(); store.set("filters", filters); refreshAll(); toast(t("Filters cleared.")); }));
  body.append(btnEl(t("About {app}", { app: CONFIG.appName }), "btn quiet", viewAbout));
}

/* ---- Speak instead of typing (Chrome on Android and desktop; Safari on iPhone) ---- */
const SpeechRec = typeof window !== "undefined" ? (window.SpeechRecognition || window.webkitSpeechRecognition) : null;
function withMic(field, target) {
  if (!SpeechRec) return field;
  const b = el("button", "mic"); b.type = "button";
  b.setAttribute("aria-label", t("Speak instead of typing")); b.title = t("Speak instead of typing");
  b.textContent = "🎤";
  let rec = null;
  b.addEventListener("click", () => {
    if (rec) { rec.stop(); return; }
    rec = new SpeechRec();
    rec.lang = LOCALE; rec.interimResults = false; rec.continuous = false;
    rec.onresult = e => {
      const said = Array.from(e.results).map(r => r[0].transcript).join(" ").trim();
      if (!said) return;
      target.value = (target.value ? target.value.replace(/\s*$/, " ") : "") + said;
      target.dispatchEvent(new Event("input"));
    };
    rec.onerror = () => toast(t("Could not hear you. Allow the microphone and try again."));
    rec.onend = () => { rec = null; b.classList.remove("on"); };
    try { rec.start(); b.classList.add("on"); toast(t("Listening... speak now.")); } catch (e) { rec = null; }
  });
  const w = el("div", "mic-wrap"); w.append(field, b);
  return w;
}

/* ---- Terms of use (English; have your advocate check them before launch) ---- */
function viewTerms() {
  const n = CONFIG.appName, phone = CONFIG.callNumber || CONFIG.whatsappNumber;
  const body = openPanel(t("Terms of use"));
  if (LANG !== "en") body.append(el("p", "msg soft", t("The terms are in English. Ask us if you would like them explained in Telugu or Hindi.")));
  const sec = (title, ...paras) => { const d = el("section", "about"); d.append(el("h3", "", title)); paras.forEach(p => d.append(el("p", "", p))); body.append(d); };
  sec("1. About us",
    n + " is a property listing and real estate agency service for Visakhapatnam and nearby areas." + (CONFIG.reraNumber ? " We are registered with AP RERA as a real estate agent, registration no. " + CONFIG.reraNumber + "." : ""),
    "By using the app or website you agree to these terms. If you do not agree, please do not use it.");
  sec("2. Listings",
    "Posting a property is free. You may post only a property you own or are authorised in writing to rent, lease or sell. The details, photos, price and documents you give must be true and current. Brokers may not post as owners.",
    "Every listing is checked before it appears, but the details come from the owner. " + n + " does not guarantee that a listing is accurate, available or free of legal problems. A \"Verified\" badge or \"Checked\" document means we have seen the originals; it is not a legal title opinion.",
    "We may edit, refuse or remove any listing, for example if it is false, out of date, duplicated or against the law. Listings leave the map if the owner does not confirm they are still available.");
  sec("3. Sales, BnB stays and our fee",
    "For houses and land for sale, and for BnB stays, enquiries come to " + n + " and we arrange site visits and introductions. The owner's contact details are not shared until the owner agrees.",
    "Our service fee (commission) for a sale or stay arranged through us is agreed in writing with the owner before we start, and with the buyer where applicable. Owners agree not to avoid our fee by dealing directly with a buyer or guest we introduced, for the period stated in that agreement.");
  sec("4. Rent and lease",
    "For rent and lease listings, the owner's name and phone number are shown so visitors can contact them directly. No fee is charged for this. Rent agreements, deposits and the condition of the property are between the owner and the tenant.");
  sec("5. Before you pay",
    "Always see the property and the original documents before you pay any advance or token amount. Do not pay anyone who asks for money before a site visit. " + n + " never asks for payment through the chat.",
    "Optional services (home loan help, advocate document check, rent agreement, packers and movers, tenant verification, valuation, NRI help) are given by us or by partners we introduce. Charges are told to you before you agree.");
  sec("6. Reviews and ratings",
    "Reviews of listings, and ratings between tenants and owners after a rental arranged through us, must be honest, about your own experience, and free of abuse, phone numbers and details of anyone's private life. We check them before they appear and may refuse or remove any of them. A person who is rated can reply, and can ask us to review a rating they believe is wrong.");
  sec("7. Things you must not do",
    "Post false, misleading or someone else's property; impersonate anyone; post abusive or unlawful content; collect other users' contact details for marketing; send spam or automated requests; or try to break or misuse the app. We may close the account of anyone who does.");
  sec("8. Chat assistant",
    "The chat is answered by an AI assistant. Its answers are for information only and may contain mistakes. Check important details with us and in the documents.");
  sec("9. Privacy",
    "How we use your information is explained under Privacy on the About page. By using the app you agree to that use.");
  sec("10. Liability",
    "The app is provided as it is. To the extent the law allows, " + n + " is not responsible for loss caused by a listing's details, by the conduct of owners, tenants, buyers or partners, or by the app being unavailable. Nothing in these terms limits rights you have under Indian consumer law.");
  sec("11. Changes and law",
    "We may update these terms; the version in the app applies. These terms are governed by the laws of India, and courts at Visakhapatnam have jurisdiction.");
  sec("12. Contact", "Questions or complaints: WhatsApp or call " + (phone || n) + ".");
  body.append(btnEl(t("Done"), "btn", closePanel));
}

/* ---- About, how it works, privacy ---- */
function viewAbout() {
  const n = CONFIG.appName;
  const body = openPanel(t("About {app}", { app: n }));
  const sec = (title, ...paras) => { const d = el("section", "about"); d.append(el("h3", "", title)); paras.forEach(p => d.append(el("p", "", p))); body.append(d); };
  body.append(el("p", "msg", t("{app} shows verified houses and lands on a satellite map, so you can see exactly where a property is before you visit.", { app: n })));
  sec(t("How it works"),
    t("Rent and lease: call or WhatsApp the owner directly. No fee for tenants or owners."),
    t("Houses and plots for sale, and BnB stays: WhatsApp or call {app}. We arrange the site visit, document check and registration.", { app: n }),
    t("Questions any time: tap \"Ask us\" and our assistant replies instantly."),
    t("Owners: posting is free. Every listing is checked by {app} before it appears on the map. Listings marked Verified have had their documents checked by us.", { app: n }),
    t("Listings stay fresh: owners confirm every few weeks that a property is still available, or it leaves the map."),
    t("Many listings have a video tour, so you can see the property before you travel for a visit."));
  const sv = el("section", "about services");
  sv.append(el("h3", "", t("Our services")));
  if (typeof sb !== "undefined" && sb) Object.keys(SERVICES).forEach(k => sv.append(serviceLink(t(SERVICES[k][0]), k, null)));
  sv.append(el("p", "msg soft", t("Site visits, price negotiation and registration support come with every sale through {app}.", { app: n })));
  body.append(sv);
  sec(t("Ratings between tenants and owners"),
    t("After a rental arranged through {app}, the tenant and the owner can rate each other with stars and short tags. Each rating is checked by {app} and appears only after both have rated, or 14 days later.", { app: n }),
    t("Owners' ratings are shown on their rent and lease listings. A tenant's ratings are private: only people the tenant sends their profile link to can see them. Anyone rated can reply, and can ask us to correct a rating that is wrong."));
  body.append(btnEl(t("Terms of use"), "btn quiet", viewTerms));
  sec(t("Privacy"),
    t("When you post a property we store your email address, the listing details and photos, and your name and phone number."),
    t("Your phone number is shown to visitors only for rent and lease listings. For sales and stays it is seen only by {app}.", { app: n }),
    t("Listings you save with the heart, your filters and your language are kept on your device only."),
    t("We count listing views, contact taps and searches as totals, to show owners how their listing is doing. We don't record who you are."),
    t("The chat is answered by an AI assistant (Claude, made by Anthropic), which sees your messages and the public listing details. If you leave your name and number in the chat, we save them to call you back. Please don't share bank or ID details in the chat."),
    t("The app asks for your location only to centre the map near you and to work out travel times. It is not saved. Place searches and routes are sent to free OpenStreetMap services to find the place and the road distance."),
    t("You can edit or delete your listings at any time from My listings. To delete your account, contact us."));
  if (CONFIG.reraNumber) sec(t("Registration"), t("{app} is a registered real estate agent with the Andhra Pradesh Real Estate Regulatory Authority (AP RERA). Registration No. {no}.", { app: n, no: CONFIG.reraNumber }));
  if (CONFIG.instagramUrl) {
    const d = el("section", "about"); d.append(el("h3", "", t("Video tours")));
    d.append(el("p", "", t("We post video tours of our listings on Instagram.")));
    const a = el("a", "btn", t("Follow us on Instagram")); a.href = CONFIG.instagramUrl; a.target = "_blank"; a.rel = "noopener";
    d.append(a); body.append(d);
  }
  sec(t("Please note"), t("Listing details are provided by owners. Always check the documents and see the property in person before you pay anything."));
  const btns = el("div", "btns");
  if (digits(CONFIG.whatsappNumber)) { const a = el("a", "btn wa", t("WhatsApp us")); a.href = waLink(CONFIG.whatsappNumber, "Hi " + n + ", "); a.target = "_blank"; a.rel = "noopener"; btns.append(a); }
  if (digits(CONFIG.callNumber)) { const a = el("a", "btn", t("Call us")); a.href = "tel:" + CONFIG.callNumber.replace(/[^\d+]/g, ""); btns.append(a); }
  if (btns.childNodes.length) body.append(btns);
}
