// Builds a simple web page for every live listing (p/<ID>.html), a list of all of them
// (p/index.html), sitemap.xml and robots.txt, so Google can find each property.
// Runs every few hours on GitHub (.github/workflows/listing-pages.yml). Uses only public
// data: the same listing details visitors see. Owners' phone numbers are never included.
//
// Run by hand: node scripts/build-pages.mjs   (LISTINGS_JSON=file.json uses a saved list instead)
import { readFileSync, writeFileSync, mkdirSync, readdirSync, unlinkSync, existsSync } from "node:fs";

const root = new URL("..", import.meta.url).pathname;
const html = readFileSync(root + "index.html", "utf8");
const pick = re => (html.match(re) || [])[1] || "";
const SITE = (process.env.SITE_URL || pick(/<meta property="og:url" content="([^"]+)"/) || "").replace(/\/?$/, "/");
const SB_URL = pick(/supabaseUrl:\s*"([^"]+)"/).replace(/\/$/, "");
const SB_KEY = pick(/supabaseKey:\s*"([^"]+)"/);
const APP = pick(/appName:\s*"([^"]+)"/) || "Lands n Lords";
if (!SITE.startsWith("https://")) throw new Error("Site address not found (og:url in index.html, or set SITE_URL).");

const DEAL = { rent: "for rent", sale: "for sale", lease: "for lease", bnb: "BnB stay", pg: "PG / hostel" };
const PG_FOR = { boys: "Boys PG", girls: "Girls PG", coliving: "Co-living PG" };
const SHARING = { single: "Single room", double: "2 sharing", triple: "3 sharing", four: "4+ sharing" };
const CAT = { house: "House", land: "Land" };
const KIND = { flat: "Apartment flat", house: "Independent house", villa: "Villa", portion: "Portion / floor", residential: "Residential plot", agricultural: "Agricultural land", commercial: "Commercial plot" };
const FACING = { east: "East", west: "West", north: "North", south: "South", ne: "North-east", nw: "North-west", se: "South-east", sw: "South-west" };
const UNITS = { sqyd: "sq yd", cent: "cents", gunta: "guntas", acre: "acres" };
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// Pages that search engines read never show phone numbers, emails or WhatsApp links, for any
// listing (rent and lease owners' numbers stay in the app only, where people contact them).
const CONTACT_RE = /(?:\+?\d[\d\s().-]{8,}\d)|(?:[\w.+-]+@[\w-]+(?:\.[\w-]+)+)|(?:wa\.me\/\S*)/gi;
const hide = (l, s) => String(s || "").replace(CONTACT_RE, m => (/@|wa\.me/i.test(m) || m.replace(/\D/g, "").length >= 10 ? "•••" : m));
const inr = n => "₹" + Math.round(n).toLocaleString("en-IN");
function price(l) {
  const v = Number(l.price_value), unit = (l.specs || {}).price_unit;
  if (!(v > 0)) return l.price || "Price on request";
  const short = v >= 1e7 ? "₹" + +(v / 1e7).toFixed(2) + " Crore" : v >= 1e5 ? "₹" + +(v / 1e5).toFixed(2) + " Lakh" : inr(v);
  if (l.deal === "rent") return inr(v) + " / month";
  if (l.deal === "bnb") return inr(v) + " / night";
  if (l.deal === "pg") return "from " + inr(v) + " / bed / month";
  if (l.deal === "lease") return unit === "month" ? inr(v) + " / month" : short + " lease";
  return short;
}
function facts(l) {
  const sp = l.specs || {}, out = [];
  if (l.deal === "pg") {
    if (PG_FOR[sp.pg_for]) out.push(PG_FOR[sp.pg_for]);
    const rooms = Object.keys(SHARING).filter(k => sp.rooms && Number(sp.rooms[k]) > 0);
    if (rooms.length) out.push(rooms.map(k => SHARING[k] + " " + inr(sp.rooms[k])).join(", "));
    if (sp.food && sp.food !== "none") out.push(sp.food === "veg" ? "Veg food" : "Veg and non-veg food");
    if (sp.ac === "yes" || sp.ac === "both") out.push("AC rooms");
    return out.join(" · ");
  }
  if (sp.project) out.push("New project" + (sp.builder ? " by " + sp.builder : ""));
  if (sp.bhk) out.push((sp.bhk >= 5 ? "5+" : sp.bhk) + " BHK");
  if (KIND[sp.kind]) out.push(KIND[sp.kind]);
  if (sp.sqft) out.push(Number(sp.sqft).toLocaleString("en-IN") + " sq ft");
  if (sp.size) out.push(sp.size + " " + (UNITS[sp.size_unit] || "sq yd"));
  if (FACING[sp.facing]) out.push(FACING[sp.facing] + " facing");
  return out.length ? out.join(" · ") : (l.details || "");
}
const label = l => l.deal === "pg" ? "PG / hostel" : (CAT[l.category] || "Property") + " " + (DEAL[l.deal] || "");
const page = (title, desc, canonical, image, body, jsonld) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(desc)}"><link rel="canonical" href="${esc(canonical)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="${esc(APP)}"><meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}"><meta property="og:url" content="${esc(canonical)}"><meta property="og:image" content="${esc(image)}">
<meta name="theme-color" content="#0d3b44"><link rel="icon" href="../icons/icon.svg">
${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, "\\u003c")}</script>` : ""}
<style>
:root{--ink:#12262a;--soft:#55696d;--line:#d5dfe0;--sea:#0d3b44;--gold:#f4b740}
body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:#f5f8f8}
header{background:var(--sea);color:#fff;padding:14px 16px}header a{color:#fff;text-decoration:none;font-weight:700}
main{max-width:760px;margin:0 auto;padding:16px}h1{font-size:24px;line-height:1.25;margin:8px 0}
.tag{display:inline-block;background:#e3eef0;border-radius:99px;padding:2px 10px;font-size:13px;font-weight:600;margin:0 6px 6px 0}
.price{font-size:26px;font-weight:800;margin:8px 0}.soft{color:var(--soft)}
.photos{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:8px;margin:12px 0}.photos img{width:100%;aspect-ratio:4/3;object-fit:cover;border-radius:10px}
.cta{display:inline-block;background:#128c4a;color:#fff;font-weight:700;text-decoration:none;padding:12px 18px;border-radius:12px;margin:14px 0}
ul.list{list-style:none;padding:0}ul.list li{background:#fff;border:1px solid var(--line);border-radius:12px;margin:8px 0}
ul.list a{display:block;padding:10px 14px;color:inherit;text-decoration:none}h2{font-size:19px;margin:22px 0 6px}
footer{max-width:760px;margin:0 auto;padding:16px;color:var(--soft);font-size:14px}footer a{color:var(--sea)}
</style></head><body><header><a href="../">${esc(APP)}</a></header><main>${body}</main>
<footer><a href="../">Open the ${esc(APP)} map</a> · <a href="./">All listings</a></footer></body></html>
`;

async function fetchListings() {
  if (process.env.LISTINGS_JSON) return JSON.parse(readFileSync(process.env.LISTINGS_JSON, "utf8"));
  const cols = ["public_id,category,deal,title,area,price,price_value,specs,details,description,photos,verified,created_at,updated_at,expires_at",
                "public_id,category,deal,title,area,price,details,description,photos,verified,created_at,updated_at"];
  for (const c of cols) {
    const res = await fetch(`${SB_URL}/rest/v1/listings?select=${c}&status=eq.active&order=created_at.desc&limit=2000`, { headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY } });
    if (res.ok) return res.json();
    if (res.status !== 400) throw new Error("Supabase answered " + res.status);
  }
  throw new Error("Could not read listings");
}

// Settings saved from the admin panel (only the Google verification code is used here).
async function fetchSettings() {
  if (process.env.SETTINGS_JSON) return JSON.parse(readFileSync(process.env.SETTINGS_JSON, "utf8"));
  if (process.env.LISTINGS_JSON) return {};
  try {
    const res = await fetch(`${SB_URL}/rest/v1/app_settings?select=key,value`, { headers: { apikey: SB_KEY, Authorization: "Bearer " + SB_KEY } });
    if (!res.ok) return {};
    return Object.fromEntries((await res.json()).map(r => [r.key, r.value]));
  } catch (e) { return {}; }
}
const settings = await fetchSettings();
// Google Search Console verification, pasted in Setup & settings: the whole <meta> tag, just its
// code (HTML tag method), or the file name google....html (HTML file method).
{
  const gv = String(settings.google_verification || "").trim();
  const file = (gv.match(/google[\w-]+\.html/) || [])[0];
  const code = (gv.match(/content=["']([^"']+)["']/) || [])[1] || (!file && /^[\w-]{10,120}$/.test(gv) ? gv : "");
  for (const f of readdirSync(root)) if (/^google[\w-]+\.html$/.test(f) && f !== file) unlinkSync(root + f);
  if (file) writeFileSync(root + file, "google-site-verification: " + file);
  let index = readFileSync(root + "index.html", "utf8");
  const tag = code && /^[\w-]{10,120}$/.test(code) ? `<meta name="google-site-verification" content="${code}">` : "";
  const had = /<meta name="google-site-verification" content="[^"]*">\n?/;
  const next = had.test(index) ? index.replace(had, tag ? tag + "\n" : "") : (tag ? index.replace(/(<meta charset="utf-8">\n?)/i, `$1${tag}\n`) : index);
  if (next !== index) writeFileSync(root + "index.html", next);
}

const listings = (await fetchListings())
  .filter(l => l.public_id && /^[A-Z]{2}-\d{3,6}$/.test(l.public_id) && (!l.expires_at || new Date(l.expires_at) > new Date()));
mkdirSync(root + "p", { recursive: true });
for (const f of readdirSync(root + "p")) if (f.endsWith(".html")) unlinkSync(root + "p/" + f);

// Dates only change when a listing does, so the site is not republished for nothing.
const newest = listings.map(l => (l.updated_at || l.created_at || "").slice(0, 10)).sort().pop() || "";
const urls = [{ loc: SITE, mod: newest }];
for (const l of listings) {
  const title = hide(l, l.title), area = hide(l, l.area), pr = price(l), fx = hide(l, facts(l));
  const desc = [label(l) + " in " + area, pr, fx, hide(l, l.description)].filter(Boolean).join(". ").slice(0, 300);
  const photos = (l.photos || []).filter(u => /^https:\/\//.test(u)).slice(0, 6);
  const url = SITE + "p/" + l.public_id + ".html";
  const sp = l.specs || {};
  const jsonld = {
    "@context": "https://schema.org", "@type": "RealEstateListing", name: title, url, description: desc,
    datePosted: (l.created_at || "").slice(0, 10) || undefined, image: photos.length ? photos : undefined,
    offers: Number(l.price_value) > 0 ? { "@type": "Offer", price: Number(l.price_value), priceCurrency: "INR",
      businessFunction: l.deal === "sale" ? "http://purl.org/goodrelations/v1#Sell" : "http://purl.org/goodrelations/v1#LeaseOut" } : undefined,
    contentLocation: { "@type": "Place", address: { "@type": "PostalAddress", addressLocality: area, addressRegion: "Andhra Pradesh", addressCountry: "IN" } }
  };
  const tags = [label(l), l.verified ? "✓ Verified" : "", sp.project ? "🏗 New project" : "", sp.rera ? "RERA " + sp.rera : ""].filter(Boolean);
  const body = `<p>${tags.map(x => `<span class="tag">${esc(x)}</span>`).join("")}<span class="tag">${esc(l.public_id)}</span></p>
<h1>${esc(title)}</h1><p class="soft">${esc(area)}</p><p class="price">${esc(pr)}</p>${fx ? `<p>${esc(fx)}</p>` : ""}
${photos.length ? `<div class="photos">${photos.map((u, i) => `<img src="${esc(u)}" alt="${esc(title)} photo ${i + 1}" loading="lazy">`).join("")}</div>` : ""}
${l.description ? `<p>${esc(hide(l, l.description))}</p>` : ""}
<a class="cta" href="../#${encodeURIComponent(l.public_id)}">See it on the map, with video, location and contact →</a>
<p class="soft">Listed on ${esc(APP)}${l.created_at ? " on " + new Date(l.created_at).toLocaleDateString("en-IN", { day: "numeric", month: "long", year: "numeric" }) : ""}. Always see the property and original documents before paying any advance.</p>`;
  writeFileSync(root + "p/" + l.public_id + ".html",
    page(`${title} – ${label(l)} in ${area} | ${APP}`, desc, url, photos[0] || SITE + "icons/og-image.jpg", body, jsonld));
  urls.push({ loc: url, mod: (l.updated_at || l.created_at || "").slice(0, 10) });
}

// All listings, grouped by type, with area names (helps searches like "plots for sale Bhogapuram").
const groups = [["house", "rent"], ["house", "pg"], ["house", "lease"], ["house", "sale"], ["house", "bnb"], ["land", "sale"], ["land", "lease"]];
let idx = `<h1>Houses and land in Visakhapatnam</h1><p class="soft">${listings.length} live listings on ${esc(APP)}, each checked before it appears.</p>`;
for (const [c, d] of groups) {
  const items = listings.filter(l => l.category === c && l.deal === d);
  if (!items.length) continue;
  const areas = [...new Set(items.map(l => hide(l, l.area).split(",")[0].trim()).filter(Boolean))].slice(0, 12);
  idx += `<h2>${esc((c === "house" ? (d === "bnb" ? "BnB stays" : d === "pg" ? "PGs and hostels" : "Houses " + DEAL[d]) : "Land " + DEAL[d]))} (${items.length})</h2>`;
  if (areas.length) idx += `<p class="soft">In ${esc(areas.join(", "))}</p>`;
  idx += `<ul class="list">${items.map(l => `<li><a href="${esc(l.public_id)}.html"><strong>${esc(hide(l, l.title))}</strong><br><span class="soft">${esc(hide(l, l.area))} · ${esc(price(l))}</span></a></li>`).join("")}</ul>`;
}
if (!listings.length) idx += `<p>No live listings right now. <a href="../">Open the map</a>.</p>`;
writeFileSync(root + "p/index.html", page(`Houses and land for rent and sale in Visakhapatnam | ${APP}`,
  `Verified houses for rent, sale and lease, PGs and hostels, plots and land for sale and lease, and BnB stays in Visakhapatnam. ${listings.length} live listings.`,
  SITE + "p/", SITE + "icons/og-image.jpg", idx, null));
urls.push({ loc: SITE + "p/", mod: newest });

writeFileSync(root + "sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(u => `  <url><loc>${esc(u.loc)}</loc>${u.mod ? `<lastmod>${u.mod}</lastmod>` : ""}</url>`).join("\n")}
</urlset>
`);
writeFileSync(root + "robots.txt", `User-agent: *\nAllow: /\nSitemap: ${SITE}sitemap.xml\n`);
console.log(`Built ${listings.length} listing pages, p/index.html, sitemap.xml (${urls.length} addresses) for ${SITE}`);
