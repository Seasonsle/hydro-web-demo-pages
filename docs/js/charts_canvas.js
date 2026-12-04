(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};

  function palette(theme) {
    if (theme === "dark") {
      return {
        bg: "#111918",
        grid: "rgba(230, 240, 236, 0.08)",
        axis: "#8CA19A",
        text: "#E6F0EC",
        muted: "#8CA19A",
        pos: "#38C998",
        neg: "#F07358",
        hydro: "#58B8F0",
        amber: "#F0B84C",
        cardBg: "rgba(21, 30, 29, 0.94)"
      };
    }
    return {
      bg: "#FAF9F5",
      grid: "rgba(23, 39, 34, 0.08)",
      axis: "#566A62",
      text: "#172722",
      muted: "#566A62",
      pos: "#1A7459",
      neg: "#C75137",
      hydro: "#2563A6",
      amber: "#C98A1C",
      cardBg: "rgba(255, 255, 255, 0.94)"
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
    var padL = 86;
    var padR = 54;
    var padT = 16;
    var padB = 14;
    var plotW = w - padL - padR;
    var zeroX = padL + plotW * 0.5;
    var rowH = (h - padT - padB) / items.length;

    ctx.strokeStyle = c.grid;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(zeroX, padT - 4);
    ctx.lineTo(zeroX, h - padB);
    ctx.stroke();

    ctx.font = "11.5px 'Microsoft YaHei', sans-serif";
    for (var i = 0; i < items.length; i += 1) {
      var it = items[i];
      var cy = padT + i * rowH + rowH * 0.5;
      var barH = Math.min(16, rowH * 0.56);
      var barW = (Math.abs(it.val) / maxAbs) * (plotW * 0.48);

      ctx.fillStyle = c.muted;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText(it.label, padL - 8, cy);

      ctx.fillStyle = it.val >= 0 ? c.pos : c.neg;
      var bx = it.val >= 0 ? zeroX : zeroX - barW;
      ctx.fillRect(bx, cy - barH * 0.5, Math.max(1.5, barW), barH);

      ctx.fillStyle = c.text;
      ctx.font = "10.5px Consolas, monospace";
      ctx.textAlign = it.val >= 0 ? "left" : "right";
      var tx = it.val >= 0 ? zeroX + barW + 5 : zeroX - barW - 5;
      var sign = it.val >= 0 ? "+" : "";
      ctx.fillText(sign + it.val.toFixed(4), tx, cy);
      ctx.font = "11.5px 'Microsoft YaHei', sans-serif";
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

    var pad = { l: 46, r: 16, t: 18, b: 32 };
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

    // Quadrant fills (Q1 bottom-right, Q2 top-right, Q3 bottom-left, Q4 top-left)
    ctx.fillStyle = theme === "dark" ? "rgba(56, 201, 152, 0.08)" : "rgba(26, 116, 89, 0.08)";
    ctx.fillRect(tx, ty, pad.l + pw - tx, pad.t + ph - ty);

    ctx.fillStyle = theme === "dark" ? "rgba(88, 184, 240, 0.08)" : "rgba(37, 99, 166, 0.08)";
    ctx.fillRect(tx, pad.t, pad.l + pw - tx, ty - pad.t);

    ctx.fillStyle = theme === "dark" ? "rgba(240, 184, 76, 0.09)" : "rgba(201, 138, 28, 0.09)";
    ctx.fillRect(pad.l, ty, tx - pad.l, pad.t + ph - ty);

    ctx.fillStyle = theme === "dark" ? "rgba(240, 115, 88, 0.16)" : "rgba(199, 81, 55, 0.14)";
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

    // Border & ticks
    ctx.strokeStyle = c.grid;
    ctx.strokeRect(pad.l, pad.t, pw, ph);

    ctx.fillStyle = c.muted;
    ctx.font = "10px 'Microsoft YaHei', sans-serif";
    ctx.textAlign = "left";
    ctx.fillText("Q4 协同放大高危", pad.l + 6, pad.t + 14);
    ctx.fillText("Q3 慢性水分亏缺", pad.l + 6, pad.t + ph - 8);
    ctx.textAlign = "right";
    ctx.fillText("Q2 水文记忆缓冲", pad.l + pw - 6, pad.t + 14);
    ctx.fillText("Q1 稳定水热", pad.l + pw - 6, pad.t + ph - 8);

    // Axis ticks
    ctx.fillStyle = c.axis;
    ctx.font = "10px Consolas, monospace";
    ctx.textAlign = "center";
    [100, 233, 350, 440].forEach(function (pv) {
      var x = xOf(pv);
      ctx.fillText(String(pv), x, pad.t + ph + 13);
    });
    ctx.fillText("前期5月累积降水 Ante_prec_5 (mm)", pad.l + pw * 0.5, h - 5);

    ctx.textAlign = "right";
    [0.4, 0.82, 1.2, 1.5].forEach(function (vv) {
      var y = yOf(vv);
      ctx.fillText(vv.toFixed(2), pad.l - 5, y + 3);
    });

    ctx.save();
    ctx.translate(12, pad.t + ph * 0.5);
    ctx.rotate(-Math.PI / 2);
    ctx.textAlign = "center";
    ctx.fillText("VPD (kPa)", 0, 0);
    ctx.restore();

    // Current scenario point
    var px = Math.max(pad.l, Math.min(pad.l + pw, xOf(simState.prec5)));
    var py = Math.max(pad.t, Math.min(pad.t + ph, yOf(simState.vpd)));

    ctx.save();
    ctx.strokeStyle = c.amber;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(px, py, 11, 0, Math.PI * 2);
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

    var pad = { l: 48, r: 44, t: 22, b: 26 };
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

    // Horizontal grid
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
    ctx.fillStyle = theme === "dark" ? "rgba(240, 115, 88, 0.13)" : "rgba(199, 81, 55, 0.11)";
    for (var i = 0; i < rows.length; i += 1) {
      if (rows[i].deficit) {
        ctx.fillRect(pad.l + i * stepW, pad.t, Math.max(1, stepW), ph);
      }
    }

    // Monthly precipitation bars
    ctx.fillStyle = theme === "dark" ? "rgba(88, 184, 240, 0.36)" : "rgba(37, 99, 166, 0.30)";
    var barW = Math.max(1, stepW * 0.72);
    for (var j = 0; j < rows.length; j += 1) {
      var by = yPrec(rows[j].prec);
      ctx.fillRect(xOf(j) - barW * 0.5, by, barW, pad.t + ph - by);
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

    ctx.fillStyle = c.neg;
    ctx.textAlign = "left";
    ctx.font = "600 10.5px 'Microsoft YaHei', sans-serif";
    ctx.fillText("亏缺阈值 " + options.precThreshold + " mm", pad.l + 6, Math.max(pad.t + 12, threshY - 5));

    // Antecedent cumulative precipitation line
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

    // Temperature secondary curve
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

    // Legend top-right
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

    // Hover crosshair + callout
    if (typeof hoverIdx === "number" && hoverIdx >= 0 && hoverIdx < rows.length) {
      var hr = rows[hoverIdx];
      var hx = xOf(hoverIdx);
      ctx.strokeStyle = c.text;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(hx, pad.t);
      ctx.lineTo(hx, pad.t + ph);
      ctx.stroke();

      var boxW = 192;
      var boxH = 66;
      var bx = hx + 10 + boxW > w - 10 ? hx - boxW - 10 : hx + 10;
      var by2 = pad.t + 6;
      ctx.fillStyle = c.cardBg;
      ctx.strokeStyle = c.grid;
      ctx.fillRect(bx, by2, boxW, boxH);
      ctx.strokeRect(bx, by2, boxW, boxH);

      ctx.fillStyle = c.text;
      ctx.textAlign = "left";
      ctx.font = "700 11px Consolas, monospace";
      ctx.fillText(hr.label + (hr.deficit ? "  [亏缺期]" : ""), bx + 8, by2 + 16);
      ctx.font = "11px 'Microsoft YaHei', sans-serif";
      ctx.fillStyle = c.muted;
      ctx.fillText("当月降水: " + hr.prec.toFixed(1) + " mm | 均温: " + hr.temp.toFixed(1) + "℃", bx + 8, by2 + 35);
      ctx.fillStyle = hr.deficit ? c.neg : c.pos;
      ctx.fillText(
        "前期" + options.precWindow + "月累积: " + (hr.antePrec !== null ? hr.antePrec.toFixed(1) + " mm" : "计算窗口不足"),
        bx + 8,
        by2 + 53
      );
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
