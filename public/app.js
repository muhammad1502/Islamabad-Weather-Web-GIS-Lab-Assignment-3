// Current weather at three places in Islamabad from the Open-Meteo API, drawn on a MapLibre GL JS map.
"use strict";

// Coordinates are from OpenStreetMap.
const PLACES = [
  { id: "pir-sohawa", name: "Pir Sohawa", area: "Margalla Hills", lat: 33.7841, lng: 73.1102 },
  { id: "faisal-mosque", name: "Faisal Mosque", area: "Shah Faisal Avenue, E-8", lat: 33.7300, lng: 73.0373 },
  { id: "rawal-lake", name: "Lake View Park", area: "Rawal Lake", lat: 33.6926, lng: 73.1216 }
];

const API_BASE = "https://api.open-meteo.com/v1/forecast";
const CURRENT_FIELDS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "wind_direction_10m", "weather_code"];
const REFRESH_MS = 15 * 60 * 1000; // Open-Meteo updates its current values every 15 minutes

// Wind Meadow palette, from the coolest reading (pale sage) to the warmest (deep ink).
const RAMP = ["#c8d8c1", "#87b4a8", "#4f7a77", "#23474e", "#101e20"];

const apiUrl = (() => {
  const params = new URLSearchParams({
    latitude: PLACES.map((p) => p.lat.toFixed(4)).join(","),
    longitude: PLACES.map((p) => p.lng.toFixed(4)).join(","),
    current: CURRENT_FIELDS.join(","),
    timezone: "Asia/Karachi"
  });
  // Commas and the slash in the time zone are valid in a query string; unescaped, the URL is easier to read and copy.
  return `${API_BASE}?${params.toString().replace(/%2C/g, ",").replace(/%2F/g, "/")}`;
})();

// WMO weather interpretation codes, as used by Open-Meteo.
const WMO = {
  0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Rime fog",
  51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Freezing drizzle", 57: "Freezing drizzle",
  61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Freezing rain", 67: "Freezing rain",
  71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Light showers", 81: "Showers",
  82: "Heavy showers", 85: "Snow showers", 86: "Snow showers", 95: "Thunderstorm", 96: "Thunderstorm, hail", 99: "Thunderstorm, hail"
};
const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

const root = document.documentElement;
const $ = (sel) => document.querySelector(sel);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

const theme = () => (root.dataset.theme === "dark" ? "dark" : "light");

function setTheme(next) {
  root.dataset.theme = next;
  root.style.backgroundColor = next === "dark" ? "#101e20" : "#fbfcf9";
  $('meta[name="theme-color"]').setAttribute("content", next === "dark" ? "#172b2e" : "#fbfcf9");
  syncThemeButton();
  applyBasemap();
}

function syncThemeButton() {
  $(".theme-toggle").setAttribute("aria-label", theme() === "dark" ? "Switch to light mode" : "Switch to dark mode");
}

$(".theme-toggle").addEventListener("click", () => {
  const next = theme() === "dark" ? "light" : "dark";
  try { localStorage.setItem("theme-mode", next); } catch (e) {}
  if (document.startViewTransition) {
    document.startViewTransition(() => setTheme(next));
  } else {
    root.classList.add("theme-fading");
    setTheme(next);
    setTimeout(() => root.classList.remove("theme-fading"), 800);
  }
});

window.matchMedia("(prefers-color-scheme: dark)").addEventListener("change", (e) => {
  let stored = null;
  try { stored = localStorage.getItem("theme-mode"); } catch (err) {}
  if (!stored) setTheme(e.matches ? "dark" : "light");
});
syncThemeButton();

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const rgbToHex = (rgb) => "#" + rgb.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
function rampColour(t) {
  const x = Math.min(1, Math.max(0, t)) * (RAMP.length - 1);
  const i = Math.min(RAMP.length - 2, Math.floor(x));
  const a = hexToRgb(RAMP[i]), b = hexToRgb(RAMP[i + 1]), f = x - i;
  return rgbToHex(a.map((v, k) => v + (b[k] - v) * f));
}
function luminance(hex) {
  const [r, g, b] = hexToRgb(hex).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
// Ink or paper, whichever reads better on the fill.
const textOn = (hex) => (luminance(hex) > 0.3 ? "#101e20" : "#f1f5ec");

const STYLES = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
// Recolour the basemap with the palette so the markers stay the focus.
const TINTS = {
  light: { background: "#f1f5ec", water: "#c3d9d3", park: "#dfe8d7", landcover_wood: "#dbe6d2", landuse_residential: "#ecf0e6", building: "#e3e8de" },
  dark: { background: "#132427", water: "#1f3b40", park: "#182d30", landcover_wood: "#182e30", landuse_residential: "#152729", building: "#1c3134" }
};
// Room for the legend card at the bottom of the map, which spans the full width on phones.
const fitPadding = () => (document.getElementById("map-canvas").clientWidth < 600
  ? { top: 64, bottom: 200, left: 56, right: 64 }
  : { top: 72, bottom: 120, left: 72, right: 72 });

let map = null;
let styleTheme = null;
const markers = new Map();
let readings = new Map();
let lastError = null;
let loading = false;

// OpenFreeMap's filters compare some tile attributes as numbers even where a feature lacks them, which makes
// MapLibre log "Expected value to be of type number" for every such feature. Missing values count as -1 instead.
function guardNumbers(expr) {
  if (!Array.isArray(expr)) return expr;
  const out = expr.map(guardNumbers);
  if ([">", ">=", "<", "<="].includes(out[0])) {
    for (let i = 1; i < out.length; i++) {
      if (Array.isArray(out[i]) && out[i][0] === "get" && out[i].length === 2) out[i] = ["to-number", out[i], -1];
    }
  }
  return out;
}

const styleCache = {};
async function loadStyle(name) {
  if (!styleCache[name]) {
    styleCache[name] = fetch(STYLES[name]).then((r) => {
      if (!r.ok) throw new Error(`style ${r.status}`);
      return r.json();
    }).then((style) => {
      for (const layer of style.layers) {
        if (layer.filter) layer.filter = guardNumbers(layer.filter);
        const colour = TINTS[name][layer.id];
        if (colour && layer.type === "background") layer.paint = { ...layer.paint, "background-color": colour };
        if (colour && layer.type === "fill") layer.paint = { ...layer.paint, "fill-color": colour };
      }
      return style;
    });
  }
  return styleCache[name];
}

async function applyBasemap() {
  if (!map || theme() === styleTheme) return;
  styleTheme = theme();
  try { map.setStyle(await loadStyle(styleTheme)); } catch { showMapError("The basemap could not be loaded. The markers still work."); }
}

async function initMap() {
  if (!window.maplibregl) {
    showMapError("The map could not be loaded. Reload the page to try again.");
    return;
  }
  // The CSP build loads its worker from our own origin, so the policy needs no blob: workers.
  maplibregl.setWorkerUrl("vendor/maplibre-gl/maplibre-gl-csp-worker.js");
  styleTheme = theme();
  let style;
  try { style = await loadStyle(styleTheme); } catch {
    style = { version: 8, sources: {}, layers: [{ id: "background", type: "background", paint: { "background-color": TINTS[styleTheme].background } }] };
    showMapError("The basemap could not be loaded. The markers still work.");
  }
  const bounds = new maplibregl.LngLatBounds();
  PLACES.forEach((p) => bounds.extend([p.lng, p.lat]));
  map = new maplibregl.Map({
    container: "map-canvas",
    style,
    bounds,
    fitBoundsOptions: { padding: fitPadding() },
    attributionControl: { compact: true },
    cooperativeGestures: false
  });
  map.scrollZoom.disable(); // the page scrolls past the map; zoom with the buttons, a pinch or a double-click
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "top-left");
  map.once("load", () => map.fitBounds(bounds, { padding: fitPadding(), duration: 0 }));
  // The dark style asks for a pattern image its sprite does not include; a transparent pixel keeps the console clean.
  map.on("styleimagemissing", (e) => { if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
  // MapLibre writes the attribution links itself; tell screen-reader users they open a new tab.
  new MutationObserver(() => {
    document.querySelectorAll('.maplibregl-ctrl-attrib a[target="_blank"]').forEach((link) => {
      link.rel = "noopener noreferrer";
      if (!link.querySelector(".visually-hidden")) link.insertAdjacentHTML("beforeend", '<span class="visually-hidden">, opens in a new tab</span>');
    });
  }).observe(document.getElementById("map-canvas"), { childList: true, subtree: true });
  PLACES.forEach(addMarker);
  updateMarkers();
}

function addMarker(place) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "wx-marker";
  el.setAttribute("aria-label", `${place.name}, loading`);
  el.innerHTML = `<span class="wx-dot" aria-hidden="true">…</span><span class="wx-name" aria-hidden="true">${esc(place.name)}</span>`;
  const popup = new maplibregl.Popup({ offset: { bottom: [0, -30], top: [0, 8], left: [24, -8], right: [-24, -8] }, maxWidth: "300px", focusAfterOpen: false })
    .setHTML(popupHtml(place));
  const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([place.lng, place.lat]).setPopup(popup).addTo(map);
  popup.on("open", () => el.classList.add("is-active"));
  popup.on("close", () => el.classList.remove("is-active"));
  markers.set(place.id, { marker, popup, el });
}

function popupHtml(place) {
  const r = readings.get(place.id);
  if (!r) {
    return `<div class="pop"><p class="eyebrow">${esc(place.area)}</p><h3>${esc(place.name)}</h3><p class="pop-sky">${lastError ? "Weather data is not available right now." : "Loading current weather"}</p></div>`;
  }
  const dir = COMPASS[Math.round(r.windDir / 22.5) % 16];
  return `<div class="pop">
    <p class="eyebrow">${esc(place.area)}</p>
    <h3>${esc(place.name)}</h3>
    <p class="pop-sky">${esc(WMO[r.code] || "Current conditions")}</p>
    <dl class="pop-stats">
      <div class="pop-temp" style="--c:${r.colour};--t:${textOn(r.colour)}"><dt>Temperature</dt><dd>${r.temp.toFixed(1)}<span>°C</span></dd></div>
      <div><dt>Relative humidity</dt><dd>${Math.round(r.rh)}<span>%</span></dd></div>
      <div><dt>Wind speed</dt><dd>${r.wind.toFixed(1)}<span>km/h</span></dd><p class="pop-dir"><svg viewBox="0 0 24 24" width="12" height="12" style="transform:rotate(${(r.windDir + 180) % 360}deg)" aria-hidden="true"><path fill="currentColor" d="M12 2 6 20l6-4 6 4-6-18Z"/></svg>from ${dir}</p></div>
    </dl>
    <p class="pop-meta">${place.lat.toFixed(4)}° N, ${place.lng.toFixed(4)}° E, ${Math.round(r.elevation)} m<br>Observed ${esc(r.timeLabel)} PKT</p>
  </div>`;
}

function showMapError(msg) {
  const box = $("#map-error");
  box.textContent = msg;
  box.hidden = false;
}

function renderReadings() {
  $("#places").innerHTML = PLACES.map((p) => {
    const r = readings.get(p.id);
    const fill = r ? ` style="--c:${r.colour};--t:${textOn(r.colour)}"` : "";
    const values = r
      ? `<dl class="reading-values"><div><dt>Humidity</dt><dd>${Math.round(r.rh)} %</dd></div><div><dt>Wind</dt><dd>${r.wind.toFixed(1)} km/h ${COMPASS[Math.round(r.windDir / 22.5) % 16]}</dd></div><div><dt>Sky</dt><dd>${esc(WMO[r.code] || "Unknown")}</dd></div></dl>`
      : `<p class="reading-meta">${lastError ? "No data" : "Loading"}</p>`;
    return `<li class="reading" data-id="${p.id}">
      <span class="reading-temp"${fill}>${r ? `${r.temp.toFixed(1)}°` : "–"}</span>
      <div>
        <h3 class="reading-name">${esc(p.name)}</h3>
        <p class="reading-meta">${esc(p.area)}${r ? `, ${Math.round(r.elevation)} m` : ""}</p>
        ${values}
      </div>
      <button class="text-button" type="button" data-show="${p.id}">Show on map<span class="visually-hidden">: ${esc(p.name)}</span></button>
    </li>`;
  }).join("");
}

$("#places").addEventListener("click", (e) => {
  const btn = e.target.closest("[data-show]");
  if (btn) focusPlace(btn.dataset.show);
});

function focusPlace(id) {
  const place = PLACES.find((p) => p.id === id);
  const m = markers.get(id);
  if (!map || !place || !m) return;
  markers.forEach((other, key) => { if (key !== id && other.popup.isOpen()) other.popup.remove(); });
  $("#map").scrollIntoView({ behavior: reducedMotion.matches ? "auto" : "smooth", block: "start" });
  map.flyTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 12.2), offset: [0, 120], speed: 1.2, essential: true });
  if (!m.popup.isOpen()) m.marker.togglePopup();
}

function updateMarkers() {
  markers.forEach(({ el, popup }, id) => {
    const place = PLACES.find((p) => p.id === id);
    const r = readings.get(id);
    const dot = el.querySelector(".wx-dot");
    el.classList.toggle("is-missing", !r && !!lastError);
    if (r) {
      el.style.setProperty("--c", r.colour);
      el.style.setProperty("--t", textOn(r.colour));
      dot.textContent = `${Math.round(r.temp)}°`;
      el.setAttribute("aria-label", `${place.name}, ${r.temp.toFixed(1)} degrees, humidity ${Math.round(r.rh)} percent, wind ${r.wind.toFixed(1)} kilometres per hour`);
    } else {
      dot.textContent = lastError ? "!" : "…";
      el.setAttribute("aria-label", `${place.name}, ${lastError ? "no data" : "loading"}`);
    }
    popup.setHTML(popupHtml(place));
  });
}

async function loadWeather() {
  if (loading) return;
  loading = true;
  setStatus("loading", "Loading current weather");
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(apiUrl, { signal: controller.signal });
    clearTimeout(timer);
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new Error((body && body.reason) || `The weather service answered with status ${res.status}.`);
    const list = Array.isArray(body) ? body : [body];
    if (list.length !== PLACES.length) throw new Error("The weather service returned an unexpected response.");

    const temps = list.map((d) => d.current.temperature_2m);
    const min = Math.min(...temps), max = Math.max(...temps);
    readings = new Map(PLACES.map((p, i) => {
      const c = list[i].current;
      const t = max - min < 0.05 ? 0.5 : (c.temperature_2m - min) / (max - min);
      return [p.id, {
        temp: c.temperature_2m, rh: c.relative_humidity_2m, wind: c.wind_speed_10m, windDir: c.wind_direction_10m,
        code: c.weather_code, elevation: list[i].elevation, colour: rampColour(t), timeLabel: formatTime(c.time)
      }];
    }));
    lastError = null;
    $("#ramp-min").textContent = `${min.toFixed(1)} °C`;
    $("#ramp-max").textContent = `${max.toFixed(1)} °C`;
    setStatus("ok", `Updated ${formatTime(list[0].current.time)} PKT`);
  } catch (err) {
    lastError = err;
    const msg = err.name === "AbortError" ? "The weather service took too long to answer."
      : err instanceof TypeError ? "Could not reach the weather service."
      : err.message || "The weather could not be loaded.";
    setStatus("error", `${msg} Try Refresh.`);
  } finally {
    loading = false;
    renderReadings();
    updateMarkers();
  }
}

function formatTime(iso) {
  // Open-Meteo returns local time without an offset, for example 2026-12-05T21:30.
  const [d, t] = iso.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[m - 1]} ${y}, ${t}`;
}

function setStatus(state, text) {
  const el = $("#status-text");
  el.textContent = text;
  el.classList.toggle("is-error", state === "error");
  $("#refresh").disabled = state === "loading";
}

$("#api-url").textContent = apiUrl;
$("#open-url").href = apiUrl;
$("#copy-url").addEventListener("click", async (e) => {
  const label = e.currentTarget.querySelector(".copy-label");
  try {
    await navigator.clipboard.writeText(apiUrl);
    label.textContent = "Copied";
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("#api-url"));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    label.textContent = "Selected";
  }
  setTimeout(() => { label.textContent = "Copy URL"; }, 1600);
});
$("#refresh").addEventListener("click", loadWeather);

// The brand returns to the top without leaving #section in the address bar.
$("#brand-link").addEventListener("click", (e) => {
  e.preventDefault();
  window.scrollTo({ top: 0, behavior: reducedMotion.matches ? "auto" : "smooth" });
  history.replaceState(null, "", location.pathname);
  $("#main").focus({ preventScroll: true });
});

// Scrollspy for the nav underline and the phone chips.
const sectionIds = ["map", "readings", "how"];
const navLinks = [...document.querySelectorAll(".globalnav-link")];
const chips = [...document.querySelectorAll(".section-chip")];
const indicator = $(".globalnav-indicator");
let currentSection = null;
function updateCurrentSection() {
  const line = window.innerHeight * 0.35;
  let current = null;
  for (const id of sectionIds) if (document.getElementById(id).getBoundingClientRect().top <= line) current = id;
  if (current === currentSection) return;
  currentSection = current;
  for (const a of [...navLinks, ...chips]) {
    const on = a.getAttribute("href") === `#${current}`;
    a.classList.toggle("is-current", on);
    if (on) a.setAttribute("aria-current", "location"); else a.removeAttribute("aria-current");
  }
  const link = navLinks.find((a) => a.classList.contains("is-current"));
  if (link) {
    indicator.style.width = `${link.offsetWidth - 16}px`;
    indicator.style.transform = `translateX(${link.offsetLeft + 8}px)`;
    indicator.style.opacity = "1";
  } else {
    indicator.style.opacity = "0";
  }
  const chip = chips.find((a) => a.classList.contains("is-current"));
  if (chip) chip.scrollIntoView({ block: "nearest", inline: "nearest" });
}

// The text section lights up word by word as it passes a reading line. Colour only.
function splitWords() {
  document.querySelectorAll(".about-copy p").forEach((p) => {
    p.innerHTML = p.textContent.split(/(\s+)/).map((w) => (/^\s+$/.test(w) ? w : `<span data-word>${esc(w)}</span>`)).join("");
  });
  root.classList.add("scroll-fx");
}
const words = () => document.querySelectorAll("[data-word]");

let ticking = false;
function onScroll() {
  if (ticking) return;
  ticking = true;
  requestAnimationFrame(() => {
    ticking = false;
    const vh = window.innerHeight;
    updateCurrentSection();
    if (!reducedMotion.matches) {
      document.querySelectorAll("[data-settle]").forEach((el) => {
        const top = el.getBoundingClientRect().top;
        const s = Math.min(1, Math.max(0, (vh - top) / (vh * 0.3)));
        el.style.setProperty("--settle", s.toFixed(3));
      });
      const hero = $(".hero-content");
      const recede = Math.min(1, Math.max(0, window.scrollY / (hero.offsetHeight + 120)));
      hero.style.setProperty("--recede", recede.toFixed(3));
    }
    const lineY = vh * 0.62;
    words().forEach((w) => w.classList.toggle("is-lit", w.getBoundingClientRect().top < lineY));
  });
}

splitWords();
window.addEventListener("scroll", onScroll, { passive: true });
window.addEventListener("resize", () => { currentSection = null; onScroll(); });
onScroll();
// Enable the word fade one frame after the first state is set, so nothing fades in on load.
requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add("scroll-fx-ready")));

initMap();
loadWeather();
setInterval(() => { if (!document.hidden) loadWeather(); }, REFRESH_MS);
