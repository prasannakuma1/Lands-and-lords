/* Admin: review listings, freshness, enquiries (visits and alerts), dashboard. */

async function setListingStatus(id, status, note, extra) {
  let res = await sb.from("listings").update(Object.assign({ status, review_note: note || null }, extra || {})).eq("id", id);
  // Databases set up before review notes or the verified flag existed: save the status alone.
  if (res.error && /review_note|verified|reel/.test(res.error.message || "")) res = await sb.from("listings").update({ status }).eq("id", id);
  return res;
}
/* Does a saved "alert me" request match this listing? */
function alertMatches(cr, r) {
  cr = cr || {};
  const sp = r.specs || {};
  if (cr.category && cr.category !== r.category) return false;
  if (cr.deal && cr.deal !== r.deal) return false;
  if (cr.area) {
    const a = String(cr.area).toLowerCase(), b = String(r.area || "").toLowerCase();
    if (!b.includes(a) && !a.split(/[\s,]+/).some(w => w.length > 3 && b.includes(w))) return false;
  }
  if (cr.max_price && r.price_value && Number(r.price_value) > cr.max_price) return false;
  if (cr.bhk && !(sp.bhk >= cr.bhk)) return false;
  return true;
}
function daysText(iso) {
  const left = Math.ceil((new Date(iso) - Date.now()) / DAY);
  return left <= 0 ? t("Expired {n} days ago", { n: Math.max(0, -left) }) : t("Expires in {n} days", { n: left });
}
async function viewAdmin(tab) {
  const body = openPanel(t("Review listings"));
  const tabs = el("div", "tabs");
  [["pending", t("Waiting")], ["active", t("Live")], ["expiring", t("Expiring")], ["closed", t("Closed")], ["rejected", t("Not approved")]].forEach(([k, label]) => {
    const b = btnEl(label, "tab", () => viewAdmin(k));
    b.setAttribute("aria-pressed", String(tab === k));
    tabs.append(b);
  });
  body.append(tabs);
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg);
  const now = new Date().toISOString(), soon = new Date(Date.now() + 3 * DAY).toISOString();
  const { data, error } = await listingsQuery((q, old) => {
    if (tab === "expiring") return old ? q.eq("status", "none") : q.eq("status", "active").lt("expires_at", soon).order("expires_at", { ascending: true });
    if (tab === "active") return (old ? q : q.or("expires_at.is.null,expires_at.gt." + now)).eq("status", "active").order("created_at", { ascending: false });
    return q.eq("status", tab).order("created_at", { ascending: tab === "pending" });
  }, ",listing_contacts(owner_name,owner_phone,survey_no,layout_no)");
  if (error) { say(msg, "err", t("Could not load. Are you signed in as the admin?")); return; }
  const [exact, alertsRes, phoneRes] = await Promise.all([
    exactLocations(data.map(r => r.id)),
    tab === "pending" || tab === "active" ? sb.from("enquiries").select("id,name,phone,criteria").eq("kind", "alert").eq("status", "new") : Promise.resolve({ data: [] }),
    sb.rpc("owner_phone_verified", { ids: data.map(r => r.id) }).then(r => r, () => ({ data: [] }))
  ]);
  const phoneOk = new Set(((phoneRes && phoneRes.data) || []).map(x => x.id));
  const alerts = (alertsRes && alertsRes.data) || [];
  msg.textContent = data.length ? "" : ({ pending: t("Nothing is waiting for approval."), active: t("No live listings yet."), expiring: t("Nothing is expiring in the next 3 days."), closed: t("No closed listings."), rejected: t("No rejected listings.") })[tab];
  data.forEach(r => {
    if (!CATS[r.category] || !DEALS[r.deal]) return;
    const c = Array.isArray(r.listing_contacts) ? r.listing_contacts[0] : r.listing_contacts;
    const l = rowToListing(r);
    const card = el("div", "item");
    const top = el("div", "row"); top.append(el("span", "badge " + r.deal, dealLabel(l)), el("span", "pill", r.public_id || ""));
    if (r.created_at) top.append(el("span", "when", dateFmt(r.created_at)));
    card.append(top, el("h3", "", r.title), el("p", "", r.area + " · " + priceOf(l)));
    const det = detailsOf(l);
    if (det) card.append(el("p", "", det));
    if (r.description) card.append(el("p", "", r.description));
    const own = el("p", "", t("Owner: {name} · {phone}", { name: (c && c.owner_name) || t("no name"), phone: (c && c.owner_phone) || t("no phone") }));
    own.style.fontWeight = "600"; card.append(own);
    card.append(el("p", phoneOk.has(r.id) ? "msg ok" : "msg soft", phoneOk.has(r.id) ? "📱 " + t("Owner's phone verified with a code") : t("Owner's phone not verified with a code")));
    if (c && (c.survey_no || c.layout_no)) card.append(el("p", "", [c.survey_no ? t("Survey no. {no}", { no: c.survey_no }) : "", c.layout_no ? t("Layout / LP no. {no}", { no: c.layout_no }) : ""].filter(Boolean).join(" · ")));
    if (l.boundaryShape) {
      const pb = el("div", "plot small");
      pb.append(plotSvg(l.boundaryShape, { h: 130 }), el("p", "msg soft", t("Plot drawn by owner: about {yd} sq yd", { yd: Math.round(shapeArea(l.boundaryShape) * SQ_M_TO_SQYD).toLocaleString("en-IN") })));
      card.append(pb);
    }
    if (r.status === "closed") card.append(el("p", "note", t("Closed: {why}{when}", { why: t(CLOSED_TEXT[r.closed_reason] || "Closed"), when: r.closed_at ? " · " + dateFmt(r.closed_at) : "" })));
    if (tab === "expiring" && r.expires_at) card.append(el("p", "note warn", daysText(r.expires_at)));
    if (r.review_note) card.append(el("p", "note", t("Note to owner: {note}", { note: r.review_note })));
    if (r.verified && tab === "active") top.append(verifiedBadge());
    if (!isDirect(r) && [r.title, r.area, r.details, r.description].some(x => findContacts(x).length))
      card.append(el("p", "note warn", t("Warning: the listing text contains a phone number, email or link. Visitors will see it hidden.")));
    const links = el("div", "row");
    const map1 = el("a", "video-link", t("See location on Google Maps")); const spot = exact.get(r.id) || [r.lat, r.lng]; map1.href = "https://www.google.com/maps?q=" + spot[0] + "," + spot[1]; map1.target = "_blank"; map1.rel = "noopener";
    links.append(map1);
    const vid = youtubeId(r.video);
    if (vid) { const v = el("a", "video-link", t("Watch video")); v.href = "https://www.youtube.com/watch?v=" + vid; v.target = "_blank"; v.rel = "noopener"; links.append(v); }
    card.append(links);
    if (isUploadedVideo(r.video)) card.append(videoPlayer(r.video, r.title));
    const ph = (r.photos || []).filter(u => /^https:\/\//.test(u));
    if (ph.length) {
      const th = el("div", "thumbs");
      ph.forEach((u, i) => { const im = el("img"); im.src = u; im.alt = t("Photo {i}", { i: i + 1 }); im.loading = "lazy"; im.addEventListener("click", () => openViewer(ph, i)); th.append(im); });
      card.append(th);
    }
    // People waiting for a property like this ("alert me").
    const waiting = alerts.filter(a => alertMatches(a.criteria, r));
    if (waiting.length) {
      const box = el("div", "alert-box");
      box.append(el("p", "", "🔔 " + t("{n} people asked to be told about a property like this", { n: waiting.length })));
      waiting.slice(0, 6).forEach(a => {
        const row = el("div", "row");
        row.append(el("span", "", a.name + " · " + a.phone));
        const wa = waButton(t("WhatsApp"), a.phone, () => "Hi " + a.name + ", a property you asked about is on " + CONFIG.appName + ": " + r.title + ", " + r.area + " (" + (r.price || "") + "). " + location.origin + location.pathname + "#" + encodeURIComponent(r.public_id));
        wa.classList.add("small");
        const done1 = btnEl(t("Mark handled"), "btn small quiet", async () => { await sb.from("enquiries").update({ status: "handled" }).eq("id", a.id); row.remove(); });
        row.append(wa, done1); box.append(row);
      });
      card.append(box);
    }
    const done = text => { toast(text); reloadListings(); updateFab(); viewAdmin(tab); };
    const acts = el("div", "row");
    const reasonBox = el("div", "stack");
    reasonBox.hidden = true;
    const reason = inp("textarea", { maxLength: 300, placeholder: t("e.g. Please add a clear photo of the front of the house.") });
    reasonBox.append(fieldOf(t("Reason (the owner sees this)"), reason));
    const askReason = (label, status, okText) => btnEl(label, "btn small danger", async ev => {
      const b = ev.currentTarget;
      if (reasonBox.hidden) { reasonBox.hidden = false; b.textContent = t("Confirm: {action}", { action: label.toLowerCase() }); reason.focus(); return; }
      b.disabled = true;
      const res = await setListingStatus(r.id, status, reason.value.trim());
      if (res.error) { b.disabled = false; toast(t("Could not update. Try again.")); return; }
      done(okText);
    });
    // Video tour: paste the link of the reel you posted on your Instagram.
    const reelIn = inp("input", { type: "url", value: r.reel || "", placeholder: "https://www.instagram.com/reel/..." });
    const reelRow = el("div", "reel-row");
    const reelSave = btnEl(r.reel ? t("Update reel") : t("Save reel"), "btn small", async () => {
      const v = reelIn.value.trim();
      if (v && !instaEmbed(v)) { toast(t("Paste an Instagram reel or post link.")); return; }
      reelSave.disabled = true;
      const res = await sb.from("listings").update({ reel: v || null }).eq("id", r.id);
      if (res.error) { reelSave.disabled = false; toast(t("Could not save. Run the latest supabase/schema.sql first.")); return; }
      done(v ? t("Reel added to the listing.") : t("Reel removed."));
    });
    reelRow.append(fieldOf(t("Instagram reel (video tour)"), reelIn), reelSave);
    if (instaEmbed(r.reel)) card.append(reelPlayer(r.reel, r.title));
    // Verified badge: tick only after you have checked the documents yourself.
    const ver = inp("input", { type: "checkbox", checked: !!r.verified });
    const verRow = el("label", "check");
    verRow.append(ver, document.createTextNode(" " + t("Documents checked (shows a Verified badge)")));
    const approve = btnEl(tab === "closed" ? t("Put back on the map") : t("Approve"), "btn small wa", async () => {
      approve.disabled = true;
      const v = reelIn.value.trim();
      if (v && !instaEmbed(v)) { approve.disabled = false; toast(t("The reel link should be an Instagram reel or post link.")); return; }
      const res = await setListingStatus(r.id, "active", null, Object.assign({ verified: ver.checked }, v !== (r.reel || "") ? { reel: v || null } : {}));
      if (res.error) { approve.disabled = false; toast(t("Could not update. Try again.")); return; }
      notifyLive(r.id);
      done(t("Approved. It is now on the map."));
    });
    const remind = c && c.owner_phone ? waButton(t("Ask owner"), c.owner_phone, () => "Hi " + (c.owner_name || "") + ", this is " + CONFIG.appName + ". Is your " + r.title + " in " + r.area + " (" + r.public_id + ") still available? Reply YES to keep it on the map, or tell us if it has been " + (CLOSED_TEXT[CLOSE_REASON[r.deal]] || "taken").toLowerCase() + ".") : null;
    if (remind) remind.classList.add("small");
    if (tab === "pending") acts.append(approve, askReason(t("Reject"), "rejected", t("Rejected. The owner can see your reason.")));
    else if (tab === "active" || tab === "expiring") {
      const vt = btnEl(r.verified ? t("Remove Verified badge") : t("Mark as Verified"), "btn small", async () => {
        vt.disabled = true;
        const res = await sb.from("listings").update({ verified: !r.verified }).eq("id", r.id);
        if (res.error) { vt.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
        done(r.verified ? t("Verified badge removed.") : t("Marked as Verified."));
      });
      const fu = isFeatured({ featuredUntil: r.featured_until });
      if (fu) { top.append(featuredBadge()); card.append(el("p", "msg soft", t("Featured until {date}", { date: dateFmt(r.featured_until) }))); }
      const ft = btnEl(fu ? t("Stop featuring") : t("Feature for 30 days"), "btn small" + (fu ? "" : " feat"), async () => {
        ft.disabled = true;
        const res = await sb.from("listings").update({ featured_until: fu ? null : new Date(Date.now() + 30 * DAY).toISOString() }).eq("id", r.id);
        if (res.error) { ft.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
        done(fu ? t("No longer featured.") : t("Featured for 30 days: shown first and highlighted on the map."));
      });
      if (tab === "expiring") {
        if (remind) acts.append(remind);
        acts.append(renewButton(r, () => viewAdmin(tab)));
      } else acts.append(btnEl(t("View on map"), "btn small", () => { closePanel(); focusListing(r.public_id); }), vt, ft);
      if (r.deal === "bnb") acts.append(availabilityButton(r, () => viewAdmin(tab)));
      acts.append(closeButton(r, () => viewAdmin(tab)), askReason(t("Remove from map"), "rejected", t("Removed from the map.")));
    } else acts.append(approve);
    if (tab !== "closed") card.append(reelRow);
    if (tab === "pending" || tab === "rejected" || tab === "closed") card.append(verRow);
    // Documents: the owner says they have them; tick the ones you have checked yourself.
    const dl = docsFor(l);
    if (dl.length) {
      const have = new Set((r.specs && r.specs.docs) || []), done1 = new Set(r.docs_verified || []);
      const box = el("div", "doc-admin");
      box.append(el("span", "field-label", t("Documents (○ owner has it, tick when you have checked the original)")));
      dl.forEach(k => {
        const cb = inp("input", { type: "checkbox", checked: done1.has(k) });
        cb.addEventListener("change", () => { if (cb.checked) done1.add(k); else done1.delete(k); });
        const lab = el("label", "check"); lab.append(cb, document.createTextNode(" " + (have.has(k) ? "○ " : "") + t(DOCS[k]))); box.append(lab);
      });
      const sd = btnEl(t("Save document checks"), "btn small", async () => {
        sd.disabled = true;
        const res = await sb.from("listings").update({ docs_verified: dl.filter(k => done1.has(k)) }).eq("id", r.id);
        if (res.error) { sd.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
        done(t("Document checks saved."));
      });
      box.append(sd);
      card.append(box);
    }
    card.append(reasonBox, acts); body.append(card);
  });
  body.append(btnEl(t("Back"), "btn quiet", viewHome));
}

/* ---- enquiries, site visits and alerts (admin only) ---- */
async function viewEnquiries(tab) {
  const body = openPanel(t("Enquiries"));
  const tabs = el("div", "tabs");
  [["new", t("New")], ["deals", t("Deals")], ["booking", t("BnB bookings")], ["visit", t("Site visits")], ["alert", t("Alerts")], ["handled", t("Handled")]].forEach(([k, label]) => {
    const b = btnEl(label, "tab", () => viewEnquiries(k)); b.setAttribute("aria-pressed", String(tab === k)); tabs.append(b);
  });
  body.append(tabs);
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg);
  let q = sb.from("enquiries").select("*");
  if (tab === "deals") q = q.neq("stage", "new").order("stage_at", { ascending: false, nullsFirst: false });
  else if (tab === "handled") q = q.eq("status", "handled").order("created_at", { ascending: false });
  else if (tab === "visit") q = q.eq("status", "new").eq("kind", "visit").order("visit_date", { ascending: true });
  else if (tab === "alert") q = q.eq("status", "new").eq("kind", "alert").order("created_at", { ascending: false });
  else if (tab === "booking") q = q.eq("status", "new").eq("kind", "booking").order("stay_from", { ascending: true });
  else q = q.eq("status", "new").in("kind", ["enquiry", "offer", "service"]).order("created_at", { ascending: false });
  let { data, error } = await q.limit(150);
  if (error && tab === "new") ({ data, error } = await sb.from("enquiries").select("*").eq("status", "new").order("created_at", { ascending: false }).limit(150));
  if (error) { say(msg, "err", t("Could not load enquiries. Run the latest supabase/schema.sql first.")); body.append(btnEl(t("Back"), "btn quiet", viewHome)); return; }
  if (tab === "deals") body.append(dealSummary(data));
  msg.textContent = data.length ? "" : ({ deals: t("No deals yet. Move a lead to \"Contacted\" or later to track it here."), new: t("No new enquiries. The assistant saves them here when visitors leave their number."), booking: t("No BnB booking requests."), visit: t("No site visits booked."), alert: t("No alerts yet. Visitors can ask to be told when something matching comes up."), handled: t("Nothing here yet.") })[tab];
  let lastDay = null;
  data.forEach(e => {
    if (tab === "visit" && e.visit_date !== lastDay) {
      lastDay = e.visit_date;
      body.append(el("h3", "day-head", e.visit_date ? new Date(e.visit_date + "T12:00:00").toLocaleDateString(LOCALE, { weekday: "long", day: "numeric", month: "long" }) : t("No date")));
    }
    const card = el("div", "item");
    const top = el("div", "row");
    const kindLabel = { visit: t("Site visit"), alert: t("Alert"), enquiry: t("Chat"), booking: t("BnB booking"), offer: t("Offer"),
      service: e.service && SERVICES[e.service] ? t(SERVICES[e.service][0]) : t("Service") }[e.kind || "enquiry"];
    top.append(el("span", "pill " + (e.kind || "enquiry"), kindLabel));
    if (e.listing_id) top.append(btnEl(e.listing_id, "pill linkish", () => { closePanel(); focusListing(e.listing_id); }));
    top.append(el("span", "when", new Date(e.created_at).toLocaleString(LOCALE, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })));
    card.append(top, el("h3", "", e.name + " · " + e.phone));
    if (e.kind === "visit") card.append(el("p", "", "📅 " + (e.visit_date ? dateFmt(e.visit_date + "T12:00:00", { weekday: "short", day: "numeric", month: "short" }) : "") + " · " + t(e.visit_slot || "")));
    if (e.kind === "booking" && e.stay_from) card.append(el("p", "", "🛏 " + fmtDateTime(atHour(e.stay_from, CHECKIN_HOUR)) + " → " + fmtDateTime(atHour(e.stay_to, CHECKOUT_HOUR)) + " · " + t("{n} guests", { n: e.guests || 1 })));
    if (e.offer_amount) card.append(el("p", "offer-line", "🏷 " + t("Offer: {amt}", { amt: inr(Number(e.offer_amount)) })));
    if (e.message) card.append(el("p", "", e.message));
    if (e.preferred_time) card.append(el("p", "msg soft", t("Best time: {time}", { time: e.preferred_time })));
    const acts = el("div", "row");
    const wa = waButton(t("WhatsApp"), e.phone, () => "Hi " + e.name + ", this is " + CONFIG.appName + (e.listing_id ? " about " + e.listing_id : "") + ". ");
    const call = callButton(t("Call"), e.phone);
    wa.classList.add("small"); call.classList.add("small");
    acts.append(wa, call);
    if (e.kind === "booking" && e.status === "new" && e.listing_id && e.stay_from) {
      // Confirm: block the nights on the calendar and mark the request done.
      const cb = btnEl(t("Confirm & block dates"), "btn small wa", async () => {
        cb.disabled = true;
        const { data: lr } = await sb.from("listings").select("id").eq("public_id", e.listing_id).maybeSingle();
        if (!lr) { cb.disabled = false; toast(t("This listing is not on the map yet.")); return; }
        const res = await sb.from("bnb_blocks").insert({ listing_id: lr.id, starts_at: atHour(e.stay_from, CHECKIN_HOUR).toISOString(), ends_at: atHour(e.stay_to, CHECKOUT_HOUR).toISOString() });
        if (res.error) { cb.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
        await sb.from("enquiries").update({ status: "handled" }).eq("id", e.id);
        toast(t("Booked. Those nights now show as occupied.")); reloadListings(); updateFab(); viewEnquiries(tab);
      });
      acts.append(cb);
    }
    acts.append(btnEl(e.status === "new" ? t("Mark handled") : t("Move to new"), "btn small", async () => {
      const res = await sb.from("enquiries").update({ status: e.status === "new" ? "handled" : "new" }).eq("id", e.id);
      if (res.error) { toast(t("Could not update. Try again.")); return; }
      updateFab(); viewEnquiries(tab);
    }));
    card.append(acts, stageBox(e, () => viewEnquiries(tab)));
    body.append(card);
  });
  body.append(btnEl(t("Back"), "btn quiet", viewHome));
}

/* ---- Deal tracker: each lead's stage, deal value and your commission ---- */
const STAGES = { new: "New lead", contacted: "Contacted", visit: "Site visit done", negotiating: "Negotiating", won: "Deal done", lost: "Lost" };
function stageBox(e, after) {
  const box = el("details", "stage-box");
  const cur = e.stage || "new";
  const sum = el("summary");
  sum.append(el("span", "pill stage-" + cur, t(STAGES[cur])));
  if (cur === "won" && e.commission) sum.append(el("span", "msg ok", t("Commission {amt}", { amt: inr(Number(e.commission)) })));
  sum.append(el("span", "msg soft", t("Track this deal")));
  box.append(sum);
  const sel = inp("select"); optionsOf(sel, STAGES); sel.value = cur;
  const val = inp("input", { inputMode: "numeric", value: e.deal_value || "", placeholder: "7500000" });
  const com = inp("input", { inputMode: "numeric", value: e.commission || "", placeholder: "75000" });
  [val, com].forEach(x => x.addEventListener("input", () => { x.value = x.value.replace(/[^\d]/g, ""); }));
  const money = el("div", "two"); money.append(fieldOf(t("Deal value (₹)"), val), fieldOf(t("Your commission (₹)"), com));
  const showMoney = () => { money.hidden = !["negotiating", "won"].includes(sel.value); };
  sel.addEventListener("change", showMoney); showMoney();
  const notes = inp("textarea", { maxLength: 1000, value: e.notes || "", placeholder: t("e.g. Wants to visit on Sunday; budget 70 lakh") });
  const save = btnEl(t("Save"), "btn small wa", async () => {
    save.disabled = true;
    const upd = { stage: sel.value, notes: notes.value.trim() || null, deal_value: num(val.value), commission: num(com.value) };
    if (sel.value === "won" || sel.value === "lost") upd.status = "handled";
    const res = await sb.from("enquiries").update(upd).eq("id", e.id);
    if (res.error) { save.disabled = false; toast(t("Could not update. Run the latest supabase/schema.sql first.")); return; }
    toast(sel.value === "won" ? t("Congratulations! Deal saved.") : t("Saved.")); updateFab(); after();
  });
  box.append(fieldOf(t("Stage"), sel), money, fieldOf(t("Notes"), notes), save);
  // Rent and lease: set up ratings between the tenant and the owner.
  if (cur === "won" && /^(HR|HL|LL)-/.test(e.listing_id || "")) {
    const rb = btnEl(t("Set up ratings for this rental"), "btn small", async () => {
      rb.disabled = true;
      const res = await sb.rpc("create_rental", { p_public_id: e.listing_id, p_tenant_name: e.name });
      if (res.error) { rb.disabled = false; toast(/No rent or lease/i.test(res.error.message || "") ? t("This listing is not a rent or lease listing.") : t("Could not update. Run the latest supabase/schema.sql first.")); return; }
      viewRentalInvite(res.data, e);
    });
    box.append(rb);
  }
  return box;
}
function viewRentalInvite(d, e) {
  const body = openPanel(t("Ratings for this rental"));
  const link = location.origin + location.pathname + "#rate-" + d.code;
  body.append(el("p", "", t("Send the tenant this link. They create a free account, join the rental and can rate the owner. The owner rates the tenant from My account → Ratings.")),
    el("p", "msg soft", link));
  const wt = waButton(t("WhatsApp the tenant"), e.phone, () => "Hi " + e.name + ", welcome to your new home from " + CONFIG.appName + "! After you settle in, please rate your owner here. Good ratings from owners also help you rent again: " + link);
  body.append(wt);
  if (d.owner_phone) body.append(waButton(t("WhatsApp the owner"), d.owner_phone, () => "Hi " + (d.owner_name || "") + ", " + e.name + " has rented your " + (e.listing_id || "") + " through " + CONFIG.appName + ". Please rate your tenant in the app: My account > Ratings."));
  body.append(btnEl(t("Copy link"), "btn quiet", () => { try { navigator.clipboard.writeText(link); toast(t("Link copied.")); } catch (x) { toast(link); } }), btnEl(t("Done"), "btn", () => viewEnquiries("deals")));
}
function dealSummary(rows) {
  const box = el("div", "tiles");
  const count = k => rows.filter(r => r.stage === k).length;
  const month = new Date(); month.setDate(1); month.setHours(0, 0, 0, 0);
  const won = rows.filter(r => r.stage === "won");
  const sumOf = list => list.reduce((n, r) => n + Number(r.commission || 0), 0);
  [[t("In progress"), count("contacted") + count("visit") + count("negotiating")], [t("Deals done"), won.length],
   [t("Commission this month"), inr(sumOf(won.filter(r => r.stage_at && new Date(r.stage_at) >= month)))], [t("Commission in total"), inr(sumOf(won))]].forEach(([label, v]) => {
    const tile = el("div", "tile"); tile.append(el("span", "tile-n", String(v)), el("span", "tile-l", label)); box.append(tile);
  });
  return box;
}

/* ---- reviews (admin only): approve, reject, reply ---- */
async function viewReviews(tab) {
  const body = openPanel(t("Reviews"));
  const tabs = el("div", "tabs");
  [["pending", t("To check")], ["approved", t("Published")], ["rejected", t("Rejected")], ["people", t("Tenants & owners")]].forEach(([k, label]) => {
    const b = btnEl(label, "tab", () => viewReviews(k)); b.setAttribute("aria-pressed", String(tab === k)); tabs.append(b);
  });
  body.append(tabs);
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg);
  if (tab === "people") { await peopleRatings(body, msg); return; }
  const { data, error } = await sb.from("reviews").select("id,listing_id,rating,comment,name,status,reply,created_at,listings(public_id,title,area)")
    .eq("status", tab).order("created_at", { ascending: false }).limit(100);
  if (error) { say(msg, "err", t("Could not load. Run the latest supabase/schema.sql first.")); body.append(btnEl(t("Back"), "btn quiet", viewHome)); return; }
  const phones = new Map();
  if (data.length) { const ph = await sb.rpc("review_phones", { ids: data.map(r => r.id) }); (ph.data || []).forEach(x => phones.set(x.id, x.phone)); }
  msg.textContent = data.length ? (tab === "pending" ? t("Publish genuine reviews; reject fake or abusive ones. Call the number if you are unsure.") : "") : t("Nothing here yet.");
  data.forEach(rv => {
    const card = el("div", "item");
    const lst = Array.isArray(rv.listings) ? rv.listings[0] : rv.listings;
    const top = el("div", "row");
    if (lst) top.append(btnEl(lst.public_id, "pill linkish", () => { closePanel(); focusListing(lst.public_id); }));
    top.append(el("span", "stars", starsText(rv.rating)), el("span", "when", dateFmt(rv.created_at)));
    card.append(top, el("h3", "", rv.name + (phones.get(rv.id) ? " · " + phones.get(rv.id) : "")));
    if (lst) card.append(el("p", "msg soft", lst.title + ", " + lst.area));
    if (rv.comment) card.append(el("p", "", rv.comment));
    const reply = inp("textarea", { maxLength: 400, value: rv.reply || "", placeholder: t("Public reply (optional), e.g. Thank you for staying with us!") });
    card.append(fieldOf(t("Reply"), reply));
    const acts = el("div", "row");
    const set = async (status, okText) => {
      const res = await sb.from("reviews").update({ status, reply: reply.value.trim() || null }).eq("id", rv.id);
      if (res.error) { toast(t("Could not update. Try again.")); return; }
      toast(okText); reloadListings(); updateFab(); viewReviews(tab);
    };
    if (tab !== "approved") acts.append(btnEl(t("Publish"), "btn small wa", () => set("approved", t("Review published."))));
    else acts.append(btnEl(t("Save reply"), "btn small", () => set("approved", t("Reply saved."))));
    if (tab !== "rejected") acts.append(btnEl(t("Reject"), "btn small danger", () => set("rejected", t("Review rejected."))));
    if (phones.get(rv.id)) { const c = callButton(t("Call"), phones.get(rv.id)); c.classList.add("small"); acts.append(c); }
    card.append(acts); body.append(card);
  });
  body.append(btnEl(t("Back"), "btn quiet", viewHome));
}

/* Ratings between tenants and owners, waiting for approval. */
async function peopleRatings(body, msg) {
  const { data, error } = await sb.from("person_ratings").select("*,rentals(listing_public_id,listing_title,owner_name,tenant_name)")
    .eq("status", "pending").order("created_at", { ascending: true }).limit(100);
  if (error) { say(msg, "err", t("Could not load. Run the latest supabase/schema.sql first.")); body.append(btnEl(t("Back"), "btn quiet", viewHome)); return; }
  msg.textContent = data.length ? t("Publish fair ratings; reject abusive ones or anything about the person's private life. Call both sides if you are unsure.") : t("Nothing here yet.");
  data.forEach(pr => {
    const r = (Array.isArray(pr.rentals) ? pr.rentals[0] : pr.rentals) || {};
    const card = el("div", "item");
    const top = el("div", "row");
    if (r.listing_public_id) top.append(el("span", "pill", r.listing_public_id));
    top.append(el("span", "stars", starsText(pr.stars)), el("span", "when", dateFmt(pr.created_at)));
    card.append(top, el("h3", "", pr.about === "tenant" ? t("Owner {owner} rated tenant {tenant}", { owner: r.owner_name || "—", tenant: r.tenant_name || "—" }) : t("Tenant {tenant} rated owner {owner}", { owner: r.owner_name || "—", tenant: r.tenant_name || "—" })));
    if (pr.tags && pr.tags.length) { const tl = el("div", "tag-row"); pr.tags.forEach(k => tl.append(el("span", "tag-chip", tagLabel(k)))); card.append(tl); }
    if (pr.comment) card.append(el("p", "", pr.comment));
    const acts = el("div", "row");
    const set = async (status, ok) => {
      const res = await sb.from("person_ratings").update({ status }).eq("id", pr.id);
      if (res.error) { toast(t("Could not update. Try again.")); return; }
      toast(ok); updateFab(); viewReviews("people");
    };
    acts.append(btnEl(t("Publish"), "btn small wa", () => set("approved", t("Rating published."))), btnEl(t("Reject"), "btn small danger", () => set("rejected", t("Rating rejected."))));
    card.append(acts); body.append(card);
  });
  body.append(btnEl(t("Back"), "btn quiet", viewHome));
}

/* ---- dashboard (admin only) ---- */
async function viewDashboard(days) {
  const body = openPanel(t("Dashboard"));
  const tabs = el("div", "tabs");
  [[7, t("7 days")], [30, t("30 days")], [90, t("90 days")]].forEach(([d, label]) => {
    const b = btnEl(label, "tab", () => viewDashboard(d)); b.setAttribute("aria-pressed", String(days === d)); tabs.append(b);
  });
  body.append(tabs);
  const msg = el("p", "msg soft", t("Loading..."));
  body.append(msg);
  const { data, error } = await sb.rpc("admin_stats", { p_days: days });
  if (error || !data) { say(msg, "err", t("Could not load the dashboard. Run the latest supabase/schema.sql first.")); body.append(btnEl(t("Back"), "btn quiet", viewHome)); return; }
  msg.remove();
  const tot = data.totals || {}, enq = data.enquiries || {}, ls = data.listings || {};
  const fmt = n => Number(n || 0).toLocaleString(LOCALE);
  const tiles = el("div", "tiles");
  [[t("App visits"), tot.visit], [t("Listing views"), tot.view], [t("Contact taps"), tot.contact], [t("Chats"), tot.chat],
   [t("Site visits booked"), enq.visit], [t("BnB booking requests"), enq.booking], [t("Alerts set"), enq.alert], [t("Chat enquiries"), enq.enquiry], [t("Shares"), tot.share]].forEach(([label, v]) => {
    const tile = el("div", "tile"); tile.append(el("span", "tile-n", fmt(v)), el("span", "tile-l", label)); tiles.append(tile);
  });
  body.append(tiles);
  // Deals closed in this period (deal tracker).
  const since = new Date(Date.now() - days * DAY).toISOString();
  const dl = await sb.from("enquiries").select("stage,commission,stage_at").neq("stage", "new");
  if (!dl.error && dl.data) {
    const won = dl.data.filter(r => r.stage === "won" && r.stage_at && r.stage_at >= since);
    const open = dl.data.filter(r => ["contacted", "visit", "negotiating"].includes(r.stage)).length;
    const dt = el("div", "tiles");
    [[t("Deals done"), fmt(won.length)], [t("Commission earned"), inr(won.reduce((n, r) => n + Number(r.commission || 0), 0))], [t("Deals in progress"), fmt(open)]].forEach(([label, v]) => {
      const tile = el("div", "tile deal"); tile.append(el("span", "tile-n", v), el("span", "tile-l", label)); dt.append(tile);
    });
    body.append(dt);
  }

  // App visits per day: one series, so no legend; the heading names it.
  const byDay = new Map((data.daily || []).map(d => [String(d.day).slice(0, 10), Number(d.visits)]));
  const series = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.now() - i * DAY); d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    const iso = d.toISOString().slice(0, 10);
    series.push([iso, byDay.get(iso) || 0]);
  }
  const max = Math.max(1, ...series.map(s => s[1]));
  const peak = series.reduce((a, b) => (b[1] > a[1] ? b : a), series[0]);
  const chart = el("figure", "chart");
  chart.append(el("figcaption", "", t("App visits per day")));
  const plot = el("div", "bars");
  plot.setAttribute("role", "img");
  plot.setAttribute("aria-label", t("App visits per day") + ": " + series.map(s => s[0] + " " + s[1]).join(", "));
  const tip = el("div", "bar-tip"); tip.hidden = true;
  series.forEach(([iso, v]) => {
    const slot = el("div", "bar-slot"); slot.tabIndex = 0;
    const bar = el("div", "vbar"); bar.style.height = (v / max * 100) + "%";
    if (v === peak[1] && iso === peak[0] && v > 0) { const lab = el("span", "bar-peak", fmt(v)); bar.append(lab); }
    slot.append(bar);
    const show = () => {
      tip.textContent = dateFmt(iso + "T12:00:00", { weekday: "short", day: "numeric", month: "short" }) + " · " + t("{n} visits", { n: fmt(v) });
      tip.hidden = false;
      const r = slot.getBoundingClientRect(), pr = plot.getBoundingClientRect();
      tip.style.left = Math.min(Math.max(r.left - pr.left + r.width / 2, 60), pr.width - 60) + "px";
    };
    slot.addEventListener("mouseenter", show); slot.addEventListener("focus", show);
    slot.addEventListener("mouseleave", () => { tip.hidden = true; }); slot.addEventListener("blur", () => { tip.hidden = true; });
    plot.append(slot);
  });
  plot.append(tip);
  const axis = el("div", "bars-axis");
  axis.append(el("span", "", dateFmt(series[0][0] + "T12:00:00", { day: "numeric", month: "short" })), el("span", "", t("Today")));
  chart.append(plot, axis);
  body.append(chart);

  const sec = title => { const d = el("section", "dash-sec"); d.append(el("h3", "", title)); body.append(d); return d; };
  const top = sec(t("Most viewed listings"));
  if ((data.top_listings || []).length) {
    const tb = el("table", "dash-table");
    const hr = el("tr"); [t("Listing"), t("Views"), t("Contact taps")].forEach(h => hr.append(el("th", "", h)));
    tb.append(hr);
    data.top_listings.forEach(x => {
      const tr = el("tr");
      const td = el("td"); td.append(btnEl(x.public_id, "pill linkish", () => { closePanel(); focusListing(x.public_id); }), document.createTextNode(" " + x.title + ", " + x.area));
      tr.append(td, el("td", "num", fmt(x.views)), el("td", "num", fmt(x.contacts)));
      tb.append(tr);
    });
    top.append(tb);
  } else top.append(el("p", "msg soft", t("No views yet.")));
  const srch = sec(t("What people search for"));
  if ((data.top_searches || []).length) {
    const ul = el("ol", "dash-list");
    data.top_searches.forEach(x => { const li = el("li"); li.append(el("span", "", x.key), el("span", "num", fmt(x.n))); ul.append(li); });
    srch.append(ul, el("p", "msg soft", t("Areas people search but you have few listings in are good places to find new owners.")));
  } else srch.append(el("p", "msg soft", t("No searches yet.")));
  const lst = sec(t("Listings now"));
  const lt = el("div", "tiles small");
  [[t("Live"), ls.active], [t("Waiting"), ls.pending], [t("Expired"), ls.expired], [t("Closed"), ls.closed], [t("Not approved"), ls.rejected]].forEach(([label, v]) => {
    const tile = el("div", "tile"); tile.append(el("span", "tile-n", fmt(v)), el("span", "tile-l", label)); lt.append(tile);
  });
  lst.append(lt);
  body.append(btnEl(t("Back"), "btn quiet", viewHome));
}
