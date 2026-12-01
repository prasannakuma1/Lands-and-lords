/* Languages. English text in the code is the key; js/i18n-te.js and js/i18n-hi.js hold
   the Telugu and Hindi versions. A sentence missing from a list is shown in English.
   To improve a translation, edit the right-hand text in those files. */
const LANGS = { en: "English", te: "తెలుగు", hi: "हिन्दी" };
const I18N = window.I18N || (window.I18N = {});
let LANG = (() => {
  try { const s = JSON.parse(localStorage.getItem("landsnlords.lang") || "null"); if (s && LANGS[s]) return s; } catch (e) {}
  const nav = (navigator.language || "").slice(0, 2).toLowerCase();
  return LANGS[nav] ? nav : "en";
})();
const LOCALE = { en: "en-IN", te: "te-IN", hi: "hi-IN" }[LANG] || "en-IN";
function t(s, vars) {
  let out = (LANG !== "en" && I18N[LANG] && I18N[LANG][s]) || s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? vars[k] : m));
  return out;
}
function setLang(code) {
  try { localStorage.setItem("landsnlords.lang", JSON.stringify(code)); } catch (e) {}
  location.reload();
}
