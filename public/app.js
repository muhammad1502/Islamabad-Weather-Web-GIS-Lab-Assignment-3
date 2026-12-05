// Islamabad Weather Watch: current weather at three places from the Open-Meteo API, on a MapLibre GL JS map.
"use strict";

// The three monitored places. Coordinates are from OpenStreetMap.
const PLACES = [
  { id: "pir-sohawa", name: "Pir Sohawa", area: "Margalla Hills", lat: 33.7841, lng: 73.1102,
    about: "Ridge-top viewpoint on the Margalla Hills, above the city." },
  { id: "faisal-mosque", name: "Faisal Mosque", area: "Shah Faisal Avenue, E-8", lat: 33.7300, lng: 73.0373,
    about: "At the foot of the hills, at the north end of the city." },
  { id: "rawal-lake", name: "Lake View Park", area: "Rawal Lake", lat: 33.6926, lng: 73.1216,
    about: "On the shore of the Rawal Lake reservoir, east of the city." }
];

const API_BASE = "https://api.open-meteo.com/v1/forecast";
const CURRENT_FIELDS = ["temperature_2m", "relative_humidity_2m", "wind_speed_10m", "wind_direction_10m", "weather_code"];
const REFRESH_MS = 15 * 60 * 1000; // Open-Meteo updates "current" values every 15 minutes

// Palette: Wind Meadow. Temperature ramp from coolest (pale sage) to warmest (deep ink).
const RAMP = ["#c8d8c1", "#87b4a8", "#4f7a77", "#23474e", "#101e20"];

const apiUrl = (() => {
  const params = new URLSearchParams({
    latitude: PLACES.map((p) => p.lat.toFixed(4)).join(","),
    longitude: PLACES.map((p) => p.lng.toFixed(4)).join(","),
    current: CURRENT_FIELDS.join(","),
    timezone: "Asia/Karachi"
  });
  return `${API_BASE}?${params.toString().replace(/%2C/g, ",").replace(/%2F/g, "/")}`;
})();

// WMO weather interpretation codes used by Open-Meteo.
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

// ---------- Theme ----------
const systemDark = window.matchMedia("(prefers-color-scheme: dark)");
const currentTheme = () => root.dataset.theme || (systemDark.matches ? "dark" : "light");
function syncThemeButton() {
  const dark = currentTheme() === "dark";
  const btn = $(".theme-toggle");
  btn.setAttribute("aria-label", dark ? "Switch to light mode" : "Switch to dark mode");
  btn.setAttribute("aria-pressed", String(dark));
}
$(".theme-toggle").addEventListener("click", () => {
  root.dataset.theme = currentTheme() === "dark" ? "light" : "dark";
  try { localStorage.setItem("islamabad-weather-theme", root.dataset.theme); } catch (e) {}
  syncThemeButton();
  applyBasemap();
});
systemDark.addEventListener("change", () => { if (!root.dataset.theme) { syncThemeButton(); applyBasemap(); } });
syncThemeButton();

// ---------- Colour helpers ----------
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
const textOn = (hex) => (luminance(hex) > 0.3 ? "#101e20" : "#f1f5ec");

// ---------- Map ----------
const STYLES = { light: "https://tiles.openfreemap.org/styles/positron", dark: "https://tiles.openfreemap.org/styles/dark" };
// Recolour the basemap with the palette so the markers stay the focus.
const TINTS = {
  light: { background: "#f1f5ec", water: "#c3d9d3", park: "#dfe8d7", landcover_wood: "#dbe6d2", landuse_residential: "#ecf0e6", building: "#e3e8de" },
  dark: { background: "#101e20", water: "#1a3438", park: "#15282a", landcover_wood: "#152a2b", landuse_residential: "#122224", building: "#18292b" }
};

const FIT_PADDING = { top: 90, bottom: 90, left: 80, right: 80 };
let map = null;
let styleTheme = null;
const markers = new Map();
let readings = new Map();

function tintBasemap(theme) {
  const tint = TINTS[theme];
  for (const [id, colour] of Object.entries(tint)) {
    const layer = map.getLayer(id);
    if (!layer) continue;
    const prop = layer.type === "background" ? "background-color" : layer.type === "fill" ? "fill-color" : null;
    if (prop) map.setPaintProperty(id, prop, colour);
  }
}

function applyBasemap() {
  if (!map) return;
  const theme = currentTheme();
  if (theme === styleTheme) return;
  styleTheme = theme;
  map.setStyle(STYLES[theme]);
}

function initMap() {
  if (!window.maplibregl) {
    showMapError("The map library could not be loaded. Check your connection and reload the page.");
    return;
  }
  styleTheme = currentTheme();
  const bounds = new maplibregl.LngLatBounds();
  PLACES.forEach((p) => bounds.extend([p.lng, p.lat]));
  map = new maplibregl.Map({
    container: "map",
    style: STYLES[styleTheme],
    bounds,
    fitBoundsOptions: { padding: FIT_PADDING },
    attributionControl: { compact: true },
    cooperativeGestures: false
  });
  // Fit again once the map has its final size, so all three markers are in view.
  map.once("load", () => map.fitBounds(bounds, { padding: FIT_PADDING, duration: 0 }));
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "top-right");
  map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");
  map.on("style.load", () => tintBasemap(styleTheme));
  // The dark style asks for a pattern image that its sprite does not include; give it a transparent pixel.
  map.on("styleimagemissing", (e) => { if (!map.hasImage(e.id)) map.addImage(e.id, { width: 1, height: 1, data: new Uint8Array(4) }); });
  map.on("error", (e) => { if (e && e.error && /style/i.test(String(e.error.message))) showMapError("The basemap could not be loaded. The markers still work."); });
  PLACES.forEach(addMarker);
}

function addMarker(place) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "wx-marker is-loading";
  el.setAttribute("aria-label", `${place.name}: loading`);
  el.innerHTML = `<span class="wx-dot"><span class="wx-temp">…</span></span><span class="wx-name">${esc(place.name)}</span>`;

  const popup = new maplibregl.Popup({ offset: { bottom: [0, -34], top: [0, 8], left: [24, -10], right: [-24, -10] }, maxWidth: "300px", closeButton: true, focusAfterOpen: false })
    .setHTML(popupHtml(place));
  const marker = new maplibregl.Marker({ element: el, anchor: "center" }).setLngLat([place.lng, place.lat]).setPopup(popup).addTo(map);
  popup.on("open", () => highlight(place.id, true));
  popup.on("close", () => highlight(place.id, false));
  markers.set(place.id, { marker, popup, el });
}

function popupHtml(place) {
  const r = readings.get(place.id);
  if (!r) {
    return `<div class="pop"><p class="pop-area">${esc(place.area)}</p><h3>${esc(place.name)}</h3><p class="pop-empty">${lastError ? "Weather data is not available right now." : "Loading current weather…"}</p></div>`;
  }
  const dir = COMPASS[Math.round(r.windDir / 22.5) % 16];
  return `<div class="pop">
    <p class="pop-area">${esc(place.area)}</p>
    <h3>${esc(place.name)}</h3>
    <p class="pop-sky">${esc(WMO[r.code] || "Current conditions")}</p>
    <dl class="pop-stats">
      <div class="pop-temp" style="--c:${r.colour};--t:${textOn(r.colour)}"><dt>Temperature</dt><dd>${r.temp.toFixed(1)}<span>°C</span></dd></div>
      <div><dt>Relative humidity</dt><dd>${Math.round(r.rh)}<span>%</span></dd><div class="bar" aria-hidden="true"><i style="width:${Math.min(100, r.rh)}%"></i></div></div>
      <div><dt>Wind speed</dt><dd>${r.wind.toFixed(1)}<span>km/h</span></dd><p class="pop-dir"><svg viewBox="0 0 24 24" width="13" height="13" style="transform:rotate(${(r.windDir + 180) % 360}deg)" aria-hidden="true"><path fill="currentColor" d="M12 2 6 20l6-4 6 4-6-18Z"/></svg>from ${dir} (${Math.round(r.windDir)}°)</p></div>
    </dl>
    <p class="pop-meta">${place.lat.toFixed(4)}° N, ${place.lng.toFixed(4)}° E · model elevation ${Math.round(r.elevation)} m<br>Observed ${esc(r.timeLabel)} PKT</p>
  </div>`;
}

function highlight(id, on) {
  const card = document.querySelector(`.place[data-id="${id}"]`);
  if (card) card.classList.toggle("is-active", on);
  const m = markers.get(id);
  if (m) m.el.classList.toggle("is-active", on);
}

function showMapError(msg) {
  const box = $("#map-error");
  box.textContent = msg;
  box.hidden = false;
}

// ---------- Side panel ----------
function renderCards() {
  const list = $("#places");
  list.innerHTML = PLACES.map((p, i) => {
    const r = readings.get(p.id);
    const swatch = r ? `style="--c:${r.colour};--t:${textOn(r.colour)}"` : "";
    return `<li class="place${r ? "" : " is-loading"}" data-id="${p.id}">
      <button type="button" class="place-btn" aria-label="Show ${esc(p.name)} on the map">
        <span class="place-temp" ${swatch}>${r ? `${r.temp.toFixed(1)}°` : "–"}</span>
        <span class="place-text">
          <span class="place-name"><span class="place-num">${i + 1}</span>${esc(p.name)}</span>
          <span class="place-area">${esc(p.area)}</span>
          <span class="place-stats">${r ? `<span>RH ${Math.round(r.rh)}%</span><span>Wind ${r.wind.toFixed(1)} km/h</span>` : `<span>${lastError ? "No data" : "Loading…"}</span>`}</span>
        </span>
      </button>
    </li>`;
  }).join("");
  list.querySelectorAll(".place").forEach((li) => {
    li.querySelector("button").addEventListener("click", () => focusPlace(li.dataset.id));
  });
}

function focusPlace(id) {
  const place = PLACES.find((p) => p.id === id);
  const m = markers.get(id);
  if (!map || !place || !m) return;
  markers.forEach((other, key) => { if (key !== id && other.popup.isOpen()) other.popup.remove(); });
  map.flyTo({ center: [place.lng, place.lat], zoom: Math.max(map.getZoom(), 12.2), offset: [0, 120], speed: 1.2, essential: true });
  if (!m.popup.isOpen()) m.marker.togglePopup();
  if (window.matchMedia("(max-width: 860px)").matches) $("#map").scrollIntoView({ behavior: "smooth", block: "start" });
}

function updateMarkers() {
  markers.forEach(({ el, popup }, id) => {
    const place = PLACES.find((p) => p.id === id);
    const r = readings.get(id);
    el.classList.toggle("is-loading", !r);
    el.classList.toggle("is-missing", !r && !!lastError);
    const temp = el.querySelector(".wx-temp");
    if (r) {
      el.style.setProperty("--c", r.colour);
      el.style.setProperty("--t", textOn(r.colour));
      temp.textContent = `${Math.round(r.temp)}°`;
      el.setAttribute("aria-label", `${place.name}: ${r.temp.toFixed(1)} °C, humidity ${Math.round(r.rh)} %, wind ${r.wind.toFixed(1)} km/h. Open details`);
    } else {
      temp.textContent = lastError ? "!" : "…";
    }
    popup.setHTML(popupHtml(place));
  });
}

// ---------- Data ----------
let lastError = null;
let loading = false;

async function loadWeather() {
  if (loading) return;
  loading = true;
  setStatus("loading", "Loading current weather…");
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
    renderCards();
    updateMarkers();
  }
}

function formatTime(iso) {
  // Open-Meteo returns local time (Asia/Karachi) without an offset, e.g. 2026-12-05T21:30.
  const [d, t] = iso.split("T");
  const [y, m, day] = d.split("-").map(Number);
  const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  return `${day} ${months[m - 1]} ${y}, ${t}`;
}

function setStatus(state, text) {
  $(".status").dataset.state = state;
  $("#status-text").textContent = text;
  $("#refresh").disabled = state === "loading";
}

// ---------- Wire up ----------
$("#api-url").textContent = apiUrl;
$("#copy-url").addEventListener("click", async (e) => {
  const btn = e.currentTarget;
  try {
    await navigator.clipboard.writeText(apiUrl);
    btn.textContent = "Copied";
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("#api-url"));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    btn.textContent = "Selected";
  }
  setTimeout(() => { btn.textContent = "Copy"; }, 1600);
});
$("#refresh").addEventListener("click", loadWeather);

renderCards();
initMap();
loadWeather();
setInterval(() => { if (!document.hidden) loadWeather(); }, REFRESH_MS);
