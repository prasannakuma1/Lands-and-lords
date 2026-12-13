/* AI assistant chat (supabase/functions/assistant). */
const CHAT_KEY = "landsnlords.chat";
let chatState = { listingId: null, msgs: [] };
try { const c = JSON.parse(sessionStorage.getItem(CHAT_KEY) || "null"); if (c && Array.isArray(c.msgs)) chatState = c; } catch (e) {}
let chatBusy = false, chatFrom = null;
const chatUrl = () => CONFIG.assistantUrl || (CONFIG.supabaseUrl ? CONFIG.supabaseUrl.replace(/\/$/, "") + "/functions/v1/assistant" : "");
const chatReady = () => !!(CONFIG.assistant && chatUrl());
function saveChat() { try { sessionStorage.setItem(CHAT_KEY, JSON.stringify({ listingId: chatState.listingId, msgs: chatState.msgs.slice(-40) })); } catch (e) {} }
const ID_RE = /\b(?:H[RSLBP]|L[SL])-\d{3,6}\b/g;
function chatBubble(m) {
  const b = el("div", "bubble " + (m.role === "user" ? "me" : "them") + (m.error ? " err" : ""));
  // Listing IDs in replies become links that open the listing.
  let last = 0; const tx = m.content;
  tx.replace(ID_RE, (id, at) => {
    b.append(document.createTextNode(tx.slice(last, at)));
    if (listings.some(x => x.id === id)) {
      const a = el("button", "idlink", id); a.type = "button";
      a.addEventListener("click", () => { if (window.matchMedia("(max-width: 699px)").matches) closeChat(); focusListing(id); });
      b.append(a);
    } else b.append(document.createTextNode(id));
    last = at + id.length; return id;
  });
  b.append(document.createTextNode(tx.slice(last)));
  if (m.error && digits(CONFIG.whatsappNumber)) {
    const wa = waButton(t("WhatsApp us"), CONFIG.whatsappNumber, handoffText, () => track("contact", chatState.listingId || ""));
    wa.classList.add("small"); b.append(wa);
  }
  return b;
}
/* "Talk to a person": WhatsApp to the business with the listing and the visitor's
   questions so far, so they don't have to type everything again. */
function handoffText() {
  const l = chatState.listingId && listings.find(x => x.id === chatState.listingId);
  const asked = chatState.msgs.filter(m => m.role === "user").slice(-4).map(m => "- " + m.content.replace(/\s+/g, " ").slice(0, 160));
  const lines = ["Hi " + CONFIG.appName + ", I was using the chat in your app and would like to talk to a person."];
  if (l) lines.push("About " + l.id + ": " + l.title + ", " + l.area + (l.price ? " (" + l.price + ")" : "") + ".");
  if (asked.length) lines.push("My questions:", ...asked);
  return lines.join("\n").slice(0, 1200);
}
function quickReplies() {
  const l = chatState.listingId && listings.find(x => x.id === chatState.listingId);
  if (!l) return [t("Houses for rent near me"), t("Plots for sale"), t("2 BHK under ₹20,000")];
  if (l.deal === "bnb") return [t("Is it free on my dates?"), t("What is included?"), t("Book this stay")];
  if (l.deal === "sale") return [t("Is it still available?"), t("Are the documents clear?"), t("Book a site visit")];
  return [t("Is it still available?"), t("Owner's contact"), t("Similar ones nearby")];
}
function renderChat() {
  $("chatTitle").textContent = t("{app} assistant", { app: CONFIG.appName });
  const log = $("chatLog"); log.textContent = "";
  chatState.msgs.forEach(m => log.append(chatBubble(m)));
  if (chatBusy) { const ty = el("div", "bubble them typing"); ty.setAttribute("aria-label", t("Typing")); ty.append(el("span"), el("span"), el("span")); log.append(ty); }
  const q = $("chatQuick"); q.textContent = "";
  if (!chatBusy && chatState.msgs.filter(m => m.role === "user").length < 2)
    quickReplies().forEach(text => q.append(btnEl(text, "qr", () => sendChat(text))));
  q.hidden = !q.childNodes.length;
  $("chatSend").disabled = chatBusy;
  const h = $("chatHuman"); h.textContent = "";
  if (digits(CONFIG.whatsappNumber)) {
    const wa = waButton(t("Talk to a person on WhatsApp"), CONFIG.whatsappNumber, handoffText, () => track("contact", chatState.listingId || ""));
    wa.classList.add("small"); h.append(wa);
  }
  h.hidden = !h.childNodes.length;
  log.scrollTop = log.scrollHeight;
}
function openChat(listing) {
  if (!chatReady()) return;
  if (!chatState.msgs.length) {
    chatState.msgs.push({ role: "assistant", content: t("Hi! I'm the {app} assistant. Ask me about any property, price or site visit.", { app: CONFIG.appName }) });
  }
  if (listing && listing.id !== chatState.listingId) {
    chatState.listingId = listing.id;
    chatState.msgs.push({ role: "assistant", content: t("You're looking at {title} in {area} ({id}). What would you like to know?", { title: shownText(listing, listing.title), area: shownText(listing, listing.area), id: listing.id }) });
  }
  saveChat();
  chatFrom = document.activeElement;
  $("chat").hidden = false; $("chatBtn").hidden = true;
  renderChat();
  if (!window.matchMedia("(max-width: 699px)").matches || !listing) setTimeout(() => $("chatInput").focus(), 50);
}
function closeChat() {
  if ($("chat").hidden) return false;
  $("chat").hidden = true; $("chatBtn").hidden = !chatReady();
  if (chatFrom && chatFrom.focus && document.contains(chatFrom)) chatFrom.focus();
  return true;
}
async function sendChat(text) {
  text = String(text || "").trim().slice(0, 1000);
  if (!text || chatBusy) return;
  chatState.msgs.push({ role: "user", content: text });
  chatBusy = true; saveChat(); renderChat();
  track("chat", chatState.listingId || "");
  const body = {
    messages: chatState.msgs.filter(m => !m.error).map(m => ({ role: m.role, content: m.content })).slice(-24),
    listing_id: chatState.listingId || undefined,
    center: map ? [map.getCenter().lat, map.getCenter().lng] : undefined,
    lang: LANG
  };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 60000);
  let reply = null;
  try {
    const res = await fetch(chatUrl(), {
      method: "POST", signal: ctrl.signal,
      headers: { "Content-Type": "application/json", apikey: CONFIG.supabaseKey, Authorization: "Bearer " + CONFIG.supabaseKey },
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok && data.reply) reply = String(data.reply);
  } catch (e) { /* shown below */ }
  clearTimeout(timer);
  chatBusy = false;
  chatState.msgs.push(reply
    ? { role: "assistant", content: reply }
    : { role: "assistant", error: true, content: t("Sorry, I can't answer right now. Please WhatsApp or call us.") });
  saveChat(); renderChat();
}
/* Ask the assistant function to email the admin about something new (a listing,
   a site-visit booking or an alert). It reads the record itself and sends each email once. */
function notifyAdmin(type, id) {
  if (!chatReady() || !id) return;
  fetch(chatUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: CONFIG.supabaseKey, Authorization: "Bearer " + CONFIG.supabaseKey },
    body: JSON.stringify(type === "listing" ? { type: "listing_posted", listing_id: id } : { type: "enquiry_created", enquiry_id: id })
  }).catch(() => {});
}
const notifyListing = id => notifyAdmin("listing", id);
/* A listing was just approved: phones whose alerts match get a notification (sent once). */
function notifyLive(id) {
  if (!chatReady() || !id) return;
  fetch(chatUrl(), {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: CONFIG.supabaseKey, Authorization: "Bearer " + CONFIG.supabaseKey },
    body: JSON.stringify({ type: "listing_live", listing_id: id })
  }).catch(() => {});
}

function initChat() {
  if (!chatReady()) return;
  $("chatBtn").hidden = false;
  $("chatBtn").addEventListener("click", () => openChat(null));
  $("chatClose").addEventListener("click", closeChat);
  $("chatForm").addEventListener("submit", e => { e.preventDefault(); const v = $("chatInput").value; $("chatInput").value = ""; sendChat(v); });
}
