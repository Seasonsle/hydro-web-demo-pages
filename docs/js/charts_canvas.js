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

  function palette(theme) {
    if (theme === "dark") {
      return {
        bg: "#101918",
        grid: "rgba(230, 240, 236, 0.08)",
        spine: "rgba(189, 208, 201, 0.35)",
        axis: "#8BA199",
        text: "#E6F0EC",
        muted: "#8BA199",
        pos: "#3BD4A1",
        posSoft: "rgba(59, 212, 161, 0.24)",
        neg: "#F2765B",
        hydro: "#5ABEF2",
        amber: "#F0B84C",
        cardBg: "rgba(19, 29, 27, 0.95)",
        cardBorder: "rgba(140, 161, 154, 0.26)"
      };
    }
    return {
      bg: "#FAF9F4",
      grid: "rgba(22, 38, 33, 0.08)",
      spine: "rgba(22, 38, 33, 0.30)",
      axis: "#53675F",
      text: "#162621",
      muted: "#53675F",
      pos: "#156B52",
      posSoft: "rgba(21, 107, 82, 0.20)",
      neg: "#C44931",
      hydro: "#235D9F",
      amber: "#C58319",
      cardBg: "rgba(255, 255, 255, 0.96)",
      cardBorder: "rgba(22, 38, 33, 0.16)"
    };
  }

  function prepCanvas(canvas) {
    var rect = canvas.getBoundingClientRect();
    if (rect.width < 10 || rect.height < 10) return null;
    var dpr = global.devicePixelRatio || 1;
    var bw = Math.floor(rect.width * dpr);
    var bh = Math.floor(rect.height * dpr);
    if (canvas.width !== bw || canvas.height !== bh) {
      canvas.width = bw;
      canvas.height = bh;
    }
    var ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return { ctx: ctx, w: rect.width, h: rect.height };
  }

  function drawShapChart(canvas, cell, theme) {
    var box = prepCanvas(canvas);
    if (!box) return;
    var ctx = box.ctx;
    var w = box.w;
    var h = box.h;
    var c = palette(theme);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    if (!cell) return;

    var items = root.SHAP_FACTORS.map(function (f) {
      return {
        label: f.label.replace(/\s*\([^)]+\)/, ""),
        val: cell[root.COL_INDEX[f.key]] || 0
      };
    }).sort(function (a, b) {
      return Math.abs(b.val) - Math.abs(a.val);
    });

    var maxAbs = Math.max(0.005, Math.max.apply(null, items.map(function (it) { return Math.abs(it.val); })) * 1.18);
    var padL = 104;
    var padR = 58;
    var padT = 12;
    var padB = 18;
    var plotW = w - padL - padR;
    var zeroX = padL + plotW * 0.5;
    var rowH = (h - padT - padB) / items.length;

    // Minimalist zero-axis spine
    ctx.strokeStyle = c.spine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(zeroX, padT - 2);
    ctx.lineTo(zeroX, h - padB);
    ctx.stroke();

    ctx.fillStyle = c.axis;
    ctx.font = "10px Consolas, monospace";
    ctx.textAlign = "center";
    ctx.fillText("0", zeroX, h - 5);

    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      var cy = padT + i * rowH + rowH * 0.5;
      var barH = Math.min(16, rowH * 0.56);
      var barW = Math.max(2, (Math.abs(it.val) / maxAbs) * (plotW * 0.30));

      // Dominant factor subtle dot indicator
      if (i === 0) {
        ctx.fillStyle = c.amber;
        ctx.beginPath();
        ctx.arc(8, cy, 3, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = i === 0 ? c.text : c.muted;
      ctx.font = (i === 0 ? "700 " : "") + "11px 'Microsoft YaHei', sans-serif";
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, padL - 8, cy);

      ctx.fillStyle = it.val >= 0 ? c.pos : c.neg;
      var bx = it.val >= 0 ? zeroX : zeroX - barW;
      drawRoundedRect(ctx, bx, cy - barH * 0.5, barW, barH, 3);
      ctx.fill();

      ctx.fillStyle = c.text;
      ctx.font = "10.5px Consolas, monospace";
      ctx.textAlign = it.val >= 0 ? "left" : "right";
      var tx = it.val >= 0 ? zeroX + barW + 6 : zeroX - barW - 6;
      var sign = it.val >= 0 ? "+" : "";
      ctx.fillText(sign + it.val.toFixed(4), tx, cy);
    }
  }

  function drawPhaseSpace(canvas, simState, theme) {
    var box = prepCanvas(canvas);
    if (!box) return null;
    var ctx = box.ctx;
    var w = box.w;
    var h = box.h;
    var c = palette(theme);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    var pad = { l: 46, r: 16, t: 16, b: 32 };
    var pw = w - pad.l - pad.r;
    var ph = h - pad.t - pad.b;

    var minP = 40;
    var maxP = 460;
    var minV = 0.2;
    var maxV = 1.6;

    function xOf(p) { return pad.l + ((p - minP) / (maxP - minP)) * pw; }
    function yOf(v) { return pad.t + ph - ((v - minV) / (maxV - minV)) * ph; }
    function pOf(sx) { return minP + ((sx - pad.l) / pw) * (maxP - minP); }
    function vOf(sy) { return minV + ((pad.t + ph - sy) / ph) * (maxV - minV); }

    var vt = simState.vpdThresh || 0.82;
    var pt = simState.precThresh || 233;
    var tx = xOf(pt);
    var ty = yOf(vt);

    // Quadrant fills
    ctx.fillStyle = theme === "dark" ? "rgba(59, 212, 161, 0.08)" : "rgba(21, 107, 82, 0.07)";
    ctx.fillRect(tx, ty, pad.l + pw - tx, pad.t + ph - ty);

    ctx.fillStyle = theme === "dark" ? "rgba(90, 190, 242, 0.08)" : "rgba(35, 93, 159, 0.07)";
    ctx.fillRect(tx, pad.t, pad.l + pw - tx, ty - pad.t);

    ctx.fillStyle = theme === "dark" ? "rgba(240, 184, 76, 0.09)" : "rgba(197, 131, 25, 0.08)";
    ctx.fillRect(pad.l, ty, tx - pad.l, pad.t + ph - ty);

    // Subtle radial danger glow in Q4
    var q4Glow = ctx.createRadialGradient(pad.l + 10, pad.t + 10, 6, tx, ty, Math.max(tx - pad.l, ty - pad.t) * 1.15);
    q4Glow.addColorStop(0, theme === "dark" ? "rgba(242, 118, 91, 0.28)" : "rgba(196, 73, 49, 0.24)");
    q4Glow.addColorStop(1, theme === "dark" ? "rgba(242, 118, 91, 0.07)" : "rgba(196, 73, 49, 0.06)");
    ctx.fillStyle = q4Glow;
    ctx.fillRect(pad.l, pad.t, tx - pad.l, ty - pad.t);

    // Threshold lines
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = c.axis;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(tx, pad.t); ctx.lineTo(tx, pad.t + ph);
    ctx.moveTo(pad.l, ty); ctx.lineTo(pad.l + pw, ty);
    ctx.stroke();
    ctx.restore();

    // Minimalist Nature spines: left + bottom only
    ctx.strokeStyle = c.spine;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t);
    ctx.lineTo(pad.l, pad.t + ph);
    ctx.lineTo(pad.l + pw, pad.t + ph);
    ctx.stroke();

    // Direct quadrant labels
    ctx.fillStyle = c.muted;
    ctx.font = "600 10px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Q4 协同放大高危", pad.l + 7, pad.t + 14);
    ctx.fillText("Q3 慢性水分亏缺", pad.l + 7, pad.t + ph - 8);
    ctx.textAlign = "right";
    ctx.fillText("Q2 水文记忆缓冲", pad.l + pw - 6, pad.t + 14);
    ctx.fillText("Q1 稳定水热", pad.l + pw - 6, pad.t + ph - 8);

    // Axis ticks
    ctx.fillStyle = c.axis;
    ctx.font = "10px Consolas, monospace";
    ctx.textAlign = "center";
    [100, 233, 350, 440].forEach(function (pv) {
      ctx.fillText(String(pv), xOf(pv), pad.t + ph + 13);
    });
    ctx.fillText("前期5月累积降水 Ante_prec_5 (mm)", pad.l + pw * 0.5, h - 5);

    ctx.textAlign = "right";
    [0.4, 0.82, 1.2, 1.5].forEach(function (vv) {
      ctx.fillText(vv.toFixed(2), pad.l - 6, yOf(vv) + 3);
    });

    ctx.save();
    ctx.translate(12, pad.t + ph * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText("VPD (kPa)", 0, 0);
    ctx.restore();

    // Active coordinate halo & marker
    var px = Math.max(pad.l, Math.min(pad.l + pw, xOf(simState.prec5)));
    var py = Math.max(pad.t, Math.min(pad.t + ph, yOf(simState.vpd)));

    ctx.save();
    ctx.fillStyle = theme === "dark" ? "rgba(240, 184, 76, 0.22)" : "rgba(197, 131, 25, 0.20)";
    ctx.beginPath();
    ctx.arc(px, py, 12, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = c.amber;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(px, py, 10, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = simState.quadrantId === "Q4" ? c.neg : simState.quadrantId === "Q1" ? c.pos : c.hydro;
    ctx.beginPath();
    ctx.arc(px, py, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#FFFFFF";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    return {
      pad: pad,
      pw: pw,
      ph: ph,
      coordsFromClient: function (clientX, clientY) {
        var r = canvas.getBoundingClientRect();
        var sx = Math.max(pad.l, Math.min(pad.l + pw, clientX - r.left));
        var sy = Math.max(pad.t, Math.min(pad.t + ph, clientY - r.top));
        return {
          prec5: Math.round(pOf(sx)),
          vpd: Math.round(vOf(sy) * 100) / 100
        };
      }
    };
  }

  function drawClimateTimeline(canvas, rows, options, hoverIdx, theme) {
    var box = prepCanvas(canvas);
    if (!box) return null;
    var ctx = box.ctx;
    var w = box.w;
    var h = box.h;
    var c = palette(theme);

    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = c.bg;
    ctx.fillRect(0, 0, w, h);

    if (!rows || !rows.length) return null;

    var pad = { l: 48, r: 44, t: 24, b: 26 };
    var pw = w - pad.l - pad.r;
    var ph = h - pad.t - pad.b;

    var maxAnte = Math.max(
      options.precThreshold * 1.25,
      Math.max.apply(null, rows.map(function (r) { return Math.max(r.prec, r.antePrec || 0); })) * 1.08
    );

    function xOf(idx) {
      return pad.l + ((idx + 0.5) / rows.length) * pw;
    }

    function yPrec(val) {
      return pad.t + ph - (val / maxAnte) * ph;
    }

    function yTemp(t) {
      return pad.t + ph - ((t + 5) / 36) * ph;
    }

    // Sparse horizontal guide lines
    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    ctx.font = "10px Consolas, monospace";
    ctx.fillStyle = c.axis;
    for (var g = 0; g <= 4; g += 1) {
      var gv = (maxAnte * g) / 4;
      var gy = yPrec(gv);
      ctx.beginPath();
      ctx.moveTo(pad.l, gy);
      ctx.lineTo(pad.l + pw, gy);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(String(Math.round(gv)), pad.l - 6, gy + 3);
    }

    // Deficit background bands
    var stepW = pw / rows.length;
    ctx.fillStyle = theme === "dark" ? "rgba(242, 118, 91, 0.13)" : "rgba(196, 73, 49, 0.10)";
    for (var i = 0; i < rows.length; i += 1) {
      if (rows[i].deficit) {
        ctx.fillRect(pad.l + i * stepW, pad.t, Math.max(1, stepW), ph);
      }
    }

    // Soft precipitation bars
    ctx.fillStyle = theme === "dark" ? "rgba(90, 190, 242, 0.34)" : "rgba(35, 93, 159, 0.26)";
    var barW = Math.max(1, stepW * 0.70);
    for (var j = 0; j < rows.length; j += 1) {
      var by = yPrec(rows[j].prec);
      ctx.fillRect(xOf(j) - barW * 0.5, by, barW, pad.t + ph - by);
    }

    // Gradient area fill beneath Ante_prec_N curve
    var areaGrad = ctx.createLinearGradient(0, pad.t, 0, pad.t + ph);
    areaGrad.addColorStop(0, c.posSoft);
    areaGrad.addColorStop(1, "rgba(21, 107, 82, 0.0)");

    var firstValid = -1;
    var lastValid = -1;
    ctx.beginPath();
    for (var a = 0; a < rows.length; a += 1) {
      if (rows[a].antePrec === null) continue;
      var ax0 = xOf(a);
      var ay0 = yPrec(rows[a].antePrec);
      if (firstValid < 0) {
        firstValid = a;
        ctx.moveTo(ax0, ay0);
      } else {
        ctx.lineTo(ax0, ay0);
      }
      lastValid = a;
    }
    if (firstValid >= 0 && lastValid >= firstValid) {
      ctx.lineTo(xOf(lastValid), pad.t + ph);
      ctx.lineTo(xOf(firstValid), pad.t + ph);
      ctx.closePath();
      ctx.fillStyle = areaGrad;
      ctx.fill();
    }

    // Deficit threshold line
    var threshY = yPrec(options.precThreshold);
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = c.neg;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(pad.l, threshY);
    ctx.lineTo(pad.l + pw, threshY);
    ctx.stroke();
    ctx.restore();

    // Antecedent cumulative precipitation curve
    ctx.strokeStyle = c.pos;
    ctx.lineWidth = 2;
    ctx.beginPath();
    var started = false;
    for (var k = 0; k < rows.length; k += 1) {
      if (rows[k].antePrec === null) { started = false; continue; }
      var ax = xOf(k);
      var ay = yPrec(rows[k].antePrec);
      started ? ctx.lineTo(ax, ay) : ctx.moveTo(ax, ay);
      started = true;
    }
    ctx.stroke();

    // Monthly temperature curve
    if (options.showTemp) {
      ctx.strokeStyle = c.amber;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      for (var t = 0; t < rows.length; t += 1) {
        var tx = xOf(t);
        var ty = yTemp(rows[t].temp);
        t === 0 ? ctx.moveTo(tx, ty) : ctx.lineTo(tx, ty);
      }
      ctx.stroke();

      ctx.fillStyle = c.amber;
      ctx.font = "10px Consolas, monospace";
      ctx.textAlign = "left";
      [0, 15, 30].forEach(function (tv) {
        ctx.fillText(tv + "℃", pad.l + pw + 5, yTemp(tv) + 3);
      });
    }

    // Threshold callout pill drawn above curves so lines never bleed through text
    var pillY = Math.max(pad.t + 3, threshY - 20);
    ctx.fillStyle = c.cardBg;
    ctx.strokeStyle = c.neg;
    ctx.lineWidth = 0.9;
    drawRoundedRect(ctx, pad.l + 6, pillY, 114, 16, 8);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = c.neg;
    ctx.textAlign = "left";
    ctx.font = "600 10px 'Microsoft YaHei', sans-serif";
    ctx.fillText("亏缺阈值 " + options.precThreshold + " mm", pad.l + 13, pillY + 11.5);

    // Minimalist Nature spines: left + bottom
    ctx.strokeStyle = c.spine;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(pad.l, pad.t);
    ctx.lineTo(pad.l, pad.t + ph);
    ctx.lineTo(pad.l + pw, pad.t + ph);
    ctx.stroke();

    // Year ticks
    ctx.fillStyle = c.axis;
    ctx.font = "10px Consolas, monospace";
    ctx.textAlign = "center";
    var yearStep = rows.length > 180 ? 3 : rows.length > 96 ? 2 : 1;
    for (var y = 0; y < rows.length; y += 1) {
      if (rows[y].month === 1 && rows[y].year % yearStep === 0) {
        ctx.fillText(String(rows[y].year), xOf(y), h - 8);
      }
    }

    // Direct inline legend top-right
    ctx.textAlign = "right";
    ctx.font = "10.5px 'Microsoft YaHei', sans-serif";
    ctx.fillStyle = c.pos;
    ctx.fillText("— 前期" + options.precWindow + "月累积降水(mm)", pad.l + pw, 14);
    ctx.fillStyle = c.hydro;
    ctx.fillText("■ 当月降水", pad.l + pw - 148, 14);
    if (options.showTemp) {
      ctx.fillStyle = c.amber;
      ctx.fillText("— 月均温(℃)", pad.l + pw - 224, 14);
    }

    // Hover crosshair & callout card
    if (typeof hoverIdx === "number" && hoverIdx >= 0 && hoverIdx < rows.length) {
      var hr = rows[hoverIdx];
      var hx = xOf(hoverIdx);
      ctx.strokeStyle = c.text;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, pad.t);
      ctx.lineTo(hx, pad.t + ph);
      ctx.stroke();

      var boxW = 200;
      var boxH = 66;
      var bx = hx + 10 + boxW > w - 10 ? hx - boxW - 10 : hx + 10;
      var by2 = pad.t + 6;
      ctx.save();
      ctx.shadowColor = "rgba(0,0,0,0.14)";
      ctx.shadowBlur = 10;
      ctx.fillStyle = c.cardBg;
      drawRoundedRect(ctx, bx, by2, boxW, boxH, 6);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = c.cardBorder;
      ctx.stroke();

      ctx.fillStyle = c.text;
      ctx.textAlign = "left";
      ctx.font = "700 11px Consolas, monospace";
      ctx.fillText(hr.label + (hr.deficit ? "  [亏缺期]" : ""), bx + 10, by2 + 17);
      ctx.font = "11px 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = c.muted;
      ctx.fillText("当月降水: " + hr.prec.toFixed(1) + " mm | 均温: " + hr.temp.toFixed(1) + "℃", bx + 10, by2 + 36);
      ctx.fillStyle = hr.deficit ? c.neg : c.pos;
      ctx.fillText(
        "前期" + options.precWindow + "月累积: " + (hr.antePrec !== null ? hr.antePrec.toFixed(1) + " mm" : "计算窗口不足"),
        bx + 10,
        by2 + 54
      );
      ctx.restore();
    }

    return {
      indexFromClientX: function (clientX) {
        var r = canvas.getBoundingClientRect();
        var sx = clientX - r.left;
        if (sx < pad.l || sx > pad.l + pw) return -1;
        return Math.max(0, Math.min(rows.length - 1, Math.floor(((sx - pad.l) / pw) * rows.length)));
      }
    };
  }

  root.Charts = {
    drawShapChart: drawShapChart,
    drawPhaseSpace: drawPhaseSpace,
    drawClimateTimeline: drawClimateTimeline
  };
})(typeof window !== "undefined" ? window : globalThis);
