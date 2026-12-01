/* Start-up: load listings, wire the buttons, keep the map fresh. */
async function loadListings(quiet) {
  if (sb) {
    try { return await loadFromSupabase(); }
    catch (e) { if (!quiet) toast(t("Listings could not load. Please try again in a minute.")); return []; }
  }
  if (!CONFIG.sheetCsvUrl) return SAMPLE_LISTINGS.map(l => Object.assign({ specs: {}, priceValue: null }, l));
  try {
    const res = await fetch(CONFIG.sheetCsvUrl, { cache: "no-store" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return rowsToListings(parseCsv(await res.text()));
  } catch (e) {
    if (!quiet) toast(t("Listings could not load. Please try again in a minute."));
    return [];
  }
}
/* ---- Install on phones, offline notice ---- */
let installEvt = null;
const isStandalone = () => (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
function installApp() {
  if (installEvt) { installEvt.prompt(); installEvt.userChoice.finally(() => { installEvt = null; }); return; }
  viewInstallHelp();
}
function viewInstallHelp() {
  const body = openPanel(t("Install {app}", { app: CONFIG.appName }));
  body.append(el("p", "msg soft", t("Add the app to your home screen: it opens full screen like any other app, with no app store needed.")));
  const ol = el("ol", "install-steps");
  const steps = isIOS()
    ? [t("Open this page in Safari."), t("Tap the Share button (the square with an arrow) at the bottom of the screen."), t("Scroll down and tap \"Add to Home Screen\"."), t("Tap \"Add\".")]
    : [t("Open this page in Chrome."), t("Tap the menu (⋮) at the top right."), t("Tap \"Install app\" or \"Add to Home screen\"."), t("Tap \"Install\".")];
  steps.forEach(s => ol.append(el("li", "", s)));
  body.append(ol, btnEl(t("Done"), "btn", closePanel));
}
function initPhoneApp() {
  if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost")) {
    navigator.serviceWorker.register("sw.js").catch(() => {});
  }
  window.addEventListener("beforeinstallprompt", e => {
    e.preventDefault(); installEvt = e;
    // Second visit onwards: a gentle hint, once.
    const visits = store.get("visits", 0);
    if (visits >= 2 && !store.get("installHinted", false)) { store.set("installHinted", true); toast(t("Tip: install {app} on your phone from ⚙ Settings.", { app: CONFIG.appName })); }
  });
  store.set("visits", store.get("visits", 0) + 1);
  const off = () => { $("offline").textContent = t("You're offline. Showing what was already loaded."); $("offline").hidden = navigator.onLine; };
  window.addEventListener("online", off); window.addEventListener("offline", off); off();
}

async function start() {
  applyStaticText();
  initPhoneApp();
  initSupabase();
  try { if (!sessionStorage.getItem("landsnlords.visit")) { sessionStorage.setItem("landsnlords.visit", "1"); track("visit", ""); } } catch (e) {}
  $("postBtn").addEventListener("click", () => {
    if (pickMode) { pickMode = null; $("notice").hidden = true; updateFab(); viewPost(); return; }
    session ? viewHome() : viewAuth("in");
  });
  $("panelClose").addEventListener("click", closePanel);
  $("panel").addEventListener("click", e => { if (e.target === $("panel")) closePanel(); });
  $("brandBtn").addEventListener("click", viewAbout);
  $("settingsBtn").addEventListener("click", viewSettings);
  $("listBtn").addEventListener("click", () => viewList());
  initViewer();
  initChat();
  initMap();
  renderChips();
  listings = await loadListings();
  $("loading").hidden = true;
  renderChips();
  renderPins();
  if (location.hash === "#post") { try { history.replaceState(null, "", location.pathname); } catch (e) {} setTimeout(() => (session ? startPost() : viewAuth("in")), 600); }
  else if (location.hash === "#list") { try { history.replaceState(null, "", location.pathname); } catch (e) {} setTimeout(() => viewList(), 600); }
  if (openFromHash()) {
    const l = listings.find(x => x.id === selectedId);
    if (map && l) map.setView([l.lat, l.lng], 15);
  } else intro();
  window.addEventListener("hashchange", openFromHash);
  $("search").addEventListener("submit", e => { e.preventDefault(); clearTimeout(suggestTimer); suggestSeq++; hideSuggest(); const q = $("q").value.trim(); $("q").blur(); runSearch(q); });
  $("q").addEventListener("input", onType);
  if (CONFIG.sheetCsvUrl || CONFIG.supabaseUrl) setInterval(async () => {
    const fresh = await loadListings(true);
    if (fresh.length || sb) { listings = fresh; renderChips(); renderPins(); }
  }, CONFIG.refreshSeconds * 1000);
  document.addEventListener("keydown", e => {
    if (!$("viewer").hidden) {
      if (e.key === "ArrowLeft") stepViewer(-1);
      else if (e.key === "ArrowRight") stepViewer(1);
      else if (e.key === "Escape") closeViewer();
      return;
    }
    if (e.key !== "Escape") return;
    if (!$("panel").hidden) closePanel(); else if (!closeChat()) closeSheet();
  });
}
if (typeof document !== "undefined" && document.getElementById("map")) start();
