(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};

  var RAMPS = {
    gpp: [
      [0.0, [239, 232, 181]],
      [0.28, [176, 212, 146]],
      [0.62, [74, 158, 114]],
      [1.0, [17, 94, 72]]
    ],
    diverging: [
      [0.0, [186, 62, 43]],
      [0.32, [231, 149, 118]],
      [0.5, [245, 242, 232]],
      [0.72, [110, 179, 166]],
      [1.0, [23, 110, 102]]
    ],
    risk: [
      [0.0, [242, 238, 222]],
      [0.35, [235, 198, 118]],
      [0.7, [219, 121, 56]],
      [1.0, [168, 42, 42]]
    ],
    terrain: [
      [0.0, [34, 98, 72]],
      [0.28, [82, 156, 94]],
      [0.5, [196, 189, 104]],
      [0.72, [181, 122, 72]],
      [0.88, [139, 120, 112]],
      [1.0, [236, 240, 234]]
    ]
  };

  function clamp01(t) {
    if (!Number.isFinite(t)) return 0;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }

  function interpolateRamp(rampName, t) {
    var stops = RAMPS[rampName] || RAMPS.gpp;
    var clamped = clamp01(t);
    for (var i = 0; i < stops.length - 1; i += 1) {
      var p0 = stops[i][0];
      var c0 = stops[i][1];
      var p1 = stops[i + 1][0];
      var c1 = stops[i + 1][1];
      if (clamped >= p0 && clamped <= p1) {
        var f = (clamped - p0) / Math.max(1e-9, p1 - p0);
        return [
          Math.round(c0[0] + (c1[0] - c0[0]) * f),
          Math.round(c0[1] + (c1[1] - c0[1]) * f),
          Math.round(c0[2] + (c1[2] - c0[2]) * f)
        ];
      }
    }
    return stops[stops.length - 1][1].slice();
  }

  function rgbCss(rgb, alpha) {
    if (typeof alpha === "number" && alpha < 1) {
      return "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + alpha.toFixed(3) + ")";
    }
    return "rgb(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ")";
  }

  function normalizeDiverging(value, minVal, maxVal) {
    if (value <= 0) {
      var negSpan = Math.max(1e-9, Math.abs(minVal));
      return 0.5 - 0.5 * clamp01(Math.abs(value) / negSpan);
    }
    var posSpan = Math.max(1e-9, Math.abs(maxVal));
    return 0.5 + 0.5 * clamp01(value / posSpan);
  }

  function getValueColor(layerKey, value, rangeOverride, alpha) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
      return "rgba(140, 150, 145, 0.25)";
    }
    if (layerKey === "zone") {
      var z = root.ZONES && root.ZONES[Math.round(value)];
      return z ? z.color : "#7B8C85";
    }
    var layer = (root.LAYERS && root.LAYERS[layerKey]) || root.LAYERS.obs;
    var bounds = rangeOverride || layer.range || [0, 1];
    var minV = bounds[0];
    var maxV = bounds[1];
    var t = layer.cmap === "diverging"
      ? normalizeDiverging(value, minV, maxV)
      : (value - minV) / Math.max(1e-9, maxV - minV);
    return rgbCss(interpolateRamp(layer.cmap, t), alpha);
  }

  function getRampCssGradient(cmapName) {
    var stops = RAMPS[cmapName] || RAMPS.gpp;
    var parts = stops.map(function (s) {
      return rgbCss(s[1]) + " " + Math.round(s[0] * 100) + "%";
    });
    return "linear-gradient(90deg, " + parts.join(", ") + ")";
  }

  function formatValue(layerKey, value) {
    if (value === null || value === undefined || !Number.isFinite(value)) return "—";
    if (layerKey === "zone") {
      var z = root.ZONES && root.ZONES[Math.round(value)];
      return z ? z.short : String(value);
    }
    if (layerKey === "si") return value.toFixed(4);
    if (layerKey === "risk") return (value * 100).toFixed(1) + "%";
    return value.toFixed(1);
  }

  root.Colormaps = {
    interpolateRamp: interpolateRamp,
    getValueColor: getValueColor,
    getRampCssGradient: getRampCssGradient,
    formatValue: formatValue,
    rgbCss: rgbCss
  };
})(typeof window !== "undefined" ? window : globalThis);
