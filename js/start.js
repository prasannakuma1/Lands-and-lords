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
async function start() {
  applyStaticText();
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
