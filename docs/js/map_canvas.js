(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};

  function drawRoundedRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r || 0, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
    ctx.beginPath();
    if (typeof ctx.roundRect === "function") {
      ctx.roundRect(x, y, w, h, radius);
      return;
    }
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function getThemeColors(theme) {
    if (theme === "dark") {
      return {
        bg: "#0F1716",
        grid: "rgba(230, 240, 236, 0.08)",
        axis: "#8BA199",
        text: "#E6F0EC",
        muted: "#8BA199",
        hotspotStroke: "#FF8970",
        selectStroke: "#F0B84C",
        selectGlow: "rgba(240, 184, 76, 0.35)",
        stationFill: "#FFFFFF",
        stationStroke: "#131D1B",
        badgeBg: "rgba(19, 29, 27, 0.90)",
        badgeBorder: "rgba(140, 161, 154, 0.25)",
        basinShadow: "rgba(0, 0, 0, 0.42)"
      };
    }
    return {
      bg: "#F6F5F0",
      grid: "rgba(22, 38, 33, 0.085)",
      axis: "#53675F",
      text: "#162621",
      muted: "#53675F",
      hotspotStroke: "#A82E1B",
      selectStroke: "#162621",
      selectGlow: "rgba(21, 107, 82, 0.28)",
      stationFill: "#162621",
      stationStroke: "#FFFFFF",
      badgeBg: "rgba(255, 255, 255, 0.92)",
      badgeBorder: "rgba(22, 38, 33, 0.14)",
      basinShadow: "rgba(18, 34, 28, 0.12)"
    };
  }

  function createBasinMap(options) {
    var canvas = options.canvas;
    var tooltip = options.tooltip;
    var dataset = options.dataset;
    var onSelectCell = options.onSelectCell || function () {};
    var ctx = canvas.getContext("2d");

    var tooltipFollower = root.Motion
      ? root.Motion.createTooltipFollower(tooltip)
      : { show: function () {}, hide: function () {} };

    var bounds = dataset.meta.bounds;
    var midLat = (bounds.minLat + bounds.maxLat) * 0.5;
    var cosLat = Math.cos((midLat * Math.PI) / 180);

    var state = {
      activeLayer: "obs",
      matchedSet: null,
      highlightHotspots: true,
      selectedIndex: -1,
      showGraticule: true,
      showStations: true,
      customLayer: null,
      demData: null,
      demCanvas: null,
      theme: "light"
    };

    var view = { zoom: 1, panX: 0, panY: 0 };
    var drag = { active: false, moved: false, startX: 0, startY: 0, basePanX: 0, basePanY: 0 };

    var defaultDemImg = new Image();
    var defaultDemReady = false;
    defaultDemImg.onload = function () {
      defaultDemReady = true;
      if (state.activeLayer === "dem") render();
    };
    defaultDemImg.src = "dem_assets/huaihe_wjb_dem_90_preview.png";

    function buildDemOffscreen(demData) {
      if (!demData) return null;
      var off = document.createElement("canvas");
      off.width = demData.ncols;
      off.height = demData.nrows;
      var octx = off.getContext("2d");
      var img = octx.createImageData(demData.ncols, demData.nrows);
      for (var i = 0; i < demData.values.length; i += 1) {
        var v = demData.values[i];
        var p = i * 4;
        if (!Number.isFinite(v) || v === demData.nodata) {
          img.data[p + 3] = 0;
          continue;
        }
        var t = (v - demData.min) / Math.max(1e-6, demData.max - demData.min);
        var rgb = root.Colormaps.interpolateRamp("terrain", t);
        img.data[p] = rgb[0];
        img.data[p + 1] = rgb[1];
        img.data[p + 2] = rgb[2];
        img.data[p + 3] = 245;
      }
      octx.putImageData(img, 0, 0);
      return off;
    }

    function getMetricRange(layerKey) {
      var stats = dataset.meta.layerStats && dataset.meta.layerStats[layerKey];
      var fallback = (root.LAYERS[layerKey] && root.LAYERS[layerKey].range) || [0, 1];
      if (!stats) return fallback;
      if (layerKey === "err") {
        var m = Math.max(Math.abs(stats.p5), Math.abs(stats.p95), 25);
        return [-Math.ceil(m), Math.ceil(m)];
      }
      if (layerKey === "si") {
        return [Math.min(-0.014, stats.p5 * 2.2), Math.max(0.045, stats.p95)];
      }
      if (layerKey === "risk") {
        return [Math.max(0, stats.p5), Math.min(0.62, stats.max)];
      }
      if (layerKey === "obs" || layerKey === "pred") {
        return [Math.floor(stats.p5), Math.ceil(stats.p95)];
      }
      return fallback;
    }

    function getProjection(w, h) {
      var pad = 34;
      var activeBounds = (state.customLayer && state.customLayer.bounds) ? {
        minLon: Math.min(bounds.minLon, state.customLayer.bounds.minLon),
        maxLon: Math.max(bounds.maxLon, state.customLayer.bounds.maxLon),
        minLat: Math.min(bounds.minLat, state.customLayer.bounds.minLat),
        maxLat: Math.max(bounds.maxLat, state.customLayer.bounds.maxLat)
      } : bounds;

      var spanX = Math.max(0.5, (activeBounds.maxLon - activeBounds.minLon) * cosLat);
      var spanY = Math.max(0.5, activeBounds.maxLat - activeBounds.minLat);
      var fitScale = Math.min((w - pad * 2) / spanX, (h - pad * 2) / spanY);
      var pxPerDeg = fitScale * view.zoom;

      var centerLon = (activeBounds.minLon + activeBounds.maxLon) * 0.5;
      var centerLat = (activeBounds.minLat + activeBounds.maxLat) * 0.5;
      var cx = w * 0.5 + view.panX;
      var cy = h * 0.5 + view.panY;

      return {
        bounds: activeBounds,
        pxPerDeg: pxPerDeg,
        toScreen: function (lon, lat) {
          return [
            cx + (lon - centerLon) * cosLat * pxPerDeg,
            cy - (lat - centerLat) * pxPerDeg
          ];
        },
        toGeo: function (sx, sy) {
          return [
            centerLon + (sx - cx) / (cosLat * pxPerDeg),
            centerLat - (sy - cy) / pxPerDeg
          ];
        }
      };
    }

    function drawScaleAndNorth(c, w, h, proj, colors) {
      var kmPerDeg = 111.32 * cosLat;
      var pxPerKm = proj.pxPerDeg / kmPerDeg;
      var targetKm = pxPerKm * 100 > 130 ? 50 : pxPerKm * 100 < 50 ? 200 : 100;
      var barPx = targetKm * pxPerKm;

      var x0 = 18;
      var y0 = h - 18;
      c.save();
      c.fillStyle = colors.badgeBg;
      c.strokeStyle = colors.badgeBorder;
      c.lineWidth = 1;
      drawRoundedRect(c, x0 - 8, y0 - 20, barPx + 44, 28, 6);
      c.fill();
      c.stroke();

      c.strokeStyle = colors.text;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(x0, y0 - 4);
      c.lineTo(x0 + barPx, y0 - 4);
      c.moveTo(x0, y0 - 9);
      c.lineTo(x0, y0 - 4);
      c.moveTo(x0 + barPx, y0 - 9);
      c.lineTo(x0 + barPx, y0 - 4);
      c.stroke();

      c.fillStyle = colors.text;
      c.font = "600 11px Consolas, monospace";
      c.fillText(targetKm + " km", x0 + barPx + 6, y0 - 3);

      var nx = w - 28;
      var ny = 30;
      c.fillStyle = colors.badgeBg;
      c.beginPath();
      c.arc(nx, ny, 15, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = colors.badgeBorder;
      c.lineWidth = 1;
      c.stroke();

      c.fillStyle = colors.text;
      c.beginPath();
      c.moveTo(nx, ny - 10);
      c.lineTo(nx + 5, ny + 3);
      c.lineTo(nx, ny);
      c.lineTo(nx - 5, ny + 3);
      c.closePath();
      c.fill();
      c.font = "700 9px Segoe UI, sans-serif";
      c.textAlign = "center";
      c.fillText("N", nx, ny + 12);
      c.restore();
    }

    function drawIntoContext(c, w, h) {
      var colors = getThemeColors(state.theme);
      c.clearRect(0, 0, w, h);
      c.fillStyle = colors.bg;
      c.fillRect(0, 0, w, h);

      var proj = getProjection(w, h);

      if (state.showGraticule) {
        c.save();
        c.strokeStyle = colors.grid;
        c.fillStyle = colors.axis;
        c.lineWidth = 1;
        c.font = "10.5px Consolas, monospace";

        var lonStart = Math.floor(proj.bounds.minLon);
        var lonEnd = Math.ceil(proj.bounds.maxLon);
        for (var lo = lonStart; lo <= lonEnd; lo += 2) {
          var pTop = proj.toScreen(lo, proj.bounds.maxLat + 0.5);
          var pBot = proj.toScreen(lo, proj.bounds.minLat - 0.5);
          c.beginPath();
          c.moveTo(pTop[0], 0);
          c.lineTo(pBot[0], h);
          c.stroke();
          if (pTop[0] > 30 && pTop[0] < w - 40) {
            c.fillText(lo + "°E", pTop[0] + 3, h - 8);
          }
        }

        var latStart = Math.floor(proj.bounds.minLat);
        var latEnd = Math.ceil(proj.bounds.maxLat);
        for (var la = latStart; la <= latEnd; la += 2) {
          var pLeft = proj.toScreen(proj.bounds.minLon - 0.5, la);
          c.beginPath();
          c.moveTo(0, pLeft[1]);
          c.lineTo(w, pLeft[1]);
          c.stroke();
          if (pLeft[1] > 28 && pLeft[1] < h - 34) {
            c.fillText(la + "°N", 8, pLeft[1] - 4);
          }
        }
        c.restore();
      }

      if (state.activeLayer === "dem") {
        var imgSource = state.demCanvas || (defaultDemReady ? defaultDemImg : null);
        if (imgSource) {
          var iw = imgSource.width || imgSource.naturalWidth;
          var ih = imgSource.height || imgSource.naturalHeight;
          var pad = 42;
          var scale = Math.min((w - pad * 2) / iw, (h - pad * 2) / ih) * view.zoom;
          var dw = iw * scale;
          var dh = ih * scale;
          var dx = (w - dw) * 0.5 + view.panX;
          var dy = (h - dh) * 0.5 + view.panY;

          c.save();
          c.shadowColor = "rgba(0,0,0,0.20)";
          c.shadowBlur = 20;
          c.drawImage(imgSource, dx, dy, dw, dh);
          c.shadowBlur = 0;
          c.strokeStyle = colors.badgeBorder;
          c.lineWidth = 1.2;
          c.strokeRect(dx, dy, dw, dh);
          c.restore();
        }
        drawScaleAndNorth(c, w, h, proj, colors);
        return;
      }

      var cells = dataset.cells;
      var cellDeg = dataset.meta.cellDeg || 0.08;
      var cw = Math.max(2.2, cellDeg * cosLat * proj.pxPerDeg + 0.85);
      var ch = Math.max(2.2, cellDeg * proj.pxPerDeg + 0.85);
      var range = getMetricRange(state.activeLayer);
      var metricIdx = root.COL_INDEX[state.activeLayer];

      // Cartographic figure-ground halo underneath basin cells
      c.save();
      c.fillStyle = colors.basinShadow;
      for (var s0 = 0; s0 < cells.length; s0 += 2) {
        var sc = cells[s0];
        var spt0 = proj.toScreen(sc[0], sc[1]);
        if (spt0[0] < -cw || spt0[0] > w + cw || spt0[1] < -ch || spt0[1] > h + ch) continue;
        c.fillRect(spt0[0] - cw * 0.5 + 2, spt0[1] - ch * 0.5 + 3, cw * 1.15, ch * 1.15);
      }
      c.restore();

      var hotspotCoords = [];
      for (var i = 0; i < cells.length; i += 1) {
        var cell = cells[i];
        var val = cell[metricIdx];
        var pt = proj.toScreen(cell[0], cell[1]);
        if (pt[0] < -cw || pt[0] > w + cw || pt[1] < -ch || pt[1] > h + ch) continue;

        var isMatched = !state.matchedSet || state.matchedSet.has(i);
        var alpha = isMatched ? 0.96 : 0.14;
        c.fillStyle = root.Colormaps.getValueColor(state.activeLayer, val, range, alpha);
        c.fillRect(pt[0] - cw * 0.5, pt[1] - ch * 0.5, cw, ch);

        if (state.highlightHotspots && state.activeLayer === "si" && isMatched && cell[11] !== null && cell[11] < 0) {
          hotspotCoords.push(pt);
        }
      }

      if (hotspotCoords.length > 0 && cw >= 3) {
        c.save();
        c.strokeStyle = colors.hotspotStroke;
        c.lineWidth = 0.85;
        for (var k = 0; k < hotspotCoords.length; k += 1) {
          var hp = hotspotCoords[k];
          c.strokeRect(hp[0] - cw * 0.5, hp[1] - ch * 0.5, cw, ch);
        }
        c.restore();
      }

      if (state.customLayer && state.customLayer.points.length) {
        var cl = state.customLayer;
        var ptR = Math.max(3, Math.min(7, cw * 0.6));
        for (var q = 0; q < cl.points.length; q += 1) {
          var cp = cl.points[q];
          var sp = proj.toScreen(cp[0], cp[1]);
          var t = (cp[2] - cl.min) / Math.max(1e-9, cl.max - cl.min);
          var rgb = root.Colormaps.interpolateRamp("risk", t);
          c.fillStyle = root.Colormaps.rgbCss(rgb, 0.92);
          c.beginPath();
          c.arc(sp[0], sp[1], ptR, 0, Math.PI * 2);
          c.fill();
          c.strokeStyle = "rgba(255,255,255,0.82)";
          c.lineWidth = 0.9;
          c.stroke();
        }
      }

      if (state.showStations && root.PRESETS) {
        c.save();
        c.font = "600 11px 'Microsoft YaHei', sans-serif";
        for (var s = 0; s < root.PRESETS.length; s += 1) {
          var st = root.PRESETS[s];
          var spt = proj.toScreen(st.lon, st.lat);
          c.fillStyle = colors.stationFill;
          c.strokeStyle = colors.stationStroke;
          c.lineWidth = 1.6;
          c.beginPath();
          c.arc(spt[0], spt[1], 4.2, 0, Math.PI * 2);
          c.fill();
          c.stroke();

          var tw = c.measureText(st.short).width + 12;
          c.fillStyle = colors.badgeBg;
          c.strokeStyle = colors.badgeBorder;
          c.lineWidth = 0.9;
          drawRoundedRect(c, spt[0] + 7, spt[1] - 10, tw, 18, 9);
          c.fill();
          c.stroke();
          c.fillStyle = colors.text;
          c.fillText(st.short, spt[0] + 13, spt[1] + 3);
        }
        c.restore();
      }

      if (state.selectedIndex >= 0 && cells[state.selectedIndex]) {
        var sel = cells[state.selectedIndex];
        var selPt = proj.toScreen(sel[0], sel[1]);
        var ringR = Math.max(7.5, cw * 0.95);
        c.save();
        c.strokeStyle = colors.selectGlow;
        c.lineWidth = 5;
        c.beginPath();
        c.arc(selPt[0], selPt[1], ringR + 3.5, 0, Math.PI * 2);
        c.stroke();

        c.strokeStyle = colors.selectStroke;
        c.lineWidth = 2;
        c.beginPath();
        c.arc(selPt[0], selPt[1], ringR, 0, Math.PI * 2);
        c.stroke();

        c.strokeStyle = "#F0B84C";
        c.lineWidth = 1.6;
        c.beginPath();
        c.moveTo(selPt[0] - 13, selPt[1]); c.lineTo(selPt[0] - 5, selPt[1]);
        c.moveTo(selPt[0] + 5, selPt[1]); c.lineTo(selPt[0] + 13, selPt[1]);
        c.moveTo(selPt[0], selPt[1] - 13); c.lineTo(selPt[0], selPt[1] - 5);
        c.moveTo(selPt[0], selPt[1] + 5); c.lineTo(selPt[0], selPt[1] + 13);
        c.stroke();
        c.restore();
      }

      drawScaleAndNorth(c, w, h, proj, colors);
    }

    function render() {
      var rect = canvas.getBoundingClientRect();
      if (rect.width < 10 || rect.height < 10) return;
      var dpr = global.devicePixelRatio || 1;
      var bw = Math.floor(rect.width * dpr);
      var bh = Math.floor(rect.height * dpr);
      if (canvas.width !== bw || canvas.height !== bh) {
        canvas.width = bw;
        canvas.height = bh;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawIntoContext(ctx, rect.width, rect.height);
    }

    function updateTooltip(clientX, clientY) {
      if (!tooltip || state.activeLayer === "dem") {
        tooltipFollower.hide();
        return;
      }
      var rect = canvas.getBoundingClientRect();
      var sx = clientX - rect.left;
      var sy = clientY - rect.top;
      var proj = getProjection(rect.width, rect.height);
      var geo = proj.toGeo(sx, sy);
      var hit = root.Engine.findNearestCell(dataset.cells, geo[0], geo[1]);
      if (!hit.cell || hit.distKm > 18) {
        tooltipFollower.hide();
        return;
      }

      var c = hit.cell;
      var layerMeta = root.LAYERS[state.activeLayer];
      var valStr = root.Colormaps.formatValue(state.activeLayer, c[root.COL_INDEX[state.activeLayer]]);
      var zoneInfo = root.ZONES[c[5]];
      var siText = c[11] !== null ? c[11].toFixed(4) : "—";
      var riskText = c[12] !== null ? (c[12] * 100).toFixed(1) + "%" : "—";

      tooltip.innerHTML =
        "<strong class='mono'>" + c[1].toFixed(2) + "°N, " + c[0].toFixed(2) + "°E</strong>" +
        '<div class="map-tooltip-row"><span>' + layerMeta.shortTitle + '</span><b class="mono">' + valStr + "</b></div>" +
        '<div class="map-tooltip-row"><span>主导分区</span><span>' + (zoneInfo ? zoneInfo.short : "—") + "</span></div>" +
        '<div class="map-tooltip-row"><span>协同指数 SI</span><span class="mono">' + siText + "</span></div>" +
        '<div class="map-tooltip-row"><span>VPD 风险</span><span class="mono">' + riskText + "</span></div>";

      var tx = Math.min(rect.width - 210, sx + 14);
      var ty = Math.max(8, Math.min(rect.height - 118, sy + 14));
      tooltipFollower.show(tx, ty);
    }

    canvas.addEventListener("mousedown", function (e) {
      drag.active = true;
      drag.moved = false;
      drag.startX = e.clientX;
      drag.startY = e.clientY;
      drag.basePanX = view.panX;
      drag.basePanY = view.panY;
      canvas.classList.add("is-dragging");
      tooltipFollower.hide();
    });

    global.addEventListener("mousemove", function (e) {
      if (!drag.active) return;
      var dx = e.clientX - drag.startX;
      var dy = e.clientY - drag.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) drag.moved = true;
      view.panX = drag.basePanX + dx;
      view.panY = drag.basePanY + dy;
      render();
    });

    global.addEventListener("mouseup", function () {
      if (drag.active) {
        drag.active = false;
        canvas.classList.remove("is-dragging");
      }
    });

    canvas.addEventListener("mousemove", function (e) {
      if (drag.active) return;
      updateTooltip(e.clientX, e.clientY);
    });

    canvas.addEventListener("mouseleave", function () {
      tooltipFollower.hide();
    });

    canvas.addEventListener("click", function (e) {
      if (drag.moved || state.activeLayer === "dem") return;
      var rect = canvas.getBoundingClientRect();
      var proj = getProjection(rect.width, rect.height);
      var geo = proj.toGeo(e.clientX - rect.left, e.clientY - rect.top);
      var hit = root.Engine.findNearestCell(dataset.cells, geo[0], geo[1]);
      if (hit.cell && hit.distKm <= 25) {
        state.selectedIndex = hit.index;
        render();
        onSelectCell(hit.index, hit.cell);
      }
    });

    canvas.addEventListener("wheel", function (e) {
      e.preventDefault();
      var factor = e.deltaY < 0 ? 1.15 : 0.87;
      view.zoom = Math.max(0.85, Math.min(6.0, view.zoom * factor));
      render();
    }, { passive: false });

    global.addEventListener("resize", render);

    function getSnapshotDataUrl(title, subtitle) {
      var off = document.createElement("canvas");
      var ew = 1200;
      var eh = 760;
      off.width = ew;
      off.height = eh;
      var octx = off.getContext("2d");
      var colors = getThemeColors(state.theme);

      octx.fillStyle = state.theme === "dark" ? "#131D1B" : "#FFFFFF";
      octx.fillRect(0, 0, ew, eh);

      octx.fillStyle = colors.text;
      octx.font = "700 20px 'Microsoft YaHei', sans-serif";
      octx.fillText(title || root.SOFTWARE_NAME, 28, 36);
      octx.fillStyle = colors.muted;
      octx.font = "13px 'Microsoft YaHei', sans-serif";
      octx.fillText(subtitle || "", 28, 60);

      octx.save();
      octx.translate(24, 78);
      octx.beginPath();
      octx.rect(0, 0, ew - 48, eh - 108);
      octx.clip();
      drawIntoContext(octx, ew - 48, eh - 108);
      octx.restore();

      octx.strokeStyle = colors.badgeBorder;
      octx.strokeRect(24, 78, ew - 48, eh - 108);

      octx.fillStyle = colors.muted;
      octx.font = "12px Consolas, monospace";
      octx.fillText(root.SHORT_NAME + " · 导出时间: " + new Date().toLocaleString("zh-CN"), 28, eh - 12);

      return off.toDataURL("image/png");
    }

    function exportPng(title, subtitle) {
      var url = getSnapshotDataUrl(title, subtitle);
      var a = document.createElement("a");
      a.href = url;
      a.download = "HuaiEcoHydro_" + state.activeLayer + "_" + new Date().toISOString().slice(0, 10) + ".png";
      a.click();
    }

    return {
      setState: function (partial) {
        Object.keys(partial).forEach(function (k) {
          if (k === "demData") {
            state.demData = partial.demData;
            state.demCanvas = buildDemOffscreen(partial.demData);
          } else {
            state[k] = partial[k];
          }
        });
        render();
      },
      getMetricRange: getMetricRange,
      resetView: function () {
        view.zoom = 1;
        view.panX = 0;
        view.panY = 0;
        render();
      },
      zoomBy: function (factor) {
        view.zoom = Math.max(0.85, Math.min(6.0, view.zoom * factor));
        render();
      },
      getSnapshotDataUrl: getSnapshotDataUrl,
      exportPng: exportPng,
      render: render
    };
  }

  root.createBasinMap = createBasinMap;
})(typeof window !== "undefined" ? window : globalThis);
