// Runs before the stylesheet paints, so a dark-theme visitor never sees a light flash.
// A file rather than an inline script, so the CSP can forbid inline scripts.
(function () {
  var root = document.documentElement;
  var dark = false;
  try {
    var stored = localStorage.getItem("theme-mode");
    dark = stored === "dark" || (stored !== "light" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  } catch (e) {}
  root.setAttribute("data-theme", dark ? "dark" : "light");
  root.style.backgroundColor = dark ? "#101e20" : "#fbfcf9";
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", dark ? "#172b2e" : "#fbfcf9");
})();
