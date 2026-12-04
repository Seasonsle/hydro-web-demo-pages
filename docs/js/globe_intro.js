(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};

  function initGlobeIntro(options) {
    var opts = options || {};
    var wrap = document.getElementById("globeIntro");
    var canvas = document.getElementById("globeCanvas");
    var statusEl = document.getElementById("globeStatus");
    var coordsEl = document.getElementById("globeCoords");
    var skipBtn = document.getElementById("globeSkip");
    var picker = document.getElementById("globePicker");
    var pickLatEl = document.getElementById("pickLat");
    var pickLonEl = document.getElementById("pickLon");
    var presetWrap = document.getElementById("globePresets");
    var confirmBtn = document.getElementById("pickConfirm");

    if (!wrap || !canvas) return { reopen: function () {} };

    var ctx = canvas.getContext("2d");
    var DEG = Math.PI / 180;
    var TARGET = { lat: 32.42, lon: 115.62 };
    var BOUNDS = opts.bounds || { minLon: 111.95, maxLon: 122.69, minLat: 30.98, maxLat: 37.81 };

    var W = 0;
    var H = 0;
    var dpr = 1;

    function resize() {
      dpr = global.devicePixelRatio || 1;
      var rect = canvas.getBoundingClientRect();
      W = rect.width;
      H = rect.height;
      canvas.width = Math.max(1, Math.floor(W * dpr));
      canvas.height = Math.max(1, Math.floor(H * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    global.addEventListener("resize", resize);

    var landDots = [];
    for (var i = 0; i < 1500; i += 1) {
      var dLat = Math.random() * 180 - 90;
      var dLon = Math.random() * 360 - 180;
      var n =
        Math.sin(dLat * 0.07) * Math.cos(dLon * 0.05) +
        Math.sin((dLon + 40) * 0.04) * Math.cos((dLat - 10) * 0.06) +
        Math.cos((dLon - 100) * 0.05) * Math.sin((dLat + 20) * 0.05);
      if (n > 0.14) landDots.push({ lat: dLat, lon: dLon });
    }

    var stars = Array.from({ length: 160 }, function () {
      return {
        x: Math.random(),
        y: Math.random(),
        r: Math.random() * 1.3 + 0.25,
        a: Math.random() * 0.6 + 0.2
      };
    });

    var textureReady = false;
    var texData = null;
    var texW = 0;
    var texH = 0;
    var sphereBuf = document.createElement("canvas");
    var sphereBufCtx = sphereBuf.getContext("2d");

    var worldImg = new Image();
    worldImg.onload = function () {
      try {
        var off = document.createElement("canvas");
        texW = worldImg.naturalWidth;
        texH = worldImg.naturalHeight;
        off.width = texW;
        off.height = texH;
        var octx = off.getContext("2d");
        octx.drawImage(worldImg, 0, 0);
        texData = octx.getImageData(0, 0, texW, texH).data;
        textureReady = true;
      } catch (e) {
        textureReady = false;
      }
    };
    worldImg.onerror = function () {
      textureReady = false;
    };
    worldImg.src = "assets/world_equirectangular.jpg";

    function renderSphere(cx, cy, R, rotLon, rotLat) {
      var cap = 360;
      var D = 2 * R;
      var scale = Math.min(1, cap / D);
      var bw = Math.max(2, Math.round(D * scale));
      if (sphereBuf.width !== bw || sphereBuf.height !== bw) {
        sphereBuf.width = bw;
        sphereBuf.height = bw;
      }
      var img = sphereBufCtx.createImageData(bw, bw);
      var buf = img.data;
      var tilt = (rotLat - 18) * DEG;
      var ct = Math.cos(tilt);
      var st = Math.sin(tilt);
      var lx = -0.42;
      var ly = 0.46;
      var lz = 0.78;

      for (var py = 0; py < bw; py += 1) {
        var ny = -(((py + 0.5) / bw) * 2 - 1);
        for (var px = 0; px < bw; px += 1) {
          var nx = ((px + 0.5) / bw) * 2 - 1;
          var r2 = nx * nx + ny * ny;
          var di = (py * bw + px) * 4;
          if (r2 > 1) {
            buf[di + 3] = 0;
            continue;
          }
          var nz = Math.sqrt(1 - r2);
          var y = ny * ct + nz * st;
          var z = -ny * st + nz * ct;
          var lat = Math.asin(Math.max(-1, Math.min(1, y)));
          var lon = Math.atan2(nx, z) / DEG - rotLon;
          lon = ((lon + 180) % 360 + 360) % 360 - 180;

          var u = (((lon + 180) / 360) * texW) | 0;
          var v = (((90 - lat / DEG) / 180) * texH) | 0;
          if (u < 0) u = 0; else if (u >= texW) u = texW - 1;
          if (v < 0) v = 0; else if (v >= texH) v = texH - 1;
          var ti = (v * texW + u) * 4;

          var diff = Math.max(0, nx * lx + ny * ly + nz * lz);
          var k = (0.34 + 0.76 * diff) * (0.58 + 0.42 * nz);
          buf[di] = Math.min(255, texData[ti] * k);
          buf[di + 1] = Math.min(255, texData[ti + 1] * k);
          buf[di + 2] = Math.min(255, texData[ti + 2] * k);
          buf[di + 3] = 255;
        }
      }
      sphereBufCtx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(sphereBuf, cx - R, cy - R, D, D);
    }

    var view = { cx: 0, cy: 0, R: 1, rotLon: 0, rotLat: 0 };
    var phase = "spin";
    var SPIN_DURATION = 1900;
    var DIVE_DURATION = 1600;
    var phaseStart = performance.now();
    var finished = false;
    var pick = { lat: TARGET.lat, lon: TARGET.lon, has: true };
    var diveFrom = null;
    var diveZoom = 1;
    var dragState = { active: false, moved: false, startX: 0, startY: 0, baseLon: 0, baseLat: 0 };

    function easeInOutCubic(t) {
      return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    }

    function project(lat, lon, cx, cy, R, rotLon, rotLat) {
      var phi = lat * DEG;
      var lambda = (lon + rotLon) * DEG;
      var x = Math.cos(phi) * Math.sin(lambda);
      var y = Math.sin(phi);
      var z = Math.cos(phi) * Math.cos(lambda);
      var tilt = (rotLat - 18) * DEG;
      var y2 = y * Math.cos(tilt) - z * Math.sin(tilt);
      var z2 = y * Math.sin(tilt) + z * Math.cos(tilt);
      return { sx: cx + x * R, sy: cy - y2 * R, z: z2 };
    }

    function unproject(px, py, cx, cy, R, rotLon, rotLat) {
      var x = (px - cx) / R;
      var yScreen = -(py - cy) / R;
      var r2 = x * x + yScreen * yScreen;
      if (r2 > 1) return null;
      var zScreen = Math.sqrt(1 - r2);
      var tilt = (rotLat - 18) * DEG;
      var y = yScreen * Math.cos(tilt) + zScreen * Math.sin(tilt);
      var z = -yScreen * Math.sin(tilt) + zScreen * Math.cos(tilt);
      var lat = Math.asin(Math.max(-1, Math.min(1, y))) / DEG;
      var lon = Math.atan2(x, z) / DEG - rotLon;
      lon = ((lon + 180) % 360 + 360) % 360 - 180;
      return { lat: lat, lon: lon };
    }

    function drawHuaiheFootprint(cx, cy, R, rotLon, rotLat) {
      var pts = [
        [BOUNDS.minLat, BOUNDS.minLon],
        [BOUNDS.minLat, BOUNDS.maxLon],
        [BOUNDS.maxLat, BOUNDS.maxLon],
        [BOUNDS.maxLat, BOUNDS.minLon]
      ];
      var proj = pts.map(function (p) { return project(p[0], p[1], cx, cy, R, rotLon, rotLat); });
      if (proj.every(function (p) { return p.z <= 0.05; })) return;

      ctx.save();
      ctx.beginPath();
      proj.forEach(function (p, idx) {
        idx ? ctx.lineTo(p.sx, p.sy) : ctx.moveTo(p.sx, p.sy);
      });
      ctx.closePath();
      ctx.fillStyle = "rgba(59, 212, 161, 0.22)";
      ctx.fill();
      ctx.strokeStyle = "rgba(126, 234, 208, 0.92)";
      ctx.lineWidth = 1.8;
      ctx.stroke();
      ctx.restore();
    }

    function drawGlobe(now) {
      ctx.clearRect(0, 0, W, H);
      for (var i = 0; i < stars.length; i += 1) {
        var s = stars[i];
        ctx.globalAlpha = s.a * (0.6 + 0.4 * Math.sin(now / 650 + s.x * 10));
        ctx.fillStyle = "#C6ECE4";
        ctx.fillRect(s.x * W, s.y * H, s.r, s.r);
      }
      ctx.globalAlpha = 1;

      var cx = view.cx;
      var cy = view.cy;
      var R = view.R;
      var rotLon = view.rotLon;
      var rotLat = view.rotLat;

      var glow = ctx.createRadialGradient(cx, cy, R * 0.72, cx, cy, R * 1.28);
      glow.addColorStop(0, "rgba(83, 227, 179, 0.18)");
      glow.addColorStop(1, "rgba(83, 227, 179, 0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.28, 0, Math.PI * 2);
      ctx.fill();

      if (textureReady && texData) {
        renderSphere(cx, cy, R, rotLon, rotLat);
      } else {
        var ocean = ctx.createRadialGradient(cx - R * 0.3, cy - R * 0.3, R * 0.2, cx, cy, R);
        ocean.addColorStop(0, "#1C4F64");
        ocean.addColorStop(0.7, "#0F2F3D");
        ocean.addColorStop(1, "#07161E");
        ctx.fillStyle = ocean;
        ctx.beginPath();
        ctx.arc(cx, cy, R, 0, Math.PI * 2);
        ctx.fill();

        for (var d = 0; d < landDots.length; d += 1) {
          var p = project(landDots[d].lat, landDots[d].lon, cx, cy, R, rotLon, rotLat);
          if (p.z <= 0) continue;
          ctx.globalAlpha = 0.35 + 0.65 * p.z;
          ctx.fillStyle = "#3EAB76";
          var dotR = Math.max(0.9, R * 0.011);
          ctx.fillRect(p.sx, p.sy, dotR, dotR);
        }
        ctx.globalAlpha = 1;
      }

      ctx.strokeStyle = "rgba(231, 242, 238, 0.11)";
      ctx.lineWidth = 0.6;
      for (var lat = -60; lat <= 60; lat += 30) {
        ctx.beginPath();
        var started = false;
        for (var lon = -180; lon <= 180; lon += 6) {
          var pg = project(lat, lon, cx, cy, R, rotLon, rotLat);
          if (pg.z <= 0) { started = false; continue; }
          started ? ctx.lineTo(pg.sx, pg.sy) : ctx.moveTo(pg.sx, pg.sy);
          started = true;
        }
        ctx.stroke();
      }
      for (var lon2 = -180; lon2 < 180; lon2 += 30) {
        ctx.beginPath();
        var started2 = false;
        for (var lat2 = -90; lat2 <= 90; lat2 += 6) {
          var pg2 = project(lat2, lon2, cx, cy, R, rotLon, rotLat);
          if (pg2.z <= 0) { started2 = false; continue; }
          started2 ? ctx.lineTo(pg2.sx, pg2.sy) : ctx.moveTo(pg2.sx, pg2.sy);
          started2 = true;
        }
        ctx.stroke();
      }

      drawHuaiheFootprint(cx, cy, R, rotLon, rotLat);

      ctx.strokeStyle = "rgba(83, 227, 179, 0.55)";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, Math.PI * 2);
      ctx.stroke();

      if (pick.has) {
        var target = project(pick.lat, pick.lon, cx, cy, R, rotLon, rotLat);
        if (target.z > 0) {
          var pulse = (Math.sin(now / 220) + 1) / 2;
          ctx.strokeStyle = "rgba(240, 184, 76, 0.92)";
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(target.sx, target.sy, 8 + pulse * 10 + diveZoom * 1.1, 0, Math.PI * 2);
          ctx.stroke();

          ctx.fillStyle = "#F0B84C";
          ctx.beginPath();
          ctx.arc(target.sx, target.sy, 4.2 + diveZoom * 0.35, 0, Math.PI * 2);
          ctx.fill();

          ctx.strokeStyle = "rgba(242, 118, 91, 0.85)";
          ctx.lineWidth = 1.1;
          var cs = 16 + diveZoom * 1.1;
          ctx.beginPath();
          ctx.moveTo(target.sx - cs, target.sy); ctx.lineTo(target.sx - 6, target.sy);
          ctx.moveTo(target.sx + 6, target.sy); ctx.lineTo(target.sx + cs, target.sy);
          ctx.moveTo(target.sx, target.sy - cs); ctx.lineTo(target.sx, target.sy - 6);
          ctx.moveTo(target.sx, target.sy + 6); ctx.lineTo(target.sx, target.sy + cs);
          ctx.stroke();
        }
      }

      var latLabel = Math.abs(pick.lat).toFixed(2) + "°" + (pick.lat >= 0 ? "N" : "S");
      var lonLabel = Math.abs(pick.lon).toFixed(2) + "°" + (pick.lon >= 0 ? "E" : "W");
      coordsEl.textContent = "LAT " + latLabel + "   LON " + lonLabel;
    }

    function enterPickPhase() {
      phase = "pick";
      phaseStart = performance.now();
      if (root.Motion) {
        root.Motion.playGlobePicker(picker);
      } else {
        picker.classList.add("is-active");
      }
      canvas.classList.add("is-pickable");
      skipBtn.textContent = "直接进入诊断工作台 ›";
    }

    function frame(now) {
      if (finished) return;

      var cx = W > 900 ? W * 0.42 : W * 0.5;
      var cy = H * 0.5;
      var baseR = Math.min(W, H) * 0.27;

      if (phase === "spin") {
        var tRaw = Math.min(1, (now - phaseStart) / SPIN_DURATION);
        var t = easeInOutCubic(tRaw);
        view.cx = cx;
        view.cy = cy;
        view.R = baseR;
        view.rotLon = (-TARGET.lon) * t + (1 - t) * (TARGET.lon - 280);
        view.rotLat = 12 * t;
        diveZoom = 1;
        statusEl.textContent = tRaw < 0.5 ? "正在初始化中国东部生态水文节点…" : "加载淮河流域 2001–2024 植被与干旱空间场…";
        drawGlobe(now);
        if (tRaw >= 1) enterPickPhase();
      } else if (phase === "pick") {
        view.cx = cx;
        view.cy = cy;
        view.R = baseR;
        if (!dragState.active) {
          view.rotLon -= 0.05;
        }
        diveZoom = 1;
        statusEl.textContent = "拖拽旋转地球或点击选点，定位研究断面后进入工作台";
        drawGlobe(now);
      } else if (phase === "dive") {
        var dt = Math.min(1, (now - phaseStart) / DIVE_DURATION);
        view.cx = cx;
        view.cy = cy;
        var ALIGN = 0.44;
        if (dt < ALIGN) {
          var t1 = easeInOutCubic(dt / ALIGN);
          view.rotLon = diveFrom.rotLon + (-pick.lon - diveFrom.rotLon) * t1;
          view.rotLat = diveFrom.rotLat + (pick.lat - diveFrom.rotLat) * t1;
          diveZoom = 1;
          view.R = baseR;
          statusEl.textContent = "正在对齐研究区坐标断面…";
          drawGlobe(now);
        } else {
          var t2 = easeInOutCubic((dt - ALIGN) / (1 - ALIGN));
          view.rotLon = -pick.lon;
          view.rotLat = pick.lat;
          diveZoom = 1 + t2 * 6.5;
          view.R = baseR * diveZoom;
          statusEl.textContent = "正在进入淮河流域诊断视图…";
          drawGlobe(now);
          if (t2 > 0.72) {
            ctx.globalAlpha = (t2 - 0.72) / 0.28;
            ctx.fillStyle = "#F3F1EA";
            ctx.fillRect(0, 0, W, H);
            ctx.globalAlpha = 1;
          }
        }
        if (dt >= 1) {
          endIntro();
          return;
        }
      }
      requestAnimationFrame(frame);
    }

    function setPick(lat, lon, syncInputs) {
      pick.lat = Math.max(-90, Math.min(90, lat));
      pick.lon = ((lon + 180) % 360 + 360) % 360 - 180;
      pick.has = true;
      if (syncInputs) {
        pickLatEl.value = pick.lat.toFixed(4);
        pickLonEl.value = pick.lon.toFixed(4);
      }
      presetWrap.querySelectorAll("button").forEach(function (b) {
        var on =
          Math.abs(parseFloat(b.dataset.lat) - pick.lat) < 0.05 &&
          Math.abs(parseFloat(b.dataset.lon) - pick.lon) < 0.05;
        b.classList.toggle("is-on", on);
      });
    }

    function onInput() {
      var lat = parseFloat(pickLatEl.value);
      var lon = parseFloat(pickLonEl.value);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        setPick(lat, lon, false);
      }
    }

    function startDive() {
      if (phase !== "pick") return;
      onInput();
      phase = "dive";
      phaseStart = performance.now();
      picker.classList.remove("is-active");
      canvas.classList.remove("is-pickable");
      var targetLon = -pick.lon;
      var startLon = view.rotLon;
      var d = ((targetLon - startLon + 540) % 360) - 180;
      diveFrom = { rotLon: targetLon - d, rotLat: view.rotLat };
    }

    function endIntro() {
      if (finished) return;
      finished = true;
      wrap.classList.add("is-done");
      if (typeof opts.onConfirm === "function") {
        opts.onConfirm(pick.lat, pick.lon);
      }
      if (root.Motion) {
        root.Motion.playWorkbenchReveal();
      }
      setTimeout(function () {
        wrap.style.display = "none";
      }, 740);
    }

    function reopen() {
      finished = false;
      phase = "pick";
      phaseStart = performance.now();
      diveZoom = 1;
      view.rotLon = -pick.lon;
      view.rotLat = pick.lat;
      wrap.style.display = "";
      void wrap.offsetWidth;
      wrap.classList.remove("is-done");
      canvas.classList.add("is-pickable");
      skipBtn.textContent = "直接进入诊断工作台 ›";
      resize();
      if (root.Motion) {
        root.Motion.playGlobePicker(picker);
        root.Motion.playGlobeEntrance();
      } else {
        picker.classList.add("is-active");
      }
      requestAnimationFrame(frame);
    }

    if (presetWrap && root.PRESETS) {
      presetWrap.innerHTML = "";
      root.PRESETS.forEach(function (p) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.dataset.lat = String(p.lat);
        btn.dataset.lon = String(p.lon);
        btn.textContent = p.name;
        btn.addEventListener("click", function () {
          setPick(p.lat, p.lon, true);
          view.rotLon = -p.lon;
          view.rotLat = p.lat;
        });
        presetWrap.appendChild(btn);
      });
    }

    canvas.addEventListener("mousedown", function (e) {
      if (phase !== "pick") return;
      dragState.active = true;
      dragState.moved = false;
      dragState.startX = e.clientX;
      dragState.startY = e.clientY;
      dragState.baseLon = view.rotLon;
      dragState.baseLat = view.rotLat;
      canvas.classList.add("is-dragging");
    });

    global.addEventListener("mousemove", function (e) {
      if (!dragState.active || phase !== "pick") return;
      var dx = e.clientX - dragState.startX;
      var dy = e.clientY - dragState.startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        dragState.moved = true;
      }
      view.rotLon = dragState.baseLon + dx * 0.32;
      view.rotLat = Math.max(-55, Math.min(55, dragState.baseLat + dy * 0.25));
    });

    global.addEventListener("mouseup", function () {
      if (dragState.active) {
        dragState.active = false;
        canvas.classList.remove("is-dragging");
      }
    });

    canvas.addEventListener("click", function (e) {
      if (phase !== "pick" || dragState.moved) return;
      var rect = canvas.getBoundingClientRect();
      var hit = unproject(
        e.clientX - rect.left,
        e.clientY - rect.top,
        view.cx,
        view.cy,
        view.R,
        view.rotLon,
        view.rotLat
      );
      if (hit) setPick(hit.lat, hit.lon, true);
    });

    pickLatEl.addEventListener("input", onInput);
    pickLonEl.addEventListener("input", onInput);
    confirmBtn.addEventListener("click", startDive);
    skipBtn.addEventListener("click", endIntro);

    setPick(TARGET.lat, TARGET.lon, true);
    if (root.Motion) {
      root.Motion.playGlobeEntrance();
    }
    requestAnimationFrame(frame);

    return { reopen: reopen, setPick: setPick };
  }

  root.initGlobeIntro = initGlobeIntro;
})(typeof window !== "undefined" ? window : globalThis);
