/* Owner accounts, posting, my listings, alerts and site visits (Supabase). */
let sb = null, session = null, isAdmin = false, pickMode = null, draftMarker = null;
const newDraft = () => ({ id: null, publicId: "", wasStatus: "", photos: [], removed: [], videoFile: null, videoUrl: "", youtube: "", nudged: false,
  category: "house", deal: "rent", title: "", area: "", priceValue: "", specs: {}, description: "", ownerName: "", ownerPhone: "", lat: null, lng: null, files: [],
  boundary: null, surveyNo: "", layoutNo: "" });
let draft = newDraft();
let afterAuth = null, myProfile = null;
/* Business details saved in Setup & settings override the defaults in index.html. */
const SETTING_MAP = { whatsapp_number: "whatsappNumber", call_number: "callNumber", rera_number: "reraNumber", instagram_url: "instagramUrl", featured_price: "featuredPrice", phone_otp: "phoneOtp" };
function applySettings(obj) {
  Object.entries(SETTING_MAP).forEach(([k, c]) => { if (obj && k in obj && obj[k] !== null) CONFIG[c] = obj[k]; });
}
applySettings(store.get("settings", {}));
let settingsReady = Promise.resolve();
async function loadAppSettings() {
  if (!sb) return {};
  try {
    const { data, error } = await sb.from("app_settings").select("key,value");
    if (error || !data) return {};
    const obj = Object.fromEntries(data.map(r => [r.key, r.value]));
    const pub = Object.fromEntries(Object.keys(SETTING_MAP).filter(k => k in obj).map(k => [k, obj[k]]));
    store.set("settings", pub); applySettings(pub);
    return obj;
  } catch (e) { return {}; }
}
/* Your share code and ratings (for the tenant profile link). */
async function loadMyProfile() {
  if (!sb || !session) { myProfile = null; return; }
  try { const r = await sb.rpc("my_profile"); myProfile = r.error ? null : r.data; } catch (e) { myProfile = null; }
  const pending = store.get("pendingRate", "");
  if (pending && myProfile) { store.set("pendingRate", ""); claimRental(pending); }
}
const STATUS_TEXT = { pending: "Waiting for approval", active: "Live on the map", rejected: "Not approved", closed: "Closed", expired: "Expired" };
const CLOSED_TEXT = { sold: "Sold", rented: "Rented", leased: "Leased", booked: "Booked", withdrawn: "Withdrawn" };
const CLOSE_LABEL = { rent: "Mark as rented", sale: "Mark as sold", lease: "Mark as leased", bnb: "Stop listing", pg: "Stop listing" };

/* Columns visitors may read. The real location of sale and BnB listings is in
   hidden columns; owners and admins get it through exact_locations(). */
const BASE_COLS = "id,public_id,owner_id,category,deal,title,area,lat,lng,price,details,description,video,photos,status,review_note,verified,reel,created_at";
const LISTING_COLS = BASE_COLS + ",price_value,specs,expires_at,closed_reason,closed_at";
const COL_SETS = [LISTING_COLS + ",featured_until,boundary_shape,boundary_map,docs_verified", LISTING_COLS + ",featured_until", LISTING_COLS, BASE_COLS];
/* Run a listings query with all columns; if the database is older than this app
   (supabase/schema.sql not re-run yet), run it again with the older columns. */
async function listingsQuery(build, extra) {
  let res;
  for (let i = 0; i < COL_SETS.length; i++) {
    res = await build(sb.from("listings").select(COL_SETS[i] + (extra || "")), i === COL_SETS.length - 1);
    if (!(res.error && /price_value|specs|expires_at|closed_|featured|boundary|docs_verified|column/i.test(res.error.message || ""))) return res;
  }
  return res;
}
const rowToListing = (r, c) => {
  const direct = isDirect(r); c = c || {};
  return {
    id: r.public_id, uid: r.id, category: r.category, deal: r.deal, title: r.title, area: r.area,
    lat: r.lat, lng: r.lng, price: r.price || "", details: r.details || "", description: r.description || "",
    video: r.video || "", photos: (r.photos || []).filter(u => /^https:\/\//.test(u)), listed: r.created_at || "",
    verified: !!r.verified, reel: r.reel || "", specs: r.specs || {}, priceValue: r.price_value ? Number(r.price_value) : null,
    expiresAt: r.expires_at || null, status: r.status, featuredUntil: r.featured_until || null,
    boundaryShape: Array.isArray(r.boundary_shape) && r.boundary_shape.length >= 3 ? r.boundary_shape : null,
    boundaryMap: Array.isArray(r.boundary_map) && r.boundary_map.length >= 3 ? r.boundary_map : null,
    docsVerified: r.docs_verified || [],
    ownerName: direct ? (c.owner_name || "") : "", ownerPhone: direct ? (c.owner_phone || "") : ""
  };
};
async function exactLocations(ids) {
  const out = new Map();
  if (!sb || !ids.length) return out;
  try {
    const { data } = await sb.rpc("exact_locations", { ids });
    (data || []).forEach(r => out.set(r.id, [r.lat, r.lng]));
  } catch (e) { /* older database: fall back to the map pin */ }
  return out;
}
async function loadFromSupabase() {
  const a = await listingsQuery(q => q.eq("status", "active"));
  if (a.error) throw a.error;
  const rows = (a.data || []).filter(r => CATS[r.category] && CATS[r.category].deals.includes(r.deal) && isFinite(r.lat) && isFinite(r.lng));
  // Ask only for the phone numbers visitors are meant to see. The database rules
  // (supabase/schema.sql) enforce the same thing, so other numbers never leave the server.
  const directIds = rows.filter(isDirect).map(r => r.id);
  let contactRows = [];
  if (directIds.length) {
    const b = await sb.from("listing_contacts").select("listing_id,owner_name,owner_phone").in("listing_id", directIds);
    contactRows = b.data || [];
  }
  const contacts = new Map(contactRows.map(c => [c.listing_id, c]));
  // BnB: occupied periods from now on (for "Occupied until" and the calendar).
  const bnbIds = rows.filter(r => r.deal === "bnb").map(r => r.id);
  const blocks = new Map();
  if (bnbIds.length) {
    const bl = await sb.from("bnb_blocks").select("listing_id,starts_at,ends_at").in("listing_id", bnbIds).gt("ends_at", new Date().toISOString()).order("starts_at");
    (bl.data || []).forEach(b => { if (!blocks.has(b.listing_id)) blocks.set(b.listing_id, []); blocks.get(b.listing_id).push(b); });
  }
  // Approved reviews: average stars and count per listing.
  const ratings = new Map();
  if (rows.length) {
    const rv = await sb.from("reviews").select("listing_id,rating").eq("status", "approved").in("listing_id", rows.map(r => r.id));
    (rv.data || []).forEach(x => { const o = ratings.get(x.listing_id) || { sum: 0, n: 0 }; o.sum += x.rating; o.n++; ratings.set(x.listing_id, o); });
  }
  // Owners' ratings from tenants (rent and lease listings).
  const ownerRatings = new Map();
  if (directIds.length) { try { const os = await sb.rpc("owner_rating_summaries", { ids: directIds }); (os.data || []).forEach(x => ownerRatings.set(x.listing_id, x.summary)); } catch (e) {} }
  // Owners who confirmed their phone number with a code.
  let phoneOk = new Set();
  if (rows.length) { try { const pv = await sb.rpc("owner_phone_verified", { ids: rows.map(r => r.id) }); phoneOk = new Set((pv.data || []).map(x => x.id)); } catch (e) {} }
  return rows.map(r => {
    const g = ratings.get(r.id);
    return Object.assign(rowToListing(r, contacts.get(r.id)), { blocks: blocks.get(r.id) || [], rating: g ? { avg: g.sum / g.n, n: g.n } : null, ownerVerified: phoneOk.has(r.id), ownerRating: ownerRatings.get(r.id) || null });
  });
}
async function reloadListings() {
  listings = await loadListings(true);
  renderChips(); renderPins();
}

function initSupabase() {
  if (!CONFIG.supabaseUrl || !CONFIG.supabaseKey || typeof window.supabase === "undefined") return;
  sb = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey);
  settingsReady = loadAppSettings();
  $("postBtn").hidden = false;
  sb.auth.getSession().then(({ data }) => { session = data.session; return refreshAdmin(); }).then(() => { updateFab(); remindExpiring(); loadMyProfile(); }).catch(() => {});
  sb.auth.onAuthStateChange((event, s) => {
    session = s;
    // Opened from a "reset password" email: ask for the new password straight away.
    if (event === "PASSWORD_RECOVERY") setTimeout(viewNewPassword, 0);
    setTimeout(() => { refreshAdmin().then(updateFab).catch(() => {}); if (event === "SIGNED_OUT") myProfile = null; }, 0);
  });
}
async function refreshAdmin() {
  isAdmin = false;
  if (!sb || !session) return;
  const { data } = await sb.from("admins").select("user_id").eq("user_id", session.user.id).maybeSingle();
  isAdmin = !!data;
}
let fabSeq = 0;
function updateFab() {
  const b = $("postBtn");
  const seq = ++fabSeq;
  b.textContent = session ? t("My account") : t("+ Post property");
  if (session && isAdmin && sb) {
    // Admin: show how many things are waiting (listings to review + new enquiries).
    Promise.all([
      sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending"),
      sb.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new"),
      sb.from("reviews").select("id", { count: "exact", head: true }).eq("status", "pending"),
      sb.from("person_ratings").select("id", { count: "exact", head: true }).eq("status", "pending")
    ]).then(([a, e, rv, pp]) => {
      const n = (a.count || 0) + (e.count || 0) + ((rv && rv.count) || 0) + ((pp && pp.count) || 0);
      if (seq !== fabSeq || pickMode) return; // a newer update is on its way
      b.querySelectorAll(".fab-count").forEach(x => x.remove());
      if (n) { const d = el("span", "fab-count", String(n)); d.setAttribute("aria-label", t("{n} waiting", { n })); b.append(d); }
    }).catch(() => {});
  }
}
/* Owners: once per visit, a reminder when a listing is about to leave the map. */
async function remindExpiring() {
  if (!session || !sb) return;
  try { if (sessionStorage.getItem("landsnlords.reminded")) return; sessionStorage.setItem("landsnlords.reminded", "1"); } catch (e) {}
  const soon = new Date(Date.now() + 3 * DAY).toISOString();
  const { data, error } = await sb.from("listings").select("id").eq("owner_id", session.user.id).eq("status", "active").lt("expires_at", soon);
  if (!error && data && data.length) toast(t("{n} of your listings need confirming. Open My account > My listings.", { n: data.length }));
}

/* ---- sign in ---- */
function friendlyAuthError(m) {
  m = String(m || "");
  if (/rate limit/i.test(m)) return t("Too many emails were sent. Please try again in an hour.");
  if (/already registered|already exists/i.test(m)) return t("This email already has an account. Tap \"I already have an account\" and sign in.");
  if (/invalid login/i.test(m)) return t("Wrong email or password.");
  if (/email not confirmed/i.test(m)) return t("Please confirm your email first. Check your inbox (and spam folder) for the link.");
  if (/failed to fetch|network|load failed/i.test(m)) return t("Could not reach the server. Check your internet connection and try again.");
  if (/posted many listings/i.test(m)) return t("You have posted many listings today. Please try again tomorrow or contact us.");
  if (/too many/i.test(m)) return t("Too many requests today. Please WhatsApp or call us.");
  return m || t("Something went wrong. Please try again.");
}
const validEmail = s => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(s).trim());

function viewAuth(mode, intro) {
  const up = mode === "up";
  const body = openPanel(up ? t("Create account") : t("Sign in"));
  body.append(el("p", "msg soft", intro || (up ? t("Create an account to post your property (free) or to rate a rental. Owners and tenants use the same account.") : t("Sign in to post and manage your listings, or to see your ratings."))));
  const email = inp("input", { type: "email", id: "authEmail", autocomplete: "email", inputMode: "email" });
  const pass = inp("input", { type: "password", id: "authPass", autocomplete: up ? "new-password" : "current-password" });
  const msg = el("p", "msg");
  msg.setAttribute("role", "alert");
  const go = btnEl(up ? t("Create account") : t("Sign in"), "btn wa", async () => {
    say(msg, "", "");
    if (!validEmail(email.value) || pass.value.length < 6) { say(msg, "err", t("Enter your email and a password of at least 6 characters.")); return; }
    go.disabled = true; go.textContent = up ? t("Creating account...") : t("Signing in...");
    const creds = { email: email.value.trim(), password: pass.value };
    let res;
    try { res = up ? await sb.auth.signUp(creds) : await sb.auth.signInWithPassword(creds); }
    catch (e) { res = { error: { message: "network" } }; }
    go.disabled = false; go.textContent = up ? t("Create account") : t("Sign in");
    if (res.error) { say(msg, "err", friendlyAuthError(res.error.message)); return; }
    if (!res.data.session) { say(msg, "ok", t("Check your email to confirm your account, then sign in.")); return; }
    session = res.data.session;
    const pendingRate = store.get("pendingRate", ""); store.set("pendingRate", "");
    await refreshAdmin(); updateFab(); await loadMyProfile();
    if (pendingRate) { afterAuth = null; claimRental(pendingRate); return; }
    if (afterAuth) { const f = afterAuth; afterAuth = null; f(); } else viewHome();
  });
  const form = el("form", "stack");
  form.addEventListener("submit", e => { e.preventDefault(); go.click(); });
  form.append(fieldOf(t("Email"), email), fieldOf(t("Password"), pass), msg, go);
  if (up) { const tl = btnEl(t("By creating an account you agree to the Terms of use."), "linkish service-link small-note", viewTerms); form.append(tl); }
  body.append(form);
  if (!up) body.append(btnEl(t("Forgot password?"), "btn quiet", () => viewForgot(email.value)));
  body.append(btnEl(up ? t("I already have an account") : t("Create a new account"), "btn quiet", () => viewAuth(up ? "in" : "up", intro)));
  setTimeout(() => email.focus(), 50);
}
function viewForgot(prefill) {
  const body = openPanel(t("Reset password"));
  body.append(el("p", "msg soft", t("Enter the email you signed up with. We will send you a link to choose a new password.")));
  const email = inp("input", { type: "email", autocomplete: "email", inputMode: "email", value: prefill || "" });
  const msg = el("p", "msg");
  msg.setAttribute("role", "alert");
  const go = btnEl(t("Send reset link"), "btn wa", async () => {
    if (!validEmail(email.value)) { say(msg, "err", t("Enter a valid email address.")); return; }
    go.disabled = true; say(msg, "soft", t("Sending..."));
    let res;
    try { res = await sb.auth.resetPasswordForEmail(email.value.trim(), { redirectTo: location.origin + location.pathname }); }
    catch (e) { res = { error: { message: "network" } }; }
    go.disabled = false;
    if (res.error) { say(msg, "err", friendlyAuthError(res.error.message)); return; }
    say(msg, "ok", t("If an account exists for this email, a reset link is on its way. Open it on this device."));
  });
  body.append(fieldOf(t("Email"), email), msg, go, btnEl(t("Back to sign in"), "btn quiet", () => viewAuth("in")));
}
function viewNewPassword() {
  const body = openPanel(t("Choose a new password"));
  const pass = inp("input", { type: "password", autocomplete: "new-password" });
  const pass2 = inp("input", { type: "password", autocomplete: "new-password" });
  const msg = el("p", "msg");
  msg.setAttribute("role", "alert");
  const go = btnEl(t("Save new password"), "btn wa", async () => {
    if (pass.value.length < 6) { say(msg, "err", t("Use at least 6 characters.")); return; }
    if (pass.value !== pass2.value) { say(msg, "err", t("The two passwords do not match.")); return; }
    go.disabled = true;
    let res;
    try { res = await sb.auth.updateUser({ password: pass.value }); }
    catch (e) { res = { error: { message: "network" } }; }
    go.disabled = false;
    if (res.error) { say(msg, "err", friendlyAuthError(res.error.message)); return; }
    toast(t("Password changed.")); viewHome();
  });
  body.append(fieldOf(t("New password"), pass), fieldOf(t("Repeat new password"), pass2), msg, go);
}

/* ---- account home ---- */
function viewHome() {
  if (!session) { viewAuth("in"); return; }
  const body = openPanel(t("My account"));
  body.append(el("p", "msg soft", t("Signed in as {email}", { email: session.user.email })));
  const due = el("p", "note"); due.hidden = true; body.append(due);
  body.append(btnEl(t("Post a property"), "btn wa", startPost));
  const mine = btnEl(t("My listings"), "btn", viewMine);
  const rt = btnEl(t("Ratings: tenants and owners"), "btn", viewMyRatings);
  body.append(mine, rt, serviceLink(t("Not sure what price to ask? Get a valuation"), "valuation", null));
  const soon = new Date(Date.now() + 3 * DAY).toISOString();
  sb.from("listings").select("id").eq("owner_id", session.user.id).eq("status", "active").lt("expires_at", soon)
    .then(({ data, error }) => { if (!error && data && data.length) { due.textContent = t("{n} of your listings need confirming: tap \"Still available\" in My listings, or they leave the map.", { n: data.length }); due.hidden = false; } });
  if (isAdmin) {
    const su = btnEl(t("Setup & settings"), "btn wa", viewSetup);
    body.append(su);
    setupStatus().then(st => { if (st && st.todo) su.textContent = t("Setup & settings ({n} to do)", { n: st.todo }); }).catch(() => {});
    body.append(btnEl(t("Post for an owner"), "btn", () => { draft = newDraft(); draft.forOwner = true; clearDraftMarker(); viewPost(); }));
    const b = btnEl(t("Review listings"), "btn", () => viewAdmin("pending"));
    const e = btnEl(t("Enquiries"), "btn", () => viewEnquiries("new"));
    const rv = btnEl(t("Reviews"), "btn", () => viewReviews("pending"));
    const d = btnEl(t("Dashboard"), "btn", () => viewDashboard(30));
    body.append(b, e, rv, d);
    Promise.all([sb.from("reviews").select("id", { count: "exact", head: true }).eq("status", "pending"), sb.from("person_ratings").select("id", { count: "exact", head: true }).eq("status", "pending")])
      .then(([a, b]) => { const n = (a.count || 0) + ((b && b.count) || 0); if (n) rv.textContent = t("Reviews ({n} to check)", { n }); });
    sb.from("listings").select("id", { count: "exact", head: true }).eq("status", "pending")
      .then(({ count }) => { if (count) b.textContent = t("Review listings ({n} waiting)", { n: count }); });
    sb.from("enquiries").select("id", { count: "exact", head: true }).eq("status", "new")
      .then(({ count }) => { if (count) e.textContent = t("Enquiries ({n} new)", { n: count }); });
  }
  body.append(btnEl(t("Settings"), "btn quiet", viewSettings));
  body.append(btnEl(t("Sign out"), "btn quiet", async () => {
    await sb.auth.signOut(); session = null; isAdmin = false; updateFab(); closePanel(); toast(t("Signed out."));
  }));
}

/* ---- photos and videos ---- */
const MAX_PHOTOS = 4;
/* Phone photos are often 4-10 MB. Resize to 1600 px JPEG before upload: faster for
   owners on mobile data and for visitors. Falls back to the original file. */
async function shrinkPhoto(file) {
  try {
    if (typeof createImageBitmap !== "function") return file;
    const bmp = await createImageBitmap(file);
    const s = Math.min(1, 1600 / Math.max(bmp.width, bmp.height));
    if (s === 1 && file.size < 900 * 1024 && /jpeg|webp/.test(file.type)) return file;
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", 0.82));
    return blob && blob.size < file.size ? new File([blob], "photo.jpg", { type: "image/jpeg" }) : file;
  } catch (e) { return file; }
}
function storageRef(url) {
  const m = String(url || "").match(/\/object\/public\/(photos|videos)\/([^?#]+)/);
  return m ? { bucket: m[1], path: decodeURIComponent(m[2]) } : null;
}
/* Delete uploaded photos or videos (best effort; used when they are replaced or the listing is deleted). */
async function removeFiles(urls) {
  if (!sb) return;
  const byBucket = {};
  (urls || []).map(storageRef).filter(Boolean).forEach(r => { (byBucket[r.bucket] = byBucket[r.bucket] || []).push(r.path); });
  for (const b of Object.keys(byBucket)) { try { await sb.storage.from(b).remove(byBucket[b]); } catch (e) { /* best effort */ } }
}
const MAX_VIDEO_MB = 50, MAX_VIDEO_SECONDS = 90;
const VIDEO_EXT = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm", "video/3gpp": "3gp", "video/x-m4v": "m4v" };
function waVideoButton(label, l) {
  return waButton(label, CONFIG.whatsappNumber, () => "Hi " + CONFIG.appName + ", here is the video tour for my listing" +
    (l && l.id ? " " + l.id : "") + (l && l.title ? ": " + l.title + (l.area ? ", " + l.area : "") : "") + ". (Attach the video below.)");
}
function videoDuration(file) {
  return new Promise(resolve => {
    const v = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = d => { URL.revokeObjectURL(url); resolve(d); };
    const tm = setTimeout(() => done(null), 6000);
    v.preload = "metadata"; v.muted = true;
    v.onloadedmetadata = () => { clearTimeout(tm); done(isFinite(v.duration) ? v.duration : null); };
    v.onerror = () => { clearTimeout(tm); done(null); };
    v.src = url;
  });
}
/* Upload with a progress callback (videos are large; owners should see it moving). */
async function uploadWithProgress(bucket, path, file, onProgress) {
  const { data } = await sb.auth.getSession();
  const token = data && data.session ? data.session.access_token : "";
  return new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open("POST", CONFIG.supabaseUrl.replace(/\/$/, "") + "/storage/v1/object/" + bucket + "/" + path);
    x.setRequestHeader("Authorization", "Bearer " + token);
    x.setRequestHeader("apikey", CONFIG.supabaseKey);
    x.setRequestHeader("x-upsert", "false");
    x.setRequestHeader("cache-control", "max-age=31536000");
    x.setRequestHeader("Content-Type", file.type || "video/mp4");
    x.upload.onprogress = e => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    x.onload = () => {
      if (x.status >= 200 && x.status < 300) resolve(CONFIG.supabaseUrl.replace(/\/$/, "") + "/storage/v1/object/public/" + bucket + "/" + path);
      else {
        let m = "Upload failed (" + x.status + ").";
        try { const j = JSON.parse(x.responseText); if (j.message) m = j.message; } catch (e) {}
        if (x.status === 413 || /size/i.test(m)) m = t("The video is too large. Please keep it under {mb} MB.", { mb: MAX_VIDEO_MB });
        reject(new Error(m));
      }
    };
    x.onerror = () => reject(new Error("network"));
    x.send(file);
  });
}
function thumb(src, onRemove) {
  const w = el("div", "thumb");
  const im = el("img"); im.src = src; im.alt = t("Photo");
  if (src.startsWith("blob:")) im.addEventListener("load", () => URL.revokeObjectURL(src), { once: true });
  const x = btnEl("×", "thumb-x", onRemove); x.setAttribute("aria-label", t("Remove photo"));
  w.append(im, x);
  return w;
}

/* ---- post or edit a property ---- */
function showDraftMarker() {
  if (!map || draft.lat == null) return;
  const p = [draft.lat, draft.lng];
  if (draftMarker) draftMarker.setLatLng(p);
  else draftMarker = L.circleMarker(p, { radius: 9, color: "#fff", weight: 3, fillColor: "#ff7a00", fillOpacity: 1, interactive: false }).addTo(map);
}
function clearDraftMarker() { if (draftMarker) { draftMarker.remove(); draftMarker = null; } }
function startPost() {
  if (draft.id) { draft = newDraft(); clearDraftMarker(); }
  viewPost();
}
async function editListing(uid) {
  const body = openPanel(t("Edit listing"));
  body.append(el("p", "msg soft", t("Loading...")));
  const contactQ = cols => sb.from("listing_contacts").select(cols).eq("listing_id", uid).maybeSingle();
  const [a, b, bd] = await Promise.all([
    listingsQuery(q => q.eq("id", uid).single()),
    contactQ("owner_name,owner_phone,survey_no,layout_no").then(r => r.error ? contactQ("owner_name,owner_phone") : r),
    sb.rpc("my_boundary", { lid: uid }).then(r => r, () => ({ data: null }))
  ]);
  if (a.error || !a.data) {
    body.textContent = "";
    body.append(el("p", "msg err", t("Could not open this listing. Please try again.")), btnEl(t("Back"), "btn quiet", viewMine));
    return;
  }
  const r = a.data, c = b.data || {};
  const exact = (await exactLocations([r.id])).get(r.id) || [r.lat, r.lng];
  const sp = Object.assign({}, r.specs || {});
  if (!r.specs && r.details) sp.extra = String(r.details).slice(0, 60);
  draft = Object.assign(newDraft(), {
    id: r.id, publicId: r.public_id, wasStatus: r.status,
    category: r.category, deal: r.deal, title: r.title || "", area: r.area || "",
    priceValue: r.price_value ? String(r.price_value) : "", specs: sp, description: r.description || "",
    videoUrl: isUploadedVideo(r.video) ? r.video : "", youtube: isUploadedVideo(r.video) ? "" : (r.video || ""),
    ownerName: c.owner_name || "", ownerPhone: c.owner_phone || "", surveyNo: c.survey_no || "", layoutNo: c.layout_no || "",
    boundary: bd && Array.isArray(bd.data) && bd.data.length >= 3 ? bd.data : null,
    lat: exact[0], lng: exact[1], photos: (r.photos || []).slice()
  });
  clearDraftMarker(); showDraftMarker();
  viewPost();
}
const optionsOf = (sel, obj, first) => {
  sel.textContent = "";
  if (first) sel.append(Object.assign(el("option", "", first), { value: "" }));
  Object.entries(obj).forEach(([k, v]) => sel.append(Object.assign(el("option", "", t(v)), { value: k })));
};
/* The detail fields change with the property type and the deal. */
function renderSpecFields(box) {
  box.textContent = "";
  const sp = draft.specs;
  const select = (key, obj, label, first) => {
    const s = inp("select", { id: "f_" + key });
    optionsOf(s, obj, first || t("Choose"));
    s.value = sp[key] != null ? String(sp[key]) : "";
    s.addEventListener("change", () => { sp[key] = s.value === "" ? undefined : (isNaN(Number(s.value)) ? s.value : Number(s.value)); });
    return fieldOf(label, s);
  };
  const number = (key, label, ph) => {
    const n = inp("input", { id: "f_" + key, type: "text", inputMode: "decimal", value: sp[key] || "", placeholder: ph || "" });
    n.addEventListener("input", () => { const v = num(n.value); sp[key] = v == null ? undefined : v; });
    return fieldOf(label, n);
  };
  const two = (a, b) => { const r = el("div", "two"); r.append(a, b); return r; };
  if (draft.category === "house" && draft.deal === "pg") {
    // PG / hostel: who for, price per bed for each room type, beds free, food, facilities.
    box.append(two(select("pg_for", PG_FOR, t("PG for")), number("beds_free", t("Beds free now"), "4")));
    sp.rooms = sp.rooms || {};
    const rg = el("div", "two");
    Object.entries(SHARING).forEach(([k, v]) => {
      const n = inp("input", { id: "f_room_" + k, inputMode: "numeric", value: sp.rooms[k] || "", placeholder: "₹" });
      n.addEventListener("input", () => { n.value = n.value.replace(/[^\d]/g, ""); const x = num(n.value); if (x) sp.rooms[k] = x; else delete sp.rooms[k]; });
      rg.append(fieldOf(t(v), n));
    });
    box.append(el("span", "field-label", t("Price per bed per month (fill the room types you have)")), rg);
    box.append(two(select("food", PG_FOOD, t("Food")), select("ac", PG_AC, t("Rooms"))));
    const ticks = (key, obj, label) => {
      const have = new Set(sp[key] || []);
      const g = el("div", "pills");
      Object.entries(obj).forEach(([k, v]) => {
        const b = btnEl(t(v), "pill-opt", () => { if (have.has(k)) have.delete(k); else have.add(k); b.setAttribute("aria-pressed", String(have.has(k))); sp[key] = Object.keys(obj).filter(x => have.has(x)); if (!sp[key].length) delete sp[key]; });
        b.setAttribute("aria-pressed", String(have.has(k))); g.append(b);
      });
      const w = el("div", "fgroup"); w.append(el("span", "field-label", label), g); return w;
    };
    box.append(ticks("meals", MEALS, t("Meals included")), ticks("facilities", PG_FACILITIES, t("Facilities")));
    const txt = (key, label, ph) => { const n = inp("input", { id: "f_" + key, maxLength: 30, value: sp[key] || "", placeholder: ph }); n.addEventListener("input", () => { sp[key] = n.value.trim() || undefined; }); return fieldOf(label, n); };
    box.append(two(txt("gate", t("Gate closes at"), t("e.g. 10:30 PM")), number("deposit", t("Deposit (₹)"), "10000")), txt("notice", t("Notice period"), t("e.g. 1 month")));
  } else if (draft.category === "house") {
    box.append(two(select("kind", HOUSE_KINDS, t("House type")), select("bhk", Object.fromEntries(BHKS.map(b => [b, b >= 5 ? "5+ BHK" : b + " BHK"])), t("Bedrooms (BHK)"))));
    box.append(two(number("sqft", t("Built-up size (sq ft)"), "1050"), select("facing", FACING, t("Facing"))));
    if (draft.deal !== "sale") box.append(select("furnishing", FURNISHING, t("Furnishing")));
    if (draft.deal === "rent") box.append(select("tenants", TENANTS, t("Tenants preferred")));
    if (draft.deal === "bnb") box.append(number("guests", t("Guests it sleeps"), "3"));
  } else {
    const unit = inp("select", { id: "f_size_unit" });
    optionsOf(unit, LAND_UNITS);
    unit.value = sp.size_unit || "sqyd";
    unit.addEventListener("change", () => { sp.size_unit = unit.value; });
    sp.size_unit = unit.value;
    box.append(select("kind", LAND_KINDS, t("Land type")));
    box.append(two(number("size", t("Land size"), "200"), fieldOf(t("Unit"), unit)));
    box.append(two(select("facing", FACING, t("Facing")), select("approval", APPROVAL, t("Approval"))));
  }
  // Builder projects (new construction, house for sale).
  if (draft.category === "house" && draft.deal === "sale") {
    const pj = inp("input", { type: "checkbox", id: "f_project", checked: !!sp.project });
    const pjRow = el("label", "check"); pjRow.append(pj, document.createTextNode(" " + t("This is a new project by a builder")));
    const pjBox = el("div", "stack");
    const text = (key, label, ph, max) => {
      const n = inp("input", { id: "f_" + key, maxLength: max || 60, value: sp[key] || "", placeholder: ph || "" });
      n.addEventListener("input", () => { sp[key] = n.value.trim() || undefined; });
      return fieldOf(label, n);
    };
    const poss = inp("select", { id: "f_possession" });
    const months = { ready: t("Ready to move") };
    for (let i = 3; i <= 48; i += 3) { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + i); months[d.toISOString().slice(0, 7)] = d.toLocaleDateString(LOCALE, { month: "short", year: "numeric" }); }
    poss.textContent = ""; poss.append(Object.assign(el("option", "", t("Choose")), { value: "" }));
    Object.entries(months).forEach(([k, v]) => poss.append(Object.assign(el("option", "", v), { value: k })));
    if (sp.possession && !months[sp.possession]) poss.append(Object.assign(el("option", "", sp.possession), { value: sp.possession }));
    poss.value = sp.possession || "";
    poss.addEventListener("change", () => { sp.possession = poss.value || undefined; });
    const r1 = el("div", "two"); r1.append(text("builder", t("Builder / developer"), t("e.g. Sri Sai Constructions")), text("rera", t("RERA project number"), "P02400012345", 40));
    const r2 = el("div", "two"); r2.append(fieldOf(t("Possession"), poss), text("units", t("Units available"), t("e.g. 2 & 3 BHK, 1,150–1,650 sq ft"), 80));
    pjBox.append(r1, r2, el("p", "msg soft", t("Add floor plans and the brochure page as photos below.")));
    const showPj = () => { pjBox.hidden = !pj.checked; };
    pj.addEventListener("change", () => { if (pj.checked) sp.project = true; else { delete sp.project; } showPj(); });
    showPj();
    box.append(pjRow, pjBox);
  }
  const extra = inp("input", { id: "f_extra", maxLength: 60, value: sp.extra || "", placeholder: draft.category === "house" ? t("e.g. 2nd floor, lift, car parking") : t("e.g. 40 ft road, corner plot") });
  extra.addEventListener("input", () => { sp.extra = extra.value || undefined; });
  box.append(fieldOf(t("Other details (optional)"), extra));
  // Documents the owner has (buyers see the list, never the documents).
  const dl = docsFor(draft);
  if (dl.length) {
    const have = new Set(sp.docs || []);
    const grid = el("div", "doc-pick");
    dl.forEach(k => {
      const c = inp("input", { type: "checkbox", checked: have.has(k) });
      c.addEventListener("change", () => { if (c.checked) have.add(k); else have.delete(k); sp.docs = dl.filter(x => have.has(x)); if (!sp.docs.length) delete sp.docs; });
      const lab = el("label", "check"); lab.append(c, document.createTextNode(" " + t(DOCS[k]))); grid.append(lab);
    });
    box.append(el("span", "field-label", t("Documents you have")), grid,
      el("p", "msg soft", t("Buyers see which documents are available, not the documents themselves. {app} checks the originals before marking them as checked.", { app: CONFIG.appName })));
  }
  if (draft.category === "land") {
    const sv = inp("input", { id: "f_survey", maxLength: 60, value: draft.surveyNo || "", placeholder: t("e.g. 123/4A") });
    sv.addEventListener("input", () => { draft.surveyNo = sv.value; });
    const lp = inp("input", { id: "f_layout", maxLength: 60, value: draft.layoutNo || "", placeholder: t("e.g. LP 45/2019") });
    lp.addEventListener("input", () => { draft.layoutNo = lp.value; });
    const r = el("div", "two"); r.append(fieldOf(t("Survey number"), sv), fieldOf(t("Layout / LP number"), lp));
    box.append(r, el("p", "msg soft", isDirect(draft) ? t("Shown on your listing.") : t("Only {app} sees these. They help us check the land quickly.", { app: CONFIG.appName })));
  }
}
async function saveListingRow(fields, editing) {
  const run = f => editing
    ? sb.from("listings").update(f).eq("id", draft.id).select("id")
    : sb.from("listings").insert(Object.assign({ owner_id: session.user.id }, f)).select("id,public_id").single();
  let res = await run(fields);
  if (res.error && /boundary/i.test(res.error.message || "")) { fields = Object.assign({}, fields); delete fields.boundary; res = await run(fields); }
  if (res.error && /price_value|specs|column/i.test(res.error.message || "")) {
    // Database not updated yet (supabase/schema.sql): save without the new detail columns.
    const f = Object.assign({}, fields); delete f.price_value; delete f.specs;
    res = await run(f);
  }
  return res;
}
function viewPost() {
  const editing = !!draft.id;
  const body = openPanel(editing ? t("Edit listing {id}", { id: draft.publicId || "" }) : t("Post a property"));
  body.append(el("p", "msg soft", editing
    ? (draft.wasStatus === "active"
      ? t("Saving sends your changes for approval. The listing is off the map until {app} approves it again.", { app: CONFIG.appName })
      : t("Saving sends your changes for approval."))
    : t("Posting is free. Your listing appears on the map after {app} approves it.", { app: CONFIG.appName })));
  if (isAdmin && !editing) body.append(el("p", "note", t("Posting for an owner: put the owner's name and phone below. You manage this listing yourself (My listings and Review listings).")));
  const bind = (key, tag, props) => {
    const n = inp(tag, Object.assign({ id: "f_" + key, value: draft[key] || "" }, props));
    n.addEventListener("input", () => { draft[key] = n.value; });
    return n;
  };
  const cat = inp("select", { id: "f_category" });
  Object.keys(CATS).forEach(k => cat.append(Object.assign(el("option", "", t(CATS[k].one)), { value: k })));
  cat.value = draft.category;
  const deal = inp("select", { id: "f_deal" });
  const note = el("p", "msg soft");
  const specBox = el("div", "stack");
  // Plot boundary (land): drawn on the satellite map.
  const plotBox = el("div", "stack");
  const renderPlot = () => {
    plotBox.textContent = "";
    plotBox.hidden = draft.category !== "land";
    if (plotBox.hidden) return;
    const has = draft.boundary && draft.boundary.length >= 3;
    plotBox.append(el("span", "field-label", t("Plot boundary (recommended)")));
    if (has) {
      const pts = toMetres(draft.boundary);
      plotBox.append(plotSvg(pts, { h: 150 }), el("p", "msg soft", t("{n} corners · about {yd} sq yd", { n: draft.boundary.length, yd: Math.round(shapeArea(pts) * SQ_M_TO_SQYD).toLocaleString("en-IN") })));
    } else plotBox.append(el("p", "msg soft", t("Draw your plot's outline on the satellite map. Buyers see its shape and size, which builds trust.")));
    if (!isDirect(draft)) plotBox.append(el("p", "msg soft", t("For sales, buyers see only the shape and size, not where it is.")));
    const r = el("div", "row");
    r.append(btnEl(has ? t("Redraw on map") : t("Draw on map"), "btn small", startDrawing));
    if (has) r.append(btnEl(t("Remove"), "btn small quiet", () => { draft.boundary = null; renderPlot(); }));
    plotBox.append(r);
  };
  // Price as a number; the app writes it out (₹14,000 / month, ₹78 Lakh...).
  const price = inp("input", { id: "f_price", type: "text", inputMode: "numeric", value: draft.priceValue || "" });
  const priceField = fieldOf(t("Price (₹)"), price);
  const priceUnit = inp("select", { id: "f_price_unit" });
  optionsOf(priceUnit, { lump: "One-time lease amount", month: "Per month" });
  const priceUnitField = fieldOf(t("Lease price is"), priceUnit);
  const pricePreview = el("p", "msg soft");
  const showPrice = () => {
    const v = num(price.value);
    if (draft.deal === "pg") { pricePreview.textContent = t("Visitors see \"from\" your lowest bed price below."); return; }
    pricePreview.textContent = v ? t("Shown as: {price}", { price: formatPrice(v, draft.deal, draft.specs.price_unit) }) : ({ rent: t("Monthly rent in rupees, e.g. 14000"), sale: t("Total price in rupees, e.g. 7800000 for 78 lakh"), lease: t("Amount in rupees"), bnb: t("Price per night in rupees, e.g. 2800") })[draft.deal];
  };
  price.addEventListener("input", () => { price.value = price.value.replace(/[^\d]/g, ""); draft.priceValue = price.value; showPrice(); });
  priceUnit.addEventListener("change", () => { draft.specs.price_unit = priceUnit.value; showPrice(); });
  const fillDeals = () => {
    const deals = CATS[draft.category].deals;
    if (!deals.includes(draft.deal)) draft.deal = deals[0];
    deal.textContent = "";
    deals.forEach(d => deal.append(Object.assign(el("option", "", d === "bnb" ? t("BnB stay (per night)") : t(DEALS[d].label)), { value: d })));
    deal.value = draft.deal;
    priceUnitField.hidden = draft.deal !== "lease";
    priceField.hidden = draft.deal === "pg";
    if (draft.deal === "lease") { draft.specs.price_unit = draft.specs.price_unit || "lump"; priceUnit.value = draft.specs.price_unit; } else delete draft.specs.price_unit;
    note.textContent = isDirect(draft)
      ? t("Your name and phone number are shown on your listing, so people can call or WhatsApp you.")
      : t("Your phone number is not shown on the listing. Enquiries come to {app} and we connect genuine buyers and guests with you.", { app: CONFIG.appName });
    renderSpecFields(specBox);
    renderPlot();
    showPrice();
  };
  cat.addEventListener("change", () => { draft.category = cat.value; draft.specs = {}; fillDeals(); });
  deal.addEventListener("change", () => { draft.deal = deal.value; fillDeals(); });
  fillDeals();

  // Photos: kept ones (already uploaded) plus newly picked files, up to MAX_PHOTOS.
  const photos = inp("input", { type: "file", id: "f_photos", accept: "image/*", multiple: true, className: "sr-only" });
  const addPhotos = el("label", "btn small add-photos");
  addPhotos.append(document.createTextNode(t("+ Add photos")), photos);
  const photoBox = el("div", "thumbs editable");
  const photoNote = el("p", "msg soft");
  const renderPhotos = () => {
    photoBox.textContent = "";
    draft.photos.forEach((u, i) => photoBox.append(thumb(u, () => { draft.removed.push(u); draft.photos.splice(i, 1); renderPhotos(); })));
    draft.files.forEach((f, i) => photoBox.append(thumb(URL.createObjectURL(f), () => { draft.files.splice(i, 1); renderPhotos(); })));
    const n = draft.photos.length + draft.files.length;
    photoBox.hidden = !n;
    photoNote.textContent = n ? t("{n} of {max} photos. The first photo is the cover.", { n, max: MAX_PHOTOS }) : t("Add up to {max} photos. Large photos are resized automatically.", { max: MAX_PHOTOS });
    photos.disabled = n >= MAX_PHOTOS;
    addPhotos.classList.toggle("is-off", n >= MAX_PHOTOS);
  };
  photos.addEventListener("change", () => {
    const room = MAX_PHOTOS - draft.photos.length - draft.files.length;
    const picked = Array.from(photos.files).filter(f => /^image\//.test(f.type));
    if (picked.length < photos.files.length) toast(t("Only photos can be added."));
    else if (picked.length > room) toast(t("A listing can have up to {max} photos.", { max: MAX_PHOTOS }));
    draft.files = draft.files.concat(picked.slice(0, Math.max(room, 0)));
    photos.value = "";
    renderPhotos();
  });
  renderPhotos();

  // Video tour: one short video from the phone (if switched on), or a YouTube link.
  const videoIn = inp("input", { type: "file", id: "f_video", accept: "video/*", className: "sr-only" });
  const addVideo = el("label", "btn small add-photos");
  const videoBox = el("div", "video-pick");
  const videoNote = el("p", "msg soft");
  const ytField = fieldOf(t("Or paste a YouTube link"), bind("youtube", "input", { type: "url", placeholder: "https://youtu.be/..." }));
  const renderVideo = () => {
    videoBox.textContent = "";
    const src = draft.videoFile ? URL.createObjectURL(draft.videoFile) : draft.videoUrl;
    if (src) {
      const w = el("div", "thumb vthumb");
      const v = el("video"); v.src = src; v.muted = true; v.playsInline = true; v.preload = "metadata"; v.controls = true;
      const x = btnEl("×", "thumb-x", () => {
        if (draft.videoUrl) draft.removed.push(draft.videoUrl);
        draft.videoFile = null; draft.videoUrl = ""; renderVideo();
      });
      x.setAttribute("aria-label", t("Remove video"));
      w.append(v, x); videoBox.append(w);
    }
    videoBox.hidden = !src;
    addVideo.textContent = "";
    addVideo.append(icon("video"), document.createTextNode(src ? t("Replace video") : t("Record or add a video")), videoIn);
    ytField.hidden = !!src;
    videoNote.textContent = src
      ? (draft.videoFile ? t("{mb} MB. It uploads when you send the listing.", { mb: (draft.videoFile.size / 1048576).toFixed(1) }) : t("Your video tour."))
      : t("Walk through the property in one take, up to 1½ minutes and {mb} MB. People see it before they visit, so you get fewer wasted visits.", { mb: MAX_VIDEO_MB });
  };
  videoIn.addEventListener("change", async () => {
    const f = videoIn.files[0]; videoIn.value = "";
    if (!f) return;
    if (!/^video\//.test(f.type)) { toast(t("Please choose a video file.")); return; }
    if (f.size > MAX_VIDEO_MB * 1048576) {
      toast(t("This video is {size} MB. Please keep it under {mb} MB: record in HD (720p or 1080p) instead of 4K, or make it shorter.", { size: Math.round(f.size / 1048576), mb: MAX_VIDEO_MB }));
      return;
    }
    const d = await videoDuration(f);
    if (d && d > MAX_VIDEO_SECONDS + 5) { toast(t("This video is {s} seconds. Please keep it under 1½ minutes.", { s: Math.round(d) })); return; }
    if (draft.videoUrl) draft.removed.push(draft.videoUrl);
    draft.videoFile = f; draft.videoUrl = ""; draft.youtube = "";
    const yt = $("f_youtube"); if (yt) yt.value = "";
    renderVideo();
    if (draft.nudged) { send.textContent = sendLabel; say(msg, "", ""); }
  });
  renderVideo();

  const locText = el("p", "msg soft");
  const showLoc = () => { locText.textContent = draft.lat == null ? t("Location not set yet. Use the buttons below.") : t("Location set ({lat}, {lng}).", { lat: draft.lat.toFixed(5), lng: draft.lng.toFixed(5) }); };
  showLoc();
  const here = btnEl(t("Use my current location"), "btn small", () => {
    if (!navigator.geolocation) { toast(t("Location is not available on this device.")); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      draft.lat = pos.coords.latitude; draft.lng = pos.coords.longitude; showLoc(); showDraftMarker();
      if (map) map.setView([draft.lat, draft.lng], 17);
    }, () => toast(t("Could not get your location. Allow location access, or pick the spot on the map.")), { enableHighAccuracy: true, timeout: 15000 });
  });
  const pick = btnEl(draft.lat == null ? t("Pick on map") : t("Change on map"), "btn small", () => {
    closePanel();
    if (map && draft.lat != null) map.setView([draft.lat, draft.lng], Math.max(map.getZoom(), 16));
    $("notice").textContent = t("Zoom in and tap the exact spot of your property. Tap \"Cancel\" to go back.");
    $("notice").hidden = false;
    $("postBtn").textContent = t("Cancel");
    pickMode = ll => {
      pickMode = null; $("notice").hidden = true; updateFab();
      draft.lat = ll.lat; draft.lng = ll.lng; showDraftMarker(); viewPost();
    };
  });

  const msg = el("p", "msg");
  msg.setAttribute("role", "alert");
  const sendLabel = editing ? t("Save changes") : t("Send for approval");
  const send = btnEl(sendLabel, "btn wa", async () => {
    say(msg, "", "");
    const fail = m => say(msg, "err", m);
    const sp = draft.specs;
    let pv = num(draft.priceValue);
    const isPg = draft.deal === "pg";
    if (isPg) {
      if (!sp.pg_for) return fail(t("Choose who the PG is for."));
      const rooms = pgRooms(sp);
      if (!rooms.length) return fail(t("Enter the price per bed for at least one room type."));
      if (sp.beds_free == null) return fail(t("Enter how many beds are free now (0 if full)."));
      pv = Math.min(...rooms.map(k => Number(sp.rooms[k])));
      sp.beds_at = new Date().toISOString();
    }
    if (!draft.title.trim()) return fail(t("Enter a title."));
    if (!draft.area.trim()) return fail(t("Enter the area and city, for example Madhurawada, Visakhapatnam."));
    if (!pv || pv < 100) return fail(t("Enter the price in rupees (numbers only)."));
    if (!isPg && !sp.kind) return fail(draft.category === "house" ? t("Choose the house type.") : t("Choose the land type."));
    if (!isPg && draft.category === "house" && !sp.bhk && sp.kind !== "portion") return fail(t("Choose the number of bedrooms (BHK)."));
    if (draft.category === "land" && !sp.size) return fail(t("Enter the land size."));
    if (sp.project && !(sp.builder || "").trim()) return fail(t("Enter the builder's name."));
    if (draft.lat == null) return fail(t("Set the location of the property on the map."));
    const ph = digits(draft.ownerPhone);
    if (ph.length < 10 || ph.length > 13) return fail(t("Enter your 10-digit phone number."));
    if (CONFIG.phoneOtp && !phoneVerified()) return fail(t("Verify your phone number with the code first."));
    if (draft.youtube.trim() && !youtubeId(draft.youtube)) return fail(t("The video link must be a YouTube link."));
    if (CONFIG.videoUploads && !editing && !draft.nudged && !draft.videoFile && !draft.videoUrl && !draft.youtube.trim()) {
      draft.nudged = true;
      say(msg, "soft", t("Tip: listings with a video tour get more serious enquiries and fewer wasted visits. Add one above, or tap again to post without a video."));
      send.textContent = t("Post without video");
      return;
    }
    if (!isDirect(draft) && [draft.title, draft.area, sp.extra, sp.builder, sp.units, draft.description].some(v => findContacts(v).length))
      return fail(t("Please remove phone numbers, emails and links from the listing text. Put your number only in \"Your phone\"."));
    for (const f of draft.files) if (f.size > 25 * 1024 * 1024) return fail(t("One photo is very large (over 25 MB). Please choose a smaller one."));
    send.disabled = true;
    const uploaded = [];
    let savedRow = false, posted = null;
    try {
      for (let i = 0; i < draft.files.length; i++) {
        say(msg, "soft", t("Uploading photo {i} of {n}...", { i: i + 1, n: draft.files.length }));
        const f = await shrinkPhoto(draft.files[i]);
        if (f.size > 6 * 1024 * 1024) throw new Error(t("A photo is too large even after resizing. Please choose a smaller photo."));
        const ext = ({ "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp", "image/heic": "heic", "image/heif": "heif" })[f.type] || "jpg";
        const path = session.user.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
        const up = await sb.storage.from("photos").upload(path, f, { contentType: f.type || "image/jpeg", cacheControl: "31536000" });
        if (up.error) throw up.error;
        uploaded.push(sb.storage.from("photos").getPublicUrl(path).data.publicUrl);
      }
      let video = draft.videoUrl || (draft.youtube.trim() ? draft.youtube.trim() : "");
      if (draft.videoFile) {
        const f = draft.videoFile;
        const path = session.user.id + "/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + (VIDEO_EXT[f.type] || "mp4");
        say(msg, "soft", t("Uploading video... {p}%", { p: 0 }));
        video = await uploadWithProgress("videos", path, f, p => say(msg, "soft", t("Uploading video... {p}%. Please keep this screen open.", { p: Math.round(p * 100) })));
        uploaded.push(video);
      }
      say(msg, "soft", t("Saving..."));
      const cleanSpecs = Object.fromEntries(Object.entries(sp).filter(([, v]) => v !== undefined && v !== ""));
      const fields = {
        category: draft.category, deal: draft.deal,
        title: draft.title.trim(), area: draft.area.trim(), lat: draft.lat, lng: draft.lng,
        price: formatPrice(pv, draft.deal, cleanSpecs.price_unit, true), price_value: pv, specs: cleanSpecs,
        details: composeDetails(draft.category, draft.deal, cleanSpecs, true).slice(0, 140), description: draft.description.trim(),
        video, photos: draft.photos.concat(uploaded.filter(u => !isUploadedVideo(u))).slice(0, MAX_PHOTOS), status: isAdmin && draft.publishNow ? "active" : "pending"
      };
      if (draft.category === "land" && draft.boundary && draft.boundary.length >= 3) fields.boundary = draft.boundary;
      else if (editing) fields.boundary = null;
      const contact = { owner_name: draft.ownerName.trim(), owner_phone: draft.ownerPhone.trim() };
      if (draft.category === "land") { contact.survey_no = draft.surveyNo.trim() || null; contact.layout_no = draft.layoutNo.trim() || null; }
      const withContact = async op => {
        let r = await op(contact);
        if (r.error && /survey_no|layout_no/i.test(r.error.message || "")) { delete contact.survey_no; delete contact.layout_no; r = await op(contact); }
        return r;
      };
      const res = await saveListingRow(fields, editing);
      if (res.error) throw res.error;
      if (editing) {
        if (!res.data || !res.data.length) throw new Error(t("You can only edit your own listings."));
        savedRow = true;
        const cu = await withContact(c => sb.from("listing_contacts").update(c).eq("listing_id", draft.id).select("listing_id"));
        if (cu.error) throw cu.error;
        if (!cu.data || !cu.data.length) {
          const ci = await withContact(c => sb.from("listing_contacts").insert(Object.assign({ listing_id: draft.id }, c)));
          if (ci.error) throw ci.error;
        }
        removeFiles(draft.removed);
        notifyListing(draft.id);
      } else {
        savedRow = true;
        const con = await withContact(c => sb.from("listing_contacts").insert(Object.assign({ listing_id: res.data.id }, c)));
        if (con.error) throw con.error;
        if (fields.status === "active") notifyLive(res.data.id); else notifyListing(res.data.id);
        posted = { id: res.data.public_id, title: fields.title, area: fields.area, live: fields.status === "active" };
      }
      draft = newDraft(); clearDraftMarker(); reloadListings(); viewDone(editing, posted);
    } catch (e) {
      if (!savedRow) removeFiles(uploaded);
      send.disabled = false;
      say(msg, "err", t("Could not save: {why}", { why: friendlyAuthError(e && e.message ? e.message : "") }));
    }
  });

  const two = (a, b) => { const r = el("div", "two"); r.append(a, b); return r; };
  const phoneIn = bind("ownerPhone", "input", { type: "tel", maxLength: 15, autocomplete: "tel", inputMode: "tel" });
  if (CONFIG.phoneOtp && phoneVerified()) { draft.ownerPhone = "+" + digits(session.user.phone); phoneIn.value = draft.ownerPhone; phoneIn.readOnly = true; }
  body.append(
    two(fieldOf(t("Property type"), cat), fieldOf(t("For"), deal)),
    (() => { const n = bind("title", "input", { maxLength: 80, placeholder: t("e.g. 2 BHK flat, east facing") }); return withMic(fieldOf(t("Title"), n), n); })(),
    fieldOf(t("Area and city"), bind("area", "input", { maxLength: 60, placeholder: t("e.g. Madhurawada, Visakhapatnam") })),
    two(priceField, priceUnitField), pricePreview,
    el("span", "field-label", t("Details (used by search filters)")), specBox,
    (() => { const n = bind("description", "textarea", { maxLength: 600, placeholder: t("Anything a visitor should know") }); return withMic(fieldOf(t("Description"), n), n); })(),
    el("span", "field-label", t("Video tour (recommended)")),
    ...(CONFIG.videoUploads ? [videoBox, addVideo, videoNote, ytField] : [
      el("p", "msg soft", t("Record a short walk-through on your phone (up to 1½ minutes) and send it to us on WhatsApp. We post it as a reel on our Instagram and add it to your listing.")),
      waVideoButton(t("Send your video on WhatsApp"), { get title() { return draft.title; }, get area() { return draft.area; }, id: draft.publicId }),
      ytField
    ]),
    el("span", "field-label", t("Photos")), photoBox, addPhotos, photoNote,
    two(fieldOf(t("Your name"), bind("ownerName", "input", { maxLength: 60, autocomplete: "name" })), fieldOf(t("Your phone"), phoneIn)),
    ...(CONFIG.phoneOtp ? [otpBox(phoneIn)] : []),
    note, el("span", "field-label", t("Location on the map")), locText
  );
  const r = el("div", "row"); r.append(here, pick);
  const terms = btnEl(t("By posting you confirm the details are true and agree to the Terms of use."), "linkish service-link small-note", viewTerms);
  let pubRow = null;
  if (isAdmin && !editing) {
    const pc = inp("input", { type: "checkbox", checked: !!draft.publishNow });
    pc.addEventListener("change", () => { draft.publishNow = pc.checked; });
    pubRow = el("label", "check"); pubRow.append(pc, document.createTextNode(" " + t("Publish straight away (I have checked it)")));
  }
  body.append(r, plotBox, ...(pubRow ? [pubRow] : []), terms, msg, send, btnEl(editing ? t("Cancel") : t("Back"), "btn quiet", editing ? viewMine : viewHome));
}
/* PG: update vacant beds in one tap (no re-approval). */
function bedsControl(r, after) {
  const bx = el("div", "pg-beds");
  const cur = (r.specs || {}).beds_free;
  const n = inp("input", { type: "number", min: 0, max: 1000, inputMode: "numeric", value: cur != null ? cur : "" });
  const b = btnEl(t("Update beds"), "btn small wa", async () => {
    const v = parseInt(n.value, 10);
    if (!(v >= 0)) { toast(t("Enter how many beds are free now (0 if full).")); return; }
    b.disabled = true;
    const res = await sb.rpc("set_pg_beds", { lid: r.id, beds: v });
    b.disabled = false;
    if (res.error) { toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
    toast(v > 0 ? t("Saved: {n} beds free.", { n: v }) : t("Saved: shown as full."));
    reloadListings(); if (after) after();
  });
  bx.append(el("span", "field-label", "🛏 " + t("Beds free now")), n, b);
  return bx;
}

/* ---- Plot boundary drawing: tap the corners on the satellite map ---- */
let drawLayer = null, drawPts = [];
function renderDraw() {
  if (drawLayer) drawLayer.remove();
  drawLayer = L.layerGroup().addTo(map);
  if (drawPts.length >= 2) L.polygon(drawPts, { color: "#f4b740", weight: 3, fillColor: "#f4b740", fillOpacity: .2, interactive: false }).addTo(drawLayer);
  drawPts.forEach(p => L.circleMarker(p, { radius: 6, color: "#fff", weight: 2, fillColor: "#f4b740", fillOpacity: 1, interactive: false }).addTo(drawLayer));
  $("drawInfo").textContent = drawPts.length < 3
    ? t("Tap each corner of the plot ({n} so far).", { n: drawPts.length })
    : t("{n} corners · about {yd} sq yd", { n: drawPts.length, yd: Math.round(shapeArea(toMetres(drawPts)) * SQ_M_TO_SQYD).toLocaleString("en-IN") });
  $("drawDone").disabled = drawPts.length < 3;
  $("drawUndo").disabled = !drawPts.length;
}
function startDrawing() {
  if (!map) return;
  closePanel();
  drawPts = (draft.boundary || []).slice();
  const c = drawPts.length ? [drawPts.reduce((n, p) => n + p[0], 0) / drawPts.length, drawPts.reduce((n, p) => n + p[1], 0) / drawPts.length]
    : draft.lat != null ? [draft.lat, draft.lng] : null;
  if (c) map.setView(c, Math.max(map.getZoom(), 18));
  $("notice").textContent = t("Zoom in on your plot and tap each corner in order. Tap Done when finished.");
  $("notice").hidden = false;
  $("postBtn").textContent = t("Cancel");
  $("drawBar").hidden = false;
  pickMode = ll => { if (drawPts.length < 40) { drawPts.push([ll.lat, ll.lng]); renderDraw(); } };
  renderDraw();
}
function stopDrawing() {
  pickMode = null;
  if (drawLayer) { drawLayer.remove(); drawLayer = null; }
  $("drawBar").hidden = true; $("notice").hidden = true;
  updateFab();
}
function finishDrawing() {
  if (drawPts.length < 3) return;
  draft.boundary = drawPts.map(p => [Math.round(p[0] * 1e7) / 1e7, Math.round(p[1] * 1e7) / 1e7]);
  if (draft.lat == null) {
    draft.lat = drawPts.reduce((n, p) => n + p[0], 0) / drawPts.length;
    draft.lng = drawPts.reduce((n, p) => n + p[1], 0) / drawPts.length;
  }
  stopDrawing(); showDraftMarker(); viewPost();
}

/* ---- Owner's phone check with a one-time code (CONFIG.phoneOtp) ---- */
const phoneVerified = () => !!(session && session.user && session.user.phone && session.user.phone_confirmed_at);
function otpBox(phoneIn) {
  const box = el("div", "otp");
  if (phoneVerified()) {
    box.append(el("p", "msg ok", "✓ " + t("Phone verified: {phone}", { phone: "+" + digits(session.user.phone) })));
    return box;
  }
  const m = el("p", "msg"); m.setAttribute("role", "alert");
  const code = inp("input", { inputMode: "numeric", maxLength: 6, placeholder: "123456", autocomplete: "one-time-code" });
  const codeRow = el("div", "row"); codeRow.hidden = true;
  let phone = "";
  const sendCode = btnEl(t("Send code to verify"), "btn small", async () => {
    const d = digits(phoneIn.value);
    if (d.length < 10) { say(m, "err", t("Enter your 10-digit phone number.")); return; }
    phone = "+" + (d.length === 10 ? "91" + d : d);
    sendCode.disabled = true; say(m, "soft", t("Sending..."));
    const res = await sb.auth.updateUser({ phone });
    sendCode.disabled = false;
    if (res.error) { say(m, "err", t("Could not send the code. Please try again in a minute.")); return; }
    say(m, "soft", t("We sent a 6-digit code to {phone}.", { phone })); codeRow.hidden = false; sendCode.textContent = t("Send again"); code.focus();
  });
  const verify = btnEl(t("Verify"), "btn small wa", async () => {
    if (digits(code.value).length < 6) { say(m, "err", t("Enter the 6-digit code.")); return; }
    verify.disabled = true;
    const res = await sb.auth.verifyOtp({ phone, token: digits(code.value), type: "phone_change" });
    verify.disabled = false;
    if (res.error) { say(m, "err", t("That code did not work. Check it, or send a new one.")); return; }
    if (res.data && res.data.session) session = res.data.session;
    else if (res.data && res.data.user && session) session = Object.assign({}, session, { user: res.data.user });
    draft.ownerPhone = phone; toast(t("Phone verified.")); viewPost();
  });
  codeRow.append(code, verify);
  box.append(el("p", "msg soft", t("To stop fake listings, we confirm your phone number with a one-time code.")), sendCode, codeRow, m);
  return box;
}

function viewDone(edited, posted) {
  const body = openPanel(edited ? t("Changes sent") : t("Sent for approval"));
  body.append(el("p", "msg ok", edited
    ? t("Thank you. {app} will check your changes and the listing will be back on the map once approved.", { app: CONFIG.appName })
    : (posted && posted.live ? t("Published. It is live on the map now.") : t("Thank you. {app} will check your listing and it will appear on the map once approved.", { app: CONFIG.appName })) + (posted && posted.id ? " " + t("Your listing ID is {id}.", { id: posted.id }) : "")));
  if (posted && !CONFIG.videoUploads) {
    body.append(el("p", "msg soft", t("Now send us a short video tour of the property on WhatsApp. We will post it on our Instagram and add it to your listing.")));
    body.append(waVideoButton(t("Send video on WhatsApp"), posted));
  }
  body.append(btnEl(t("Post another property"), posted && !CONFIG.videoUploads ? "btn" : "btn wa", startPost), btnEl(t("My listings"), "btn", viewMine));
}

/* ---- my listings ---- */
function lifeText(r) {
  if (r.status !== "active" || !r.expires_at) return "";
  const left = Math.ceil((new Date(r.expires_at) - Date.now()) / DAY);
  if (left <= 0) return t("Expired on {date}. It is hidden from the map until you confirm it is still available.", { date: dateFmt(r.expires_at) });
  if (left === 1) return t("Leaves the map tomorrow unless you confirm it is still available.");
  if (left <= 3) return t("Leaves the map in {n} days unless you confirm it is still available.", { n: left });
  return t("Live until {date}.", { date: dateFmt(r.expires_at) });
}
function closeButton(r, after) {
  let armed = false;
  const label = t(CLOSE_LABEL[r.deal]);
  const b = btnEl(label, "btn small", async () => {
    if (!armed) { armed = true; b.textContent = t("Tap again: {action}", { action: label.toLowerCase() }); return; }
    b.disabled = true;
    const res = await sb.rpc("close_listing", { lid: r.id, reason: CLOSE_REASON[r.deal] });
    if (res.error) { b.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
    toast(r.deal === "bnb" ? t("Listing stopped.") : t("Marked as {state}. Congratulations!", { state: t(CLOSED_TEXT[CLOSE_REASON[r.deal]]).toLowerCase() }));
    reloadListings(); after();
  });
  return b;
}
function renewButton(r, after) {
  const b = btnEl(t("Still available"), "btn small wa", async () => {
    b.disabled = true;
    const res = await sb.rpc("renew_listing", { lid: r.id });
    if (res.error) { b.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
    toast(t("Thanks! It stays live until {date}.", { date: dateFmt(res.data) }));
    reloadListings(); after();
  });
  return b;
}
function reopenButton(r, after) {
  const b = btnEl(t("Available again"), "btn small wa", async () => {
    b.disabled = true;
    const res = await sb.rpc("reopen_listing", { lid: r.id });
    if (res.error) { b.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
    toast(res.data ? t("Back on the map until {date}.", { date: dateFmt(res.data) }) : t("Back on the map."));
    reloadListings(); after();
  });
  return b;
}
async function viewMine() {
  const body = openPanel(t("My listings"));
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg);
  const [{ data, error }, statsRes] = await Promise.all([
    listingsQuery(q => q.eq("owner_id", session.user.id).order("created_at", { ascending: false })),
    sb.rpc("my_listing_stats").then(r => r, () => ({ data: null }))
  ]);
  if (error) { say(msg, "err", t("Could not load your listings.")); body.append(btnEl(t("Back"), "btn quiet", viewHome)); return; }
  const stats = new Map(((statsRes && statsRes.data) || []).map(s => [s.public_id, s]));
  const reviewsBy = new Map();
  if (data.length) {
    const rv = await sb.from("reviews").select("listing_id,owner_reply").eq("status", "approved").in("listing_id", data.map(r => r.id));
    (rv.data || []).forEach(x => { const o = reviewsBy.get(x.listing_id) || { n: 0, open: 0 }; o.n++; if (!x.owner_reply) o.open++; reviewsBy.set(x.listing_id, o); });
  }
  msg.textContent = data.length ? "" : t("You have not posted anything yet.");
  if (!data.length) body.append(btnEl(t("Post your first property"), "btn wa", startPost));
  data.forEach(r => {
    if (!CATS[r.category] || !DEALS[r.deal]) return;
    const expired = r.status === "active" && r.expires_at && new Date(r.expires_at) <= Date.now();
    const st = expired ? "expired" : r.status;
    const card = el("div", "item");
    const top = el("div", "row");
    top.append(el("span", "pill " + st, r.status === "closed" && r.closed_reason ? t(CLOSED_TEXT[r.closed_reason]) : t(STATUS_TEXT[st] || st)), el("span", "pill", r.public_id || ""));
    const cover = (r.photos || []).find(u => /^https:\/\//.test(u));
    const head = el("div", "item-head");
    if (cover) { const im = el("img", "item-cover"); im.src = cover; im.alt = ""; im.loading = "lazy"; head.append(im); }
    const l = rowToListing(r);
    const txt = el("div"); txt.append(el("h3", "", r.title), el("p", "", dealLabel(l) + " · " + r.area), el("p", "item-price", priceOf(l)));
    head.append(txt);
    card.append(top, head);
    const s = stats.get(r.public_id);
    if (s && r.status !== "pending") {
      const sl = el("p", "stats-line");
      sl.append(icon("eye"), document.createTextNode(t("{v} views · {c} contact taps · {s} shares", { v: s.views, c: s.contacts, s: s.shares })));
      card.append(sl);
    }
    const featured = isFeatured({ featuredUntil: r.featured_until });
    if (featured && r.status === "active" && !expired) card.append(el("p", "msg ok", "★ " + t("Featured until {date}: shown first and highlighted on the map.", { date: dateFmt(r.featured_until) })));
    if (r.deal === "pg" && (r.status === "active" || r.status === "pending")) card.append(bedsControl(r, viewMine));
    const life = lifeText(r);
    const urgent = r.status === "active" && r.expires_at && new Date(r.expires_at) - Date.now() <= 3 * DAY;
    if (life) card.append(el("p", urgent ? "note" : "msg soft", life));
    if (r.status === "rejected" && r.review_note) card.append(el("p", "note", t("Reason: {why} Edit the listing to send it again.", { why: r.review_note })));
    else if (r.status === "rejected") card.append(el("p", "note", t("Edit the listing to fix it and send it again.")));
    const acts = el("div", "row");
    if (r.status === "active" && r.expires_at && new Date(r.expires_at) - Date.now() < 5 * DAY) acts.append(renewButton(r, viewMine));
    acts.append(btnEl(t("Edit"), "btn small", () => editListing(r.id)));
    if (!CONFIG.videoUploads && !r.reel && (r.status === "pending" || r.status === "active")) {
      const sv = waVideoButton(t("Send video"), { id: r.public_id, title: r.title, area: r.area });
      sv.classList.add("small"); acts.append(sv);
    }
    if (r.status === "active" && !expired) acts.append(btnEl(t("View on map"), "btn small", () => { closePanel(); focusListing(r.public_id); }));
    if (r.status === "active" || r.status === "pending") acts.append(closeButton(r, viewMine));
    if (r.status === "closed") acts.append(reopenButton(r, viewMine));
    if (r.deal === "bnb" && r.status !== "closed") acts.append(availabilityButton(r, viewMine));
    if (r.deal === "rent" && r.category === "house" && r.status !== "rejected") {
      const tv = btnEl(t("Tenant police verification"), "btn small", () => viewService("tenant_verification", rowToListing(r)));
      acts.append(tv);
    }
    const rvc = reviewsBy.get(r.id);
    if (rvc) acts.append(btnEl(rvc.open ? t("Reviews ({n}) · {k} to answer", { n: rvc.n, k: rvc.open }) : t("Reviews ({n})", { n: rvc.n }), "btn small", () => viewOwnerReviews(r)));
    if (r.status === "active" && !expired && !featured) {
      const fb = waButton(CONFIG.featuredPrice ? t("Get featured ({price})", { price: CONFIG.featuredPrice }) : t("Get featured"), CONFIG.whatsappNumber,
        () => "Hi " + CONFIG.appName + ", I'd like to feature my listing " + r.public_id + " (" + r.title + ", " + r.area + "). " + (CONFIG.featuredPrice ? "Price: " + CONFIG.featuredPrice + "." : "Please tell me the price."));
      fb.classList.add("small", "feat"); fb.classList.remove("wa"); acts.append(fb);
    }
    let armed = false;
    const del = btnEl(t("Delete"), "btn small danger", async () => {
      if (!armed) { armed = true; del.textContent = t("Tap again to delete"); return; }
      del.disabled = true;
      const res = await sb.from("listings").delete().eq("id", r.id);
      if (res.error) { del.disabled = false; toast(t("Could not delete. Try again.")); return; }
      removeFiles((r.photos || []).concat(isUploadedVideo(r.video) ? [r.video] : []));
      toast(t("Listing deleted.")); reloadListings(); viewMine();
    });
    acts.append(del);
    card.append(acts); body.append(card);
  });
  body.append(btnEl(t("Back"), "btn quiet", viewHome));
}

/* Owner: answer published reviews of one listing. */
async function viewOwnerReviews(r) {
  const body = openPanel(t("Reviews") + " · " + (r.public_id || ""));
  body.append(el("p", "msg soft", t("Thank people and answer any concern. Your reply shows under the review for everyone.")));
  const msg0 = el("p", "msg soft", t("Loading..."));
  body.append(msg0);
  const { data, error } = await sb.from("reviews").select("id,rating,comment,name,reply,owner_reply,created_at").eq("status", "approved").eq("listing_id", r.id).order("created_at", { ascending: false });
  if (error) { say(msg0, "err", t("Could not load. Run the latest supabase/schema.sql first.")); body.append(btnEl(t("Back"), "btn quiet", viewMine)); return; }
  msg0.remove();
  const direct = isDirect(r);
  data.forEach(rv => {
    const card = el("div", "item");
    card.append(reviewItem(Object.assign({}, rv, { owner_reply: null })));
    const ta = inp("textarea", { maxLength: 400, value: rv.owner_reply || "", placeholder: t("e.g. Thank you! Glad you liked the place.") });
    const m = el("p", "msg"); m.setAttribute("role", "alert");
    const save = btnEl(rv.owner_reply ? t("Update reply") : t("Post reply"), "btn small wa", async () => {
      const v = ta.value.trim();
      if (!direct && findContacts(v).length) { say(m, "err", t("Please don't put phone numbers, emails or links in your reply.")); return; }
      save.disabled = true;
      const res = await sb.from("reviews").update({ owner_reply: v || null }).eq("id", rv.id);
      save.disabled = false;
      if (res.error) { say(m, "err", /phone numbers/i.test(res.error.message || "") ? t("Please don't put phone numbers, emails or links in your reply.") : t("Could not save. Try again.")); return; }
      say(m, "ok", v ? t("Reply posted.") : t("Reply removed."));
      save.textContent = v ? t("Update reply") : t("Post reply");
    });
    card.append(fieldOf(t("Your reply"), ta), m, save);
    body.append(card);
  });
  body.append(btnEl(t("Back"), "btn quiet", viewMine));
}

/* ---- visitors: site visits and alerts (saved for the admin; visitors can't read them back) ---- */
const me = () => store.get("me", { name: "", phone: "" });
function contactFields() {
  const m = me();
  const name = inp("input", { maxLength: 80, autocomplete: "name", value: m.name || "" });
  const phone = inp("input", { type: "tel", maxLength: 15, autocomplete: "tel", inputMode: "tel", value: m.phone || "" });
  const r = el("div", "two"); r.append(fieldOf(t("Your name"), name), fieldOf(t("Your phone"), phone));
  return { row: r, name, phone };
}
async function saveRequest(row) {
  const id = (crypto.randomUUID && crypto.randomUUID()) || null;
  const res = await sb.from("enquiries").insert(Object.assign({ id, source: "app", status: "new" }, row));
  if (res.error && /too many/i.test(res.error.message || "")) toast(t("Too many requests today. Please WhatsApp or call us."));
  if (!res.error) { store.set("me", { name: row.name, phone: row.phone }); notifyAdmin("enquiry", id); }
  return res;
}
function viewBookVisit(l) {
  const body = openPanel(t("Book a site visit"));
  body.append(el("p", "msg soft", t("{title} in {area} ({id}). Pick a day and time; {app} will call you to confirm and take you there.", { title: shownText(l, l.title), area: shownText(l, l.area), id: l.id, app: CONFIG.appName })));
  let day = null, slot = null;
  const days = el("div", "pills day-pick");
  for (let i = 1; i <= 14; i++) {
    const d = new Date(Date.now() + i * DAY); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    const iso = d.toISOString().slice(0, 10);
    const b = btnEl(new Date(iso + "T12:00:00").toLocaleDateString(LOCALE, { weekday: "short", day: "numeric", month: "short" }), "pill-opt", () => {
      day = iso; days.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b)));
    });
    b.setAttribute("aria-pressed", "false"); days.append(b);
  }
  const slots = el("div", "pills");
  [["Morning", t("Morning (9–12)")], ["Afternoon", t("Afternoon (12–4)")], ["Evening", t("Evening (4–7)")]].forEach(([k, label]) => {
    const b = btnEl(label, "pill-opt", () => { slot = k; slots.querySelectorAll("button").forEach(x => x.setAttribute("aria-pressed", String(x === b))); });
    b.setAttribute("aria-pressed", "false"); slots.append(b);
  });
  const video = inp("input", { type: "checkbox" });
  const videoRow = el("label", "check"); videoRow.append(video, document.createTextNode(" " + t("Visit by video call (if you live abroad or far away)")));
  const who = contactFields();
  const msg = el("p", "msg"); msg.setAttribute("role", "alert");
  const go = btnEl(t("Request visit"), "btn wa", async () => {
    if (!day) { say(msg, "err", t("Choose a day.")); return; }
    if (!slot) { say(msg, "err", t("Choose a time.")); return; }
    if (!who.name.value.trim()) { say(msg, "err", t("Enter your name.")); return; }
    if (digits(who.phone.value).length < 10) { say(msg, "err", t("Enter your 10-digit phone number.")); return; }
    go.disabled = true; say(msg, "soft", t("Sending..."));
    const res = await saveRequest({ kind: "visit", listing_id: l.id, visit_date: day, visit_slot: slot + (video.checked ? " · video call" : ""), name: who.name.value.trim(), phone: who.phone.value.trim(),
      message: (video.checked ? "Video-call site visit: " : "Site visit: ") + l.title + ", " + l.area + " (" + l.price + ")" });
    if (res.error) { go.disabled = false; say(msg, "err", t("Could not send. Please WhatsApp or call us instead.")); return; }
    body.textContent = "";
    body.append(el("p", "msg ok", t("Visit requested for {day}, {slot}. We will call you to confirm.", { day: new Date(day + "T12:00:00").toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" }), slot: t(slot) })));
    body.append(btnEl(t("Done"), "btn", closePanel));
  });
  body.append(el("span", "field-label", t("Day")), days, el("span", "field-label", t("Time")), slots, videoRow, who.row, msg, go);
}
/* ---- People ratings (tenants and owners rate each other after a rental) ---- */
async function claimRental(code) {
  if (!sb) return;
  if (!session) {
    store.set("pendingRate", code);
    viewAuth("up", t("Create a free account (or sign in) to rate your rental. Your ratings build a profile that helps you rent again."));
    return;
  }
  const res = await sb.rpc("claim_rental", { p_code: code });
  store.set("pendingRate", "");
  if (res.error) { toast(/already used|not valid/i.test(res.error.message || "") ? t("This link is not valid or was already used.") : t("Could not open the rental. Please try again.")); viewMyRatings(); return; }
  toast(t("You joined the rental. You can now rate it."));
  loadMyProfile(); viewMyRatings();
}
async function viewMyRatings() {
  if (!session) { afterAuth = viewMyRatings; viewAuth("in"); return; }
  const body = openPanel(t("Ratings"));
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg);
  const me1 = session.user.id;
  const [rs, prs] = await Promise.all([
    sb.from("rentals").select("*").order("created_at", { ascending: false }),
    sb.from("person_ratings").select("*")
  ]);
  await loadMyProfile();
  if (rs.error || prs.error) { say(msg, "err", t("Could not load. Run the latest supabase/schema.sql first.")); body.append(btnEl(t("Back"), "btn quiet", viewHome)); return; }
  msg.remove();
  const pr = prs.data || [];
  // Your tenant profile: summary and the private link to share with owners.
  const prof = el("section", "docs");
  prof.append(el("h3", "", t("Your tenant profile")), personSummary(myProfile && myProfile.tenant));
  const nm = inp("input", { maxLength: 60, value: (myProfile && myProfile.display_name) || "", placeholder: t("Your name as owners see it") });
  const nmSave = btnEl(t("Save"), "btn small", async () => { const r = await sb.rpc("set_display_name", { p_name: nm.value }); toast(r.error ? t("Could not save. Try again.") : t("Saved.")); });
  const nr = el("div", "reel-row"); nr.append(fieldOf(t("Name"), nm), nmSave);
  prof.append(nr);
  if (myProfile && myProfile.share_code) {
    const link = appLink("tenant-" + myProfile.share_code);
    const share = el("a", "btn wa small"); share.append(icon("chat"), document.createTextNode(t("Share my profile on WhatsApp")));
    share.href = "https://wa.me/?text=" + encodeURIComponent(t("My tenant ratings on {app}:", { app: CONFIG.appName }) + " " + link); share.target = "_blank"; share.rel = "noopener";
    const copy = btnEl(t("Copy link"), "btn small", () => { try { navigator.clipboard.writeText(link); toast(t("Link copied.")); } catch (e) { toast(link); } });
    const r2 = el("div", "row"); r2.append(share, copy);
    prof.append(r2, el("p", "msg soft", t("Only people you send this link to can see your tenant ratings. When you WhatsApp an owner from a rent listing, we add the link for you.")));
  }
  if (myProfile && myProfile.owner && myProfile.owner.n) { prof.append(el("span", "field-label", t("As an owner"))); prof.append(personSummary(myProfile.owner)); }
  body.append(prof);

  const rentals = rs.data || [];
  body.append(el("h3", "day-head", t("Your rentals")));
  if (!rentals.length) body.append(el("p", "msg soft", t("When you rent a home through {app}, we send you a link to rate it here.", { app: CONFIG.appName })));
  rentals.forEach(r => {
    const asOwner = r.owner_id === me1;
    const card = el("div", "item");
    const top = el("div", "row");
    top.append(el("span", "pill", asOwner ? t("You are the owner") : t("You are the tenant")));
    if (r.listing_public_id) top.append(el("span", "pill", r.listing_public_id));
    top.append(el("span", "when", t("Since {date}", { date: dateFmt(r.started_on + "T12:00:00") })));
    card.append(top, el("h3", "", r.listing_title || ""), el("p", "", asOwner ? t("Tenant: {name}", { name: r.tenant_name || "—" }) : t("Owner: {name}", { name: r.owner_name || "—" })));
    const mine = pr.find(x => x.rental_id === r.id && x.rater_id === me1);
    const aboutMe = pr.find(x => x.rental_id === r.id && x.ratee_id === me1);
    if (mine) {
      card.append(el("p", "msg soft", t("You rated {stars}", { stars: starsText(mine.stars) }) + " · " + ({ pending: t("waiting for approval"), approved: t("published"), rejected: t("not published") })[mine.status]));
    } else if (asOwner && !r.tenant_id) {
      card.append(el("p", "msg soft", t("Waiting for {name} to join with their link.", { name: r.tenant_name || t("the tenant") })));
    } else {
      card.append(btnEl(asOwner ? t("Rate your tenant") : t("Rate your owner"), "btn small wa", () => viewRatePerson(r, asOwner ? "tenant" : "owner")));
    }
    if (aboutMe) {
      const d = el("div", "review");
      const tp = el("div", "review-top");
      tp.append(el("strong", "", asOwner ? t("Your tenant rated you") : t("Your owner rated you")), el("span", "stars", starsText(aboutMe.stars)));
      d.append(tp);
      if (aboutMe.tags && aboutMe.tags.length) { const tl = el("div", "tag-row"); aboutMe.tags.forEach(k => tl.append(el("span", "tag-chip", tagLabel(k)))); d.append(tl); }
      if (aboutMe.comment) d.append(el("p", "", aboutMe.comment));
      if (aboutMe.reply) { const rp = el("p", "review-reply owner"); rp.append(el("b", "", t("Your reply") + ": "), document.createTextNode(aboutMe.reply)); d.append(rp); }
      else {
        const ta = inp("textarea", { maxLength: 300, placeholder: t("Reply (optional), shown under the rating") });
        const send = btnEl(t("Post reply"), "btn small", async () => {
          if (findContacts(ta.value).length) { toast(t("Please don't put phone numbers, emails or links in your reply.")); return; }
          const res = await sb.rpc("reply_person_rating", { p_id: aboutMe.id, p_reply: ta.value });
          toast(res.error ? t("Could not save. Try again.") : t("Reply posted.")); if (!res.error) viewMyRatings();
        });
        d.append(ta, send);
      }
      card.append(d);
    } else if (mine || r.tenant_id) card.append(el("p", "msg soft", t("Their rating of you appears after you have both rated, or 14 days after they rate.")));
    body.append(card);
  });
  // Joined from a different device? Paste the code from the link.
  const code = inp("input", { maxLength: 12, placeholder: "AB12CD34" });
  const join = btnEl(t("Join"), "btn small", () => { if (code.value.trim()) claimRental(code.value.trim()); });
  const jr = el("div", "reel-row"); jr.append(fieldOf(t("Have a rental code from {app}?", { app: CONFIG.appName }), code), join);
  body.append(jr, btnEl(t("Back"), "btn quiet", viewHome));
}
function viewRatePerson(r, about) {
  const body = openPanel(about === "tenant" ? t("Rate your tenant") : t("Rate your owner"));
  body.append(el("p", "msg soft", (r.listing_title || "") + " · " + (about === "tenant" ? (r.tenant_name || "") : (r.owner_name || ""))));
  let stars = 0;
  const picker = el("div", "star-pick"); picker.setAttribute("role", "radiogroup"); picker.setAttribute("aria-label", t("Your rating"));
  const labels = [t("Poor"), t("Fair"), t("Good"), t("Very good"), t("Excellent")];
  const lab = el("span", "msg soft", t("Tap the stars to rate."));
  for (let i = 1; i <= 5; i++) {
    const b = btnEl("★", "star", () => { stars = i; picker.querySelectorAll(".star").forEach((x, k) => { x.classList.toggle("on", k < i); x.setAttribute("aria-checked", String(k + 1 === i)); }); lab.textContent = labels[i - 1]; });
    b.setAttribute("role", "radio"); b.setAttribute("aria-label", t("{n} stars", { n: i })); b.setAttribute("aria-checked", "false");
    picker.append(b);
  }
  const chosen = new Set();
  const tags = el("div", "pills");
  Object.entries(about === "tenant" ? TENANT_TAGS : OWNER_TAGS).forEach(([k, v]) => {
    const b = btnEl(t(v), "pill-opt", () => { if (chosen.has(k)) chosen.delete(k); else chosen.add(k); b.setAttribute("aria-pressed", String(chosen.has(k))); });
    b.setAttribute("aria-pressed", "false"); tags.append(b);
  });
  const comment = inp("textarea", { maxLength: 300, placeholder: t("Anything else? Keep it fair and factual.") });
  const msg = el("p", "msg"); msg.setAttribute("role", "alert");
  const go = btnEl(t("Submit rating"), "btn wa", async () => {
    if (!stars) { say(msg, "err", t("Choose a star rating.")); return; }
    if (findContacts(comment.value).length) { say(msg, "err", t("Please don't put phone numbers, emails or links in the review.")); return; }
    go.disabled = true; say(msg, "soft", t("Sending..."));
    const res = await sb.from("person_ratings").insert({ rental_id: r.id, about, rater_id: session.user.id, ratee_id: about === "tenant" ? r.tenant_id : r.owner_id,
      stars, tags: [...chosen], comment: comment.value.trim() || null });
    if (res.error) { go.disabled = false; say(msg, "err", /duplicate|unique/i.test(res.error.message || "") ? t("You have already rated this rental.") : t("Could not send. Please try again.")); return; }
    body.textContent = "";
    body.append(el("p", "msg ok", t("Thank you! {app} checks every rating. It shows once you have both rated, or in 14 days.", { app: CONFIG.appName })), btnEl(t("Done"), "btn", viewMyRatings));
  });
  body.append(picker, lab, el("span", "field-label", t("What was true? (tap all that apply)")), tags, fieldOf(t("Comment (optional)"), comment),
    el("p", "msg soft", t("Ratings are about the rental, not the person's private life. Unfair or abusive ratings are not published.")), msg, go);
}

/* ---- Tenant profile, opened from a link the tenant shared ---- */
async function viewTenantProfile(code) {
  if (!sb) return;
  const body = openPanel(t("Tenant profile"));
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg);
  const res = await sb.rpc("tenant_profile", { p_code: code });
  if (res.error || !res.data) { say(msg, "err", t("This profile link is not valid.")); return; }
  const p = res.data;
  msg.remove();
  body.append(el("h3", "", p.name), el("p", "msg soft", t("On {app} since {date}", { app: CONFIG.appName, date: dateFmt(p.since, { month: "short", year: "numeric" }) })), personSummary(p.summary));
  (p.ratings || []).forEach(rv => {
    const d = el("div", "review");
    const tp = el("div", "review-top");
    tp.append(el("strong", "", t("From an owner")), el("span", "review-date", dateFmt(rv.created_at, { month: "short", year: "numeric" })), el("span", "stars", starsText(rv.stars)));
    d.append(tp);
    if (rv.tags && rv.tags.length) { const tl = el("div", "tag-row"); rv.tags.forEach(k => tl.append(el("span", "tag-chip", tagLabel(k)))); d.append(tl); }
    if (rv.comment) d.append(el("p", "", rv.comment));
    if (rv.reply) { const rp = el("p", "review-reply owner"); rp.append(el("b", "", t("Tenant's reply") + ": "), document.createTextNode(rv.reply)); d.append(rp); }
    body.append(d);
  });
  body.append(el("p", "msg soft", t("Ratings come only from owners who rented to this tenant through {app}, and are checked by us.", { app: CONFIG.appName })), btnEl(t("Done"), "btn", closePanel));
}

/* ---- Make an offer (sale) ---- */
function viewOffer(l) {
  const body = openPanel(t("Make an offer"));
  body.append(el("p", "msg soft", shownText(l, l.title) + " · " + shownText(l, l.area) + " · " + l.id), el("p", "", t("Asking price: {price}", { price: priceOf(l) })));
  const amt = inp("input", { inputMode: "numeric", placeholder: l.priceValue ? String(Math.round(l.priceValue * 0.95)) : "" });
  const shown = el("p", "msg soft");
  amt.addEventListener("input", () => {
    amt.value = amt.value.replace(/[^\d]/g, "");
    const v = num(amt.value);
    shown.textContent = v ? formatPrice(v, "sale") + (l.priceValue ? " · " + t("{pct}% of the asking price", { pct: Math.round(v / l.priceValue * 100) }) : "") : "";
  });
  const who = contactFields();
  const msg = el("p", "msg"); msg.setAttribute("role", "alert");
  const go = btnEl(t("Send offer"), "btn wa", async () => {
    const v = num(amt.value);
    if (!v || v < 1000) { say(msg, "err", t("Enter your offer in rupees.")); return; }
    if (!who.name.value.trim()) { say(msg, "err", t("Enter your name.")); return; }
    if (digits(who.phone.value).length < 10) { say(msg, "err", t("Enter your 10-digit phone number.")); return; }
    go.disabled = true; say(msg, "soft", t("Sending..."));
    const res = await saveRequest({ kind: "offer", listing_id: l.id, offer_amount: v, name: who.name.value.trim(), phone: who.phone.value.trim(),
      message: "Offer for " + l.title + ", " + l.area + ": " + inr(v) + (l.price ? " (asking " + l.price + ")" : "") });
    if (res.error) { go.disabled = false; say(msg, "err", t("Could not send. Please WhatsApp or call us instead.")); return; }
    body.textContent = "";
    body.append(el("p", "msg ok", t("Offer sent. {app} will discuss it with the owner and call you.", { app: CONFIG.appName })), btnEl(t("Done"), "btn", closePanel));
  });
  body.append(fieldOf(t("Your offer (₹)"), amt), shown, who.row, el("p", "msg soft", t("Your offer is not binding. {app} discusses it with the owner and calls you back.", { app: CONFIG.appName })), msg, go);
}
/* ---- Services: home loan help, document check, rent agreement ---- */
const SERVICES = {
  loan: ["Home loan help", "We put you in touch with home loan partners and help with the paperwork."],
  legal: ["Document check by an advocate", "An advocate checks the title deed, EC and link documents and tells you about any risk before you pay."],
  agreement: ["Rent agreement", "We prepare the rent agreement for you and the owner."],
  tenant_verification: ["Tenant police verification", "We help owners and tenants fill in and submit the police verification form for a new tenant."],
  movers: ["Packers and movers", "We arrange packers and movers for your move and get you a quote."],
  valuation: ["Property valuation", "We estimate a fair price for your property from recent listings in the area and a site visit."],
  nri: ["NRI help", "Living abroad? We show you properties on a video call, help with power of attorney and handle the paperwork with you."]
};
function viewService(kind, l) {
  if (!sb) { toast(t("Could not send. Please WhatsApp or call us instead.")); return; }
  const [title, text] = SERVICES[kind];
  const body = openPanel(t(title));
  body.append(el("p", "", t(text)), el("p", "msg soft", t("We call you to explain the details and charges.")));
  if (l) body.append(el("p", "msg soft", shownText(l, l.title) + " · " + l.id));
  const note = inp("textarea", { maxLength: 300, placeholder: t("Anything we should know? (optional)") });
  const who = contactFields();
  const msg = el("p", "msg"); msg.setAttribute("role", "alert");
  const go = btnEl(t("Request a call back"), "btn wa", async () => {
    if (!who.name.value.trim()) { say(msg, "err", t("Enter your name.")); return; }
    if (digits(who.phone.value).length < 10) { say(msg, "err", t("Enter your 10-digit phone number.")); return; }
    go.disabled = true; say(msg, "soft", t("Sending..."));
    const res = await saveRequest({ kind: "service", service: kind, listing_id: l ? l.id : null, name: who.name.value.trim(), phone: who.phone.value.trim(),
      message: title + (l ? " · " + l.title + ", " + l.area : "") + (note.value.trim() ? " · " + note.value.trim() : "") });
    if (res.error) { go.disabled = false; say(msg, "err", t("Could not send. Please WhatsApp or call us instead.")); return; }
    body.textContent = "";
    body.append(el("p", "msg ok", t("Thank you. We will call you soon.")), btnEl(t("Done"), "btn", closePanel));
  });
  body.append(fieldOf(t("Note"), note), who.row, msg, go);
}

/* ---- Reviews (visitors write; admins approve before they show) ---- */
function reviewItem(rv) {
  const d = el("div", "review");
  const top = el("div", "review-top");
  top.append(el("span", "avatar small", (rv.name || "?").trim().charAt(0).toUpperCase()));
  const who = el("div"); who.append(el("strong", "", rv.name), el("span", "review-date", dateFmt(rv.created_at, { month: "short", year: "numeric" })));
  top.append(who, el("span", "stars", starsText(rv.rating)));
  d.append(top);
  if (rv.comment) d.append(el("p", "", rv.comment));
  if (rv.owner_reply) { const rp = el("p", "review-reply owner"); rp.append(el("b", "", t("Reply from the owner") + ": "), document.createTextNode(rv.owner_reply)); d.append(rp); }
  if (rv.reply) { const rp = el("p", "review-reply"); rp.append(el("b", "", t("Reply from {app}", { app: CONFIG.appName }) + ": "), document.createTextNode(rv.reply)); d.append(rp); }
  return d;
}
function reviewsSection(l) {
  const sec = el("section", "reviews"); sec.id = "reviewsSec";
  const h = el("div", "row spread");
  h.append(el("h3", "", t("Reviews")));
  const rc = ratingChip(l, true); if (rc) h.append(rc);
  sec.append(h);
  const list = el("div", "stack");
  sec.append(list);
  if (ratingOf(l)) {
    list.append(el("p", "msg soft", t("Loading...")));
    const q = cols => sb.from("reviews").select(cols).eq("status", "approved").eq("listing_id", l.uid).order("created_at", { ascending: false }).limit(20);
    q("id,rating,comment,name,reply,owner_reply,created_at").then(r => r.error ? q("id,rating,comment,name,reply,created_at") : r)
      .then(({ data }) => {
        list.textContent = "";
        (data || []).slice(0, 3).forEach(rv => list.append(reviewItem(rv)));
        if ((data || []).length > 3) list.append(btnEl(t("See all {n} reviews", { n: data.length }), "btn quiet", () => {
          const body = openPanel(t("Reviews") + " · " + shownText(l, l.title));
          data.forEach(rv => body.append(reviewItem(rv)));
        }));
      });
  } else list.append(el("p", "msg soft", t("No reviews yet. Be the first to review.")));
  const wr = btnEl(t("Write a review"), "btn", () => viewWriteReview(l));
  sec.append(wr);
  return sec;
}
function viewWriteReview(l) {
  const body = openPanel(t("Write a review"));
  body.append(el("p", "msg soft", shownText(l, l.title) + " · " + shownText(l, l.area) + " · " + l.id));
  let stars = 0;
  const picker = el("div", "star-pick"); picker.setAttribute("role", "radiogroup"); picker.setAttribute("aria-label", t("Your rating"));
  const labels = [t("Poor"), t("Fair"), t("Good"), t("Very good"), t("Excellent")];
  const lab = el("span", "msg soft", t("Tap the stars to rate."));
  for (let i = 1; i <= 5; i++) {
    const b = btnEl("★", "star", () => { stars = i; picker.querySelectorAll(".star").forEach((x, k) => { x.classList.toggle("on", k < i); x.setAttribute("aria-checked", String(k + 1 === i)); }); lab.textContent = labels[i - 1]; });
    b.setAttribute("role", "radio"); b.setAttribute("aria-label", t("{n} stars", { n: i })); b.setAttribute("aria-checked", "false");
    picker.append(b);
  }
  const comment = inp("textarea", { maxLength: 600, placeholder: t("What was good? What could be better?") });
  const who = contactFields();
  const msg = el("p", "msg"); msg.setAttribute("role", "alert");
  const go = btnEl(t("Submit review"), "btn wa", async () => {
    if (!stars) { say(msg, "err", t("Choose a star rating.")); return; }
    if (!who.name.value.trim()) { say(msg, "err", t("Enter your name.")); return; }
    if (digits(who.phone.value).length < 10) { say(msg, "err", t("Enter your 10-digit phone number.")); return; }
    if (findContacts(comment.value).length) { say(msg, "err", t("Please don't put phone numbers, emails or links in the review.")); return; }
    go.disabled = true; say(msg, "soft", t("Sending..."));
    const res = await sb.from("reviews").insert({ listing_id: l.uid, rating: stars, comment: comment.value.trim() || null, name: who.name.value.trim(), phone: who.phone.value.trim() });
    if (res.error) {
      go.disabled = false;
      const em = res.error.message || "";
      say(msg, "err", /already reviewed/i.test(em) ? t("You have already reviewed this listing.") : /too many/i.test(em) ? t("Too many requests today. Please WhatsApp or call us.") : t("Could not send. Please try again."));
      return;
    }
    store.set("me", { name: who.name.value.trim(), phone: who.phone.value.trim() });
    body.textContent = "";
    body.append(el("p", "msg ok", t("Thank you! Your review will appear after {app} checks it.", { app: CONFIG.appName })), btnEl(t("Done"), "btn", closePanel));
  });
  body.append(picker, lab, fieldOf(t("Your review (optional)"), comment), who.row, el("p", "msg soft", t("Your phone number is not shown. We use it only to check that reviews are genuine.")), msg, go);
}

/* ---- BnB: booking request (visitor) and availability (owner / admin) ---- */
function viewBookStay(l, st) {
  const body = openPanel(t("Request to book"));
  const nights = Math.round((atHour(st.to, 12) - atHour(st.from, 12)) / DAY);
  const card = el("div", "item");
  card.append(el("h3", "", shownText(l, l.title)), el("p", "", shownText(l, l.area) + " · " + l.id));
  const dl = (a, b) => { const r = el("div", "row spread"); r.append(el("span", "", a), el("strong", "", b)); return r; };
  card.append(dl(t("Check-in"), atHour(st.from, CHECKIN_HOUR).toLocaleString(LOCALE, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
  card.append(dl(t("Check-out"), atHour(st.to, CHECKOUT_HOUR).toLocaleString(LOCALE, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
  card.append(dl(t("Guests"), String(st.guests)));
  if (l.priceValue) card.append(dl(inr(l.priceValue) + " × " + (nights === 1 ? t("1 night") : t("{n} nights", { n: nights })), inr(l.priceValue * nights)));
  body.append(card, el("p", "msg soft", t("No payment now. {app} checks with the host and confirms on WhatsApp.", { app: CONFIG.appName })));
  const who = contactFields();
  const msg = el("p", "msg"); msg.setAttribute("role", "alert");
  const go = btnEl(t("Send booking request"), "btn wa", async () => {
    if (!who.name.value.trim()) { say(msg, "err", t("Enter your name.")); return; }
    if (digits(who.phone.value).length < 10) { say(msg, "err", t("Enter your 10-digit phone number.")); return; }
    go.disabled = true; say(msg, "soft", t("Sending..."));
    const res = await saveRequest({ kind: "booking", listing_id: l.id, stay_from: st.from, stay_to: st.to, guests: st.guests,
      name: who.name.value.trim(), phone: who.phone.value.trim(),
      message: "BnB booking: " + l.title + ", " + l.area + ", " + st.from + " to " + st.to + " (" + nights + " nights), " + st.guests + " guests" + (l.priceValue ? ", total " + inr(l.priceValue * nights) : "") });
    if (res.error) { go.disabled = false; say(msg, "err", t("Could not send. Please WhatsApp or call us instead.")); return; }
    body.textContent = "";
    body.append(el("p", "msg ok", t("Booking request sent. We will confirm on WhatsApp soon.")));
    body.append(waButton(t("WhatsApp us"), CONFIG.whatsappNumber, () => "Hi " + CONFIG.appName + ", I just requested " + l.id + " from " + st.from + " to " + st.to + " for " + st.guests + " guests."), btnEl(t("Done"), "btn", closePanel));
  });
  body.append(who.row, msg, go);
}
function availabilityButton(r, back) {
  const b = btnEl("", "btn small", () => viewAvailability(r, back));
  b.append(icon("calendar"), document.createTextNode(t("Availability")));
  return b;
}
async function viewAvailability(r, back) {
  const body = openPanel(t("Availability · {id}", { id: r.public_id || "" }));
  body.append(el("p", "msg soft", t("Mark the dates your stay is occupied. Guests then see \"Occupied until...\" and cannot request those nights. Check-in is from 2 PM and check-out by 11 AM.")));
  const list = el("div", "stack");
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg, list);
  const { data, error } = await sb.from("bnb_blocks").select("id,starts_at,ends_at").eq("listing_id", r.id).gt("ends_at", new Date().toISOString()).order("starts_at");
  if (error) { say(msg, "err", t("Could not load. Run the latest supabase/schema.sql first.")); body.append(btnEl(t("Back"), "btn quiet", back)); return; }
  msg.textContent = data.length ? t("Occupied:") : t("No occupied dates. The stay shows as available.");
  data.forEach(bk => {
    const row = el("div", "item row spread");
    row.append(el("span", "", fmtDateTime(bk.starts_at) + " → " + fmtDateTime(bk.ends_at)));
    const del = btnEl(t("Free these dates"), "btn small danger", async () => {
      del.disabled = true;
      const res = await sb.from("bnb_blocks").delete().eq("id", bk.id);
      if (res.error) { del.disabled = false; toast(t("Could not update. Try again.")); return; }
      reloadListings(); viewAvailability(r, back);
    });
    row.append(del); list.append(row);
  });
  // Add an occupied period: from now (or a date) until check-out time.
  const now = new Date(); now.setMinutes(now.getMinutes() - now.getTimezoneOffset());
  const fromD = inp("input", { type: "date", value: todayStr(), min: todayStr() });
  const fromT = inp("input", { type: "time", value: now.toISOString().slice(11, 16) });
  const toD = inp("input", { type: "date", value: addDays(todayStr(), 1), min: todayStr() });
  const toT = inp("input", { type: "time", value: "11:00" });
  const r1 = el("div", "two"); r1.append(fieldOf(t("Occupied from (date)"), fromD), fieldOf(t("Time"), fromT));
  const r2 = el("div", "two"); r2.append(fieldOf(t("Until (date)"), toD), fieldOf(t("Time"), toT));
  const amsg = el("p", "msg"); amsg.setAttribute("role", "alert");
  const add = btnEl(t("Mark as occupied"), "btn wa", async () => {
    const s = new Date(fromD.value + "T" + (fromT.value || "14:00")), e = new Date(toD.value + "T" + (toT.value || "11:00"));
    if (!(e > s)) { say(amsg, "err", t("The end must be after the start.")); return; }
    add.disabled = true;
    const res = await sb.from("bnb_blocks").insert({ listing_id: r.id, starts_at: s.toISOString(), ends_at: e.toISOString() });
    if (res.error) { add.disabled = false; say(amsg, "err", t("Could not save. Run the latest supabase/schema.sql first.")); return; }
    toast(t("Saved. Guests now see it as occupied until {when}.", { when: fmtDateTime(e) }));
    reloadListings(); viewAvailability(r, back);
  });
  body.append(el("span", "field-label", t("Add occupied dates")), r1, r2, amsg, add, btnEl(t("Back"), "btn quiet", back));
}

function viewAlert() {
  if (!sb) { toast(t("Alerts need the online database.")); return; }
  const body = openPanel(t("Alert me"));
  body.append(el("p", "msg soft", t("Tell us what you are looking for. When a matching property is listed, we will WhatsApp you.")));
  const cat = inp("select"); Object.keys(CATS).forEach(k => cat.append(Object.assign(el("option", "", t(CATS[k].label)), { value: k })));
  cat.value = category;
  const deal = inp("select");
  const fillDeals = () => {
    deal.textContent = "";
    deal.append(Object.assign(el("option", "", t("Any")), { value: "" }));
    CATS[cat.value].deals.forEach(d => deal.append(Object.assign(el("option", "", t(DEALS[d].label)), { value: d })));
    deal.value = dealFilter !== "all" && CATS[cat.value].deals.includes(dealFilter) ? dealFilter : "";
    bhkField.hidden = cat.value !== "house";
  };
  const area = inp("input", { maxLength: 60, value: $("q").value.trim(), placeholder: t("e.g. Madhurawada or Bhogapuram") });
  const budget = inp("input", { inputMode: "numeric", placeholder: t("Any") });
  budget.addEventListener("input", () => { budget.value = budget.value.replace(/[^\d]/g, ""); });
  const bhk = inp("select"); optionsOf(bhk, Object.fromEntries(BHKS.map(b => [b, b >= 5 ? "5+" : String(b)])), t("Any"));
  const bhkField = fieldOf(t("Bedrooms (BHK), at least"), bhk);
  cat.addEventListener("change", fillDeals);
  const r1 = el("div", "two"); r1.append(fieldOf(t("Looking for"), cat), fieldOf(t("For"), deal));
  const r2 = el("div", "two"); r2.append(fieldOf(t("Budget up to (₹)"), budget), bhkField);
  fillDeals();
  const who = contactFields();
  // Phone notifications (needs the installed app on iPhone).
  let pushBox = null, pushRow = null;
  if (typeof pushSupported === "function" && pushSupported() && chatReady()) {
    pushBox = inp("input", { type: "checkbox", checked: Notification.permission !== "denied" });
    pushRow = el("label", "check");
    pushRow.append(pushBox, document.createTextNode(" " + t("Also send a notification to this phone")));
  } else if (typeof isIOS === "function" && isIOS() && !isStandalone()) {
    pushRow = el("p", "msg soft", t("On iPhone, install the app first to get notifications."));
  }
  const msg = el("p", "msg"); msg.setAttribute("role", "alert");
  const go = btnEl(t("Save my alert"), "btn wa", async () => {
    const push = !!(pushBox && pushBox.checked);
    const hasName = !!who.name.value.trim(), ph = digits(who.phone.value);
    const wa = hasName && ph.length >= 10;
    if (!push || hasName || ph.length) {
      if (!hasName) { say(msg, "err", push ? t("Enter your name and phone, or leave both empty to get only phone notifications.") : t("Enter your name.")); return; }
      if (ph.length < 10) { say(msg, "err", t("Enter your 10-digit phone number.")); return; }
    }
    const criteria = { category: cat.value, deal: deal.value || null, area: area.value.trim() || null, max_price: num(budget.value), bhk: cat.value === "house" && bhk.value ? Number(bhk.value) : null };
    const summary = [criteria.bhk ? criteria.bhk + "+ BHK" : "", CATS[cat.value].one.toLowerCase(), criteria.deal ? DEALS[criteria.deal].label.toLowerCase() : "", criteria.area ? "in " + criteria.area : "", criteria.max_price ? "up to " + inr(criteria.max_price) : ""].filter(Boolean).join(" ");
    go.disabled = true; say(msg, "soft", t("Sending..."));
    let pushed = false, pushErr = "";
    if (push) {
      try { await pushSubscribe(criteria); pushed = true; }
      catch (e) { pushErr = e && e.denied ? t("Notifications are blocked for this site. Allow them in your phone's settings for this app.") : t("Could not turn on notifications on this phone."); }
      if (!pushed && !wa) { go.disabled = false; say(msg, "err", pushErr); return; }
    }
    if (wa) {
      const res = await saveRequest({ kind: "alert", criteria, name: who.name.value.trim(), phone: who.phone.value.trim(), message: "Alert: " + summary });
      if (res.error && !pushed) { go.disabled = false; say(msg, "err", t("Could not send. Please WhatsApp or call us instead.")); return; }
    }
    body.textContent = "";
    body.append(el("p", "msg ok", pushed && wa ? t("Saved. We will WhatsApp you, and this phone gets a notification, when a matching property comes up.")
      : pushed ? t("Saved. This phone gets a notification when a matching property comes up.")
      : t("Saved. We will WhatsApp you when a matching property comes up.")));
    if (pushErr) body.append(el("p", "note", pushErr));
    body.append(btnEl(t("Done"), "btn", closePanel));
  });
  body.append(r1, fieldOf(t("Area"), area), r2, who.row);
  if (pushRow) body.append(pushRow);
  body.append(msg, go);
}
