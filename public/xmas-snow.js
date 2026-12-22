/* ==========================================================================
   JKHub Cloud Gaming — iOS Safari & Chrome Bulletproof GPU Christmas Snowfall
   Static CSS keyframes in jkhub-lobby.css + inline fallback for joykeyhub.html
   Promoted with translate3d(0,0,0) above #jkhub-app (-webkit-overflow-scrolling)
   ========================================================================== */
(function () {
  "use strict";

  if (window.__JKHUB_XMAS_SNOW_LOADED__) return;
  window.__JKHUB_XMAS_SNOW_LOADED__ = true;

  var CRYSTAL_SVG =
    '<svg viewBox="0 0 24 24" width="100%" height="100%" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round">' +
    '<line x1="12" y1="2" x2="12" y2="22"/>' +
    '<line x1="3.34" y1="7" x2="20.66" y2="17"/>' +
    '<line x1="20.66" y1="7" x2="3.34" y2="17"/>' +
    '<polyline points="9.5,4.5 12,7 14.5,4.5"/>' +
    '<polyline points="9.5,19.5 12,17 14.5,19.5"/>' +
    "</svg>";

  function ensureFallbackStyles() {
    if (document.getElementById("jk-xmas-snow-css")) return false;

    var style = document.createElement("style");
    style.id = "jk-xmas-snow-css";
    style.textContent =
      "@-webkit-keyframes jkHostSnowFall{" +
      "0%{-webkit-transform:translate3d(0,-10vh,0);transform:translate3d(0,-10vh,0);}" +
      "100%{-webkit-transform:translate3d(0,112vh,0);transform:translate3d(0,112vh,0);}}" +
      "@keyframes jkHostSnowFall{" +
      "0%{-webkit-transform:translate3d(0,-10vh,0);transform:translate3d(0,-10vh,0);}" +
      "100%{-webkit-transform:translate3d(0,112vh,0);transform:translate3d(0,112vh,0);}}" +
      "@-webkit-keyframes jkHostSwaySm{" +
      "0%{-webkit-transform:translate3d(-10px,0,0);transform:translate3d(-10px,0,0);}" +
      "100%{-webkit-transform:translate3d(10px,0,0);transform:translate3d(10px,0,0);}}" +
      "@keyframes jkHostSwaySm{" +
      "0%{-webkit-transform:translate3d(-10px,0,0);transform:translate3d(-10px,0,0);}" +
      "100%{-webkit-transform:translate3d(10px,0,0);transform:translate3d(10px,0,0);}}" +
      "@-webkit-keyframes jkHostSwayMd{" +
      "0%{-webkit-transform:translate3d(-18px,0,0);transform:translate3d(-18px,0,0);}" +
      "100%{-webkit-transform:translate3d(18px,0,0);transform:translate3d(18px,0,0);}}" +
      "@keyframes jkHostSwayMd{" +
      "0%{-webkit-transform:translate3d(-18px,0,0);transform:translate3d(-18px,0,0);}" +
      "100%{-webkit-transform:translate3d(18px,0,0);transform:translate3d(18px,0,0);}}" +
      "@-webkit-keyframes jkHostSwayLg{" +
      "0%{-webkit-transform:translate3d(-24px,0,0) rotate(0deg);transform:translate3d(-24px,0,0) rotate(0deg);}" +
      "100%{-webkit-transform:translate3d(24px,0,0) rotate(180deg);transform:translate3d(24px,0,0) rotate(180deg);}}" +
      "@keyframes jkHostSwayLg{" +
      "0%{-webkit-transform:translate3d(-24px,0,0) rotate(0deg);transform:translate3d(-24px,0,0) rotate(0deg);}" +
      "100%{-webkit-transform:translate3d(24px,0,0) rotate(180deg);transform:translate3d(24px,0,0) rotate(180deg);}}" +
      "#jk-xmas-snow{position:fixed;top:0;left:0;right:0;bottom:0;width:100%;height:100%;overflow:hidden;pointer-events:none;z-index:9350;user-select:none;-webkit-user-select:none;-webkit-transform:translate3d(0,0,0);transform:translate3d(0,0,0);isolation:isolate;}" +
      ".jk-hs-wrap{position:absolute;top:0;will-change:transform;-webkit-backface-visibility:hidden;backface-visibility:hidden;}" +
      ".jk-hs-flake{display:block;border-radius:9999px;will-change:transform;-webkit-backface-visibility:hidden;backface-visibility:hidden;}" +
      ".jk-hs-white{background:radial-gradient(circle,rgba(255,255,255,.98) 0%,rgba(255,255,255,.74) 42%,rgba(255,255,255,.18) 76%,rgba(255,255,255,0) 100%);}" +
      ".jk-hs-ice{background:radial-gradient(circle,rgba(224,246,255,.98) 0%,rgba(186,230,253,.74) 45%,rgba(186,230,253,.2) 78%,rgba(186,230,253,0) 100%);}" +
      ".jk-hs-crystal{display:flex;align-items:center;justify-content:center;color:rgba(235,248,255,.95);filter:drop-shadow(0 0 4px rgba(186,230,253,.58));}";
    (document.head || document.documentElement).appendChild(style);
    return true;
  }

  function buildAndAppend() {
    if (document.getElementById("jk-xmas-snow") || !document.body) return;

    var container = document.createElement("div");
    container.id = "jk-xmas-snow";
    container.setAttribute("aria-hidden", "true");

    var isSmall = (window.innerWidth || 390) < 640;
    var count = isSmall ? 40 : 52;
    var frag = document.createDocumentFragment();

    for (var i = 0; i < count; i++) {
      var roll = Math.random();
      var layer = roll > 0.82 ? 2 : roll > 0.4 ? 1 : 0;
      var isCrystal = layer === 2 && Math.random() < 0.55;

      var sizePx =
        layer === 0
          ? 3.2 + Math.random() * 2.4
          : layer === 1
            ? 5.5 + Math.random() * 3.4
            : isCrystal
              ? 13 + Math.random() * 6
              : 8.5 + Math.random() * 4.5;

      var fallDur =
        layer === 0
          ? 16 + Math.random() * 8
          : layer === 1
            ? 11.5 + Math.random() * 5.5
            : 8.5 + Math.random() * 4.5;

      var fallDelay = -Math.random() * fallDur;
      var swayDur = 3.4 + Math.random() * 3.6;
      var swayDelay = -Math.random() * swayDur;
      var swayAnim =
        layer === 0
          ? "jkHostSwaySm"
          : layer === 1
            ? "jkHostSwayMd"
            : "jkHostSwayLg";
      var opacity =
        layer === 0
          ? 0.36 + Math.random() * 0.24
          : layer === 1
            ? 0.52 + Math.random() * 0.28
            : 0.62 + Math.random() * 0.28;

      var wrap = document.createElement("span");
      wrap.className = "jk-hs-wrap";
      wrap.style.left = (Math.random() * 100).toFixed(2) + "%";
      var fallShorthand =
        "jkHostSnowFall " +
        fallDur.toFixed(2) +
        "s linear " +
        fallDelay.toFixed(2) +
        "s infinite";
      // Use inline !important so Moonlight index.js's
      // "@media (prefers-reduced-motion: reduce) { * { animation: none !important } }"
      // NEVER kills the snowfall on iOS Safari!
      wrap.style.setProperty("-webkit-animation", fallShorthand, "important");
      wrap.style.setProperty("animation", fallShorthand, "important");

      var flake = document.createElement("span");
      flake.className =
        "jk-hs-flake " +
        (isCrystal
          ? "jk-hs-crystal"
          : Math.random() < 0.38
            ? "jk-hs-ice"
            : "jk-hs-white");
      flake.style.width = sizePx.toFixed(1) + "px";
      flake.style.height = sizePx.toFixed(1) + "px";
      flake.style.opacity = opacity.toFixed(2);
      var swayShorthand =
        swayAnim +
        " " +
        swayDur.toFixed(2) +
        "s ease-in-out " +
        swayDelay.toFixed(2) +
        "s infinite alternate";
      flake.style.setProperty("-webkit-animation", swayShorthand, "important");
      flake.style.setProperty("animation", swayShorthand, "important");

      if (isCrystal) {
        flake.innerHTML = CRYSTAL_SVG;
      }

      wrap.appendChild(flake);
      frag.appendChild(wrap);
    }

    container.appendChild(frag);
    document.body.appendChild(container);
  }

  function mountSnowLayer() {
    var injected = ensureFallbackStyles();
    if (injected && typeof window.requestAnimationFrame === "function") {
      // Wait 1 frame so iOS WebKit parses dynamically injected @keyframes before applying animation
      window.requestAnimationFrame(buildAndAppend);
    } else {
      buildAndAppend();
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountSnowLayer, { once: true });
  } else {
    mountSnowLayer();
  }
})();
