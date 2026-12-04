(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};

  function showToast(msg) {
    var toast = document.getElementById("toast");
    if (!toast) return;
    if (root.Motion) {
      root.Motion.showToast(toast, msg);
      return;
    }
    toast.textContent = msg;
    toast.style.opacity = "1";
    toast.style.visibility = "visible";
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(function () {
      toast.style.opacity = "0";
      toast.style.visibility = "hidden";
    }, 2800);
  }

  function updateKpiDisplay(id, targetVal, formatter, animate) {
    var el = document.getElementById(id);
    if (!el) return;
    if (animate && root.Motion && Number.isFinite(targetVal)) {
      root.Motion.tweenNumber(el, targetVal, formatter);
    } else {
      el._motionNum = targetVal;
      el.textContent = formatter(targetVal);
    }
  }

  function bootstrap() {
    var dataset = global.HUAIHE_DATASET;
    if (!dataset || !dataset.cells || !dataset.cells.length) {
      showToast("未检测到 HUAIHE_DATASET 数据文件，请检查 data/huaihe_dataset.js");
      return;
    }

    var state = {
      theme: localStorage.getItem("huai_ecohydro_theme") || "light",
      activeLayer: "si",
      onlyNegativeSI: false,
      zoneFilter: 0,
      thresholdEnabled: false,
      thresholdOp: "lt",
      thresholdValue: 0,
      highlightHotspots: true,
      showGraticule: true,
      showStations: true,
      selectedIndex: 0,
      vpd: 0.96,
      prec5: 195,
      vpdThresh: dataset.meta.thresholds.vpd || 0.82,
      precThresh: dataset.meta.thresholds.prec5 || 233,
      precWindow: 5,
      tempWindow: 3,
      yearRange: "all",
      showTemp: true,
      hoverClimIdx: -1,
      climateSource: dataset.climate,
      climateLabel: "淮河流域 2001–2024 月尺度气象序列",
      customLayer: null,
      demData: null
    };

    document.documentElement.setAttribute("data-theme", state.theme);
    var themeBtn = document.getElementById("themeToggleBtn");
    var themeLabel = document.getElementById("themeToggleLabel");
    if (themeLabel) themeLabel.textContent = state.theme === "dark" ? "浅色制图" : "深色模式";

    // Build Layer List with ramp preview swatches
    var layerListEl = document.getElementById("layerList");
    var layerOrder = ["obs", "pred", "err", "zone", "si", "risk", "dem"];
    layerListEl.innerHTML = "";
    layerOrder.forEach(function (key) {
      var meta = root.LAYERS[key];
      var swatchBg = meta.cmap === "zone"
        ? "linear-gradient(135deg,#D95F02 0%,#2563A6 50%,#1A7459 100%)"
        : root.Colormaps.getRampCssGradient(meta.cmap);
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "layer-btn" + (key === state.activeLayer ? " is-active" : "");
      btn.dataset.layer = key;
      btn.innerHTML =
        '<span class="layer-btn-main"><span class="layer-swatch" style="background:' + swatchBg + '"></span>' +
        '<span class="layer-name">' + meta.shortTitle + "</span></span>" +
        '<span class="layer-unit mono">' + meta.unit + "</span>";
      btn.addEventListener("click", function () {
        state.activeLayer = key;
        if (key === "si") state.thresholdValue = 0;
        else if (key === "risk") state.thresholdValue = 0.45;
        else if (key === "obs" || key === "pred") state.thresholdValue = 80;
        else state.thresholdValue = 0;
        var tv = document.getElementById("thresholdValInput");
        if (tv) tv.value = String(state.thresholdValue);
        refreshAll();
        if (root.Motion) {
          root.Motion.pulseElement(document.getElementById("mapPillLayer"));
        }
      });
      layerListEl.appendChild(btn);
    });

    // Build Preset Chips in Left Rail
    var stationChipsEl = document.getElementById("stationChips");
    stationChipsEl.innerHTML = "";
    root.PRESETS.forEach(function (p) {
      var chip = document.createElement("button");
      chip.type = "button";
      chip.className = "chip-btn";
      chip.dataset.presetId = p.id;
      chip.textContent = p.short;
      chip.title = p.note;
      chip.addEventListener("click", function () {
        selectCoordinates(p.lat, p.lon, p.name, p.id);
      });
      stationChipsEl.appendChild(chip);
    });

    var zoneSelect = document.getElementById("zoneFilterSelect");
    Object.keys(root.ZONES).forEach(function (k) {
      var z = root.ZONES[k];
      var opt = document.createElement("option");
      opt.value = String(z.code);
      opt.textContent = z.code + " · " + z.name;
      zoneSelect.appendChild(opt);
    });

    var mapCtrl = root.createBasinMap({
      canvas: document.getElementById("basinMapCanvas"),
      tooltip: document.getElementById("mapTooltip"),
      dataset: dataset,
      onSelectCell: function (idx, cell) {
        state.selectedIndex = idx;
        refreshPixelAndSim(true);
        if (root.Motion) {
          root.Motion.pulseElement(document.getElementById("pixelDiagCard"));
        }
        setStatus("已定位网格 (" + cell[1].toFixed(2) + "°N, " + cell[0].toFixed(2) + "°E)");
      }
    });

    function setStatus(text) {
      var el = document.getElementById("footerStatus");
      if (el) el.textContent = text;
    }

    function updateLegend() {
      var titleEl = document.getElementById("legendTitleText");
      var unitEl = document.getElementById("legendUnitText");
      var barEl = document.getElementById("legendBar");
      var ticksEl = document.getElementById("legendTicks");
      var zoneListEl = document.getElementById("zoneLegendList");
      var layerMeta = root.LAYERS[state.activeLayer];

      if (state.customLayer) {
        titleEl.textContent = "叠加: " + state.customLayer.valueCol;
        unitEl.textContent = state.customLayer.points.length + "点";
        barEl.style.display = "block";
        ticksEl.style.display = "flex";
        zoneListEl.style.display = "none";
        barEl.style.background = root.Colormaps.getRampCssGradient("risk");
        ticksEl.innerHTML =
          "<span>" + state.customLayer.min.toFixed(2) + "</span>" +
          "<span>" + ((state.customLayer.min + state.customLayer.max) * 0.5).toFixed(2) + "</span>" +
          "<span>" + state.customLayer.max.toFixed(2) + "</span>";
        return;
      }

      titleEl.textContent = layerMeta.shortTitle;
      unitEl.textContent = layerMeta.unit;

      if (state.activeLayer === "zone") {
        barEl.style.display = "none";
        ticksEl.style.display = "none";
        zoneListEl.style.display = "grid";
        zoneListEl.innerHTML = "";
        Object.keys(root.ZONES).forEach(function (k) {
          var z = root.ZONES[k];
          var row = document.createElement("div");
          row.className = "zone-legend-item";
          row.innerHTML = '<span class="zone-dot" style="background:' + z.color + '"></span><span>' + z.name + "</span>";
          zoneListEl.appendChild(row);
        });
        return;
      }

      barEl.style.display = "block";
      ticksEl.style.display = "flex";
      zoneListEl.style.display = "none";
      barEl.style.background = root.Colormaps.getRampCssGradient(layerMeta.cmap);

      var rng = state.activeLayer === "dem" && state.demData
        ? [state.demData.min, state.demData.max]
        : mapCtrl.getMetricRange(state.activeLayer);
      var mid = layerMeta.cmap === "diverging" ? 0 : (rng[0] + rng[1]) * 0.5;
      ticksEl.innerHTML =
        "<span>" + root.Colormaps.formatValue(state.activeLayer, rng[0]) + "</span>" +
        "<span>" + root.Colormaps.formatValue(state.activeLayer, mid) + "</span>" +
        "<span>" + root.Colormaps.formatValue(state.activeLayer, rng[1]) + "</span>";
    }

    function refreshPixelAndSim(animateNumbers) {
      var cell = dataset.cells[state.selectedIndex] || dataset.cells[0];
      if (!cell) return;

      document.getElementById("pixelCoordBadge").textContent = cell[1].toFixed(2) + "°N, " + cell[0].toFixed(2) + "°E";

      updateKpiDisplay("kpiObs", cell[2], function (v) { return v.toFixed(1); }, animateNumbers);
      updateKpiDisplay("kpiPred", cell[3], function (v) { return v.toFixed(1); }, animateNumbers);
      updateKpiDisplay("kpiErr", cell[4], function (v) { return (v >= 0 ? "+" : "") + v.toFixed(1); }, animateNumbers);

      var siEl = document.getElementById("kpiSi");
      var siSub = document.getElementById("kpiSiSub");
      if (cell[11] !== null) {
        updateKpiDisplay("kpiSi", cell[11], function (v) { return v.toFixed(4); }, animateNumbers);
        siEl.style.color = cell[11] < 0 ? "var(--drought)" : "var(--accent)";
        siSub.textContent = cell[11] < 0 ? "协同放大 (SI<0)" : "非协同/缓冲 (SI≥0)";
      } else {
        siEl.textContent = "—";
        siEl.style.color = "";
        siSub.textContent = "边界外无SI值";
      }

      var z = root.ZONES[cell[5]];
      var zonePill = document.getElementById("pixelZonePill");
      zonePill.textContent = z ? z.name : "未知分区";
      zonePill.style.borderColor = z ? z.color : "";

      var riskVal = cell[12] !== null ? (cell[12] * 100).toFixed(1) + "%" : "—";
      document.getElementById("pixelRiskText").textContent = "VPD 风险概率: " + riskVal;

      root.Charts.drawShapChart(document.getElementById("shapChartCanvas"), cell, state.theme);

      var simEval = root.Engine.evaluatePhaseSpace(
        state.vpd,
        state.prec5,
        cell[1],
        state.vpdThresh,
        state.precThresh,
        cell
      );
      document.getElementById("vpdSliderVal").textContent = state.vpd.toFixed(2) + " kPa";
      document.getElementById("precSliderVal").textContent = Math.round(state.prec5) + " mm";

      var qEl = document.getElementById("diagQuadrant");
      qEl.textContent = simEval.quadrantName;
      var badgeEl = document.getElementById("diagRiskBadge");
      badgeEl.textContent = "复合风险 " + simEval.riskScore + "/100";
      badgeEl.className = "pill pill-" + simEval.badgeTone;

      updateKpiDisplay("diagTtr", simEval.estimatedTtR, function (v) { return v.toFixed(2) + " 月"; }, animateNumbers);
      document.getElementById("diagDvpd").textContent = (simEval.dVpd >= 0 ? "+" : "") + simEval.dVpd.toFixed(2) + " kPa";
      document.getElementById("diagDprec").textContent = (simEval.dPrec5 >= 0 ? "+" : "") + simEval.dPrec5 + " mm";
      document.getElementById("diagAdvice").textContent = simEval.advice;

      bootstrap._phaseHandle = root.Charts.drawPhaseSpace(document.getElementById("phaseChartCanvas"), simEval, state.theme);
      bootstrap._lastSimEval = simEval;
    }

    function refreshTimeline() {
      var computed = root.Engine.computeAntecedentSeries(
        state.climateSource,
        state.precWindow,
        state.tempWindow,
        state.precThresh
      );
      var rows = computed.rows;
      if (state.yearRange === "2010-2024") {
        rows = rows.filter(function (r) { return r.year >= 2010; });
      } else if (state.yearRange === "2018-2024") {
        rows = rows.filter(function (r) { return r.year >= 2018; });
      }

      var defCnt = 0;
      var curStreak = 0;
      var maxStreak = 0;
      var endIdx = -1;
      var minAnte = Infinity;
      var minDate = "—";
      var validCnt = 0;
      for (var i = 0; i < rows.length; i += 1) {
        if (rows[i].antePrec !== null) {
          validCnt += 1;
          if (rows[i].antePrec < minAnte) {
            minAnte = rows[i].antePrec;
            minDate = rows[i].label;
          }
        }
        if (rows[i].deficit) {
          defCnt += 1;
          curStreak += 1;
          if (curStreak > maxStreak) {
            maxStreak = curStreak;
            endIdx = i;
          }
        } else {
          curStreak = 0;
        }
      }
      var streakPeriod = maxStreak > 0 && endIdx >= 0
        ? rows[endIdx - maxStreak + 1].label + " ~ " + rows[endIdx].label
        : "无亏缺";

      document.getElementById("climSourceLabel").textContent = state.climateLabel;
      document.getElementById("kpiDeficitMonths").textContent =
        defCnt + " / " + rows.length + " 月 (" + (validCnt ? ((defCnt * 100) / validCnt).toFixed(1) : "0") + "%)";
      document.getElementById("kpiStreak").textContent = maxStreak + " 个月";
      document.getElementById("kpiStreakPeriod").textContent = streakPeriod;
      document.getElementById("kpiMinAnte").textContent = Number.isFinite(minAnte) ? minAnte.toFixed(1) + " mm" : "—";
      document.getElementById("kpiMinDate").textContent = minDate;

      bootstrap._climComputed = computed;
      bootstrap._visibleClimRows = rows;
      bootstrap._timelineHandle = root.Charts.drawClimateTimeline(
        document.getElementById("climateChartCanvas"),
        rows,
        {
          precWindow: state.precWindow,
          precThreshold: state.precThresh,
          showTemp: state.showTemp
        },
        state.hoverClimIdx,
        state.theme
      );
    }

    function refreshAll(animateNumbers) {
      document.querySelectorAll(".layer-btn").forEach(function (b) {
        b.classList.toggle("is-active", b.dataset.layer === state.activeLayer);
      });

      var filterRes = root.Engine.filterCells(dataset.cells, {
        activeLayer: state.activeLayer,
        onlyNegativeSI: state.onlyNegativeSI,
        zoneFilter: state.zoneFilter,
        thresholdEnabled: state.thresholdEnabled,
        thresholdOp: state.thresholdOp,
        thresholdValue: state.thresholdValue
      });
      bootstrap._filterRes = filterRes;

      var matchedSet = null;
      if (state.onlyNegativeSI || state.zoneFilter > 0 || state.thresholdEnabled) {
        matchedSet = new Set(filterRes.matchedIndices);
      }

      document.getElementById("statMatched").textContent =
        filterRes.stats.matched + " / " + filterRes.stats.total + " (" + filterRes.stats.ratioPct + "%)";
      document.getElementById("statMean").textContent =
        state.activeLayer === "zone"
          ? "5 类分区"
          : root.Colormaps.formatValue(state.activeLayer, filterRes.stats.mean);

      var layerMeta = root.LAYERS[state.activeLayer];
      document.getElementById("mapActiveTitle").textContent = layerMeta.title;
      document.getElementById("mapActiveDesc").textContent = layerMeta.description;
      document.getElementById("mapPillLayer").textContent = layerMeta.shortTitle;
      document.getElementById("mapPillFilter").textContent =
        "命中 " + filterRes.stats.matched + " 格网 (" + filterRes.stats.ratioPct + "%)";

      mapCtrl.setState({
        activeLayer: state.activeLayer,
        matchedSet: matchedSet,
        highlightHotspots: state.highlightHotspots,
        selectedIndex: state.selectedIndex,
        showGraticule: state.showGraticule,
        showStations: state.showStations,
        customLayer: state.customLayer,
        demData: state.demData,
        theme: state.theme
      });

      updateLegend();
      refreshPixelAndSim(Boolean(animateNumbers));
      refreshTimeline();
    }

    function selectCoordinates(lat, lon, label, presetId) {
      var hit = root.Engine.findNearestCell(dataset.cells, lon, lat);
      document.querySelectorAll("#stationChips .chip-btn").forEach(function (btn) {
        btn.classList.toggle("is-active", Boolean(presetId && btn.dataset.presetId === presetId));
      });
      if (hit.cell) {
        state.selectedIndex = hit.index;
        refreshAll(true);
        if (root.Motion) {
          root.Motion.pulseElement(document.getElementById("pixelDiagCard"));
        }
        var note = hit.insideBasin
          ? "已定位至 " + (label || "选定位置") + "（匹配网格 " + hit.cell[1].toFixed(2) + "°N, " + hit.cell[0].toFixed(2) + "°E）"
          : "坐标位于流域外（最近边界网格距离 " + hit.distKm + " km），已自动吸附至最近流域像元";
        setStatus(note);
        showToast(note);
      }
    }

    var globeCtrl = root.initGlobeIntro({
      bounds: dataset.meta.bounds,
      onConfirm: function (lat, lon) {
        selectCoordinates(lat, lon, "地球选区点");
      }
    });

    // Event Bindings: Left Rail
    document.getElementById("hotspotSwitch").addEventListener("click", function (e) {
      state.onlyNegativeSI = !state.onlyNegativeSI;
      e.currentTarget.classList.toggle("is-on", state.onlyNegativeSI);
      refreshAll();
    });

    document.getElementById("hotspotOutlineSwitch").addEventListener("click", function (e) {
      state.highlightHotspots = !state.highlightHotspots;
      e.currentTarget.classList.toggle("is-on", state.highlightHotspots);
      refreshAll();
    });

    document.getElementById("graticuleSwitch").addEventListener("click", function (e) {
      state.showGraticule = !state.showGraticule;
      e.currentTarget.classList.toggle("is-on", state.showGraticule);
      refreshAll();
    });

    document.getElementById("stationSwitch").addEventListener("click", function (e) {
      state.showStations = !state.showStations;
      e.currentTarget.classList.toggle("is-on", state.showStations);
      refreshAll();
    });

    zoneSelect.addEventListener("change", function (e) {
      state.zoneFilter = Number(e.target.value) || 0;
      refreshAll();
    });

    document.getElementById("thresholdSwitch").addEventListener("click", function (e) {
      state.thresholdEnabled = !state.thresholdEnabled;
      e.currentTarget.classList.toggle("is-on", state.thresholdEnabled);
      refreshAll();
    });

    document.getElementById("thresholdOpSelect").addEventListener("change", function (e) {
      state.thresholdOp = e.target.value;
      if (state.thresholdEnabled) refreshAll();
    });

    document.getElementById("thresholdValInput").addEventListener("input", function (e) {
      state.thresholdValue = Number(e.target.value);
      if (state.thresholdEnabled) refreshAll();
    });

    document.getElementById("resetFiltersBtn").addEventListener("click", function () {
      state.onlyNegativeSI = false;
      state.zoneFilter = 0;
      state.thresholdEnabled = false;
      document.getElementById("hotspotSwitch").classList.remove("is-on");
      document.getElementById("thresholdSwitch").classList.remove("is-on");
      zoneSelect.value = "0";
      refreshAll();
      showToast("已重置空间筛选条件");
    });

    document.getElementById("zoomInBtn").addEventListener("click", function () { mapCtrl.zoomBy(1.25); });
    document.getElementById("zoomOutBtn").addEventListener("click", function () { mapCtrl.zoomBy(0.8); });
    document.getElementById("zoomResetBtn").addEventListener("click", function () { mapCtrl.resetView(); });

    // Phase-Space Sliders & Interactive Canvas
    var vpdSlider = document.getElementById("vpdSlider");
    var precSlider = document.getElementById("precSlider");
    vpdSlider.addEventListener("input", function (e) {
      state.vpd = Number(e.target.value);
      refreshPixelAndSim(false);
    });
    precSlider.addEventListener("input", function (e) {
      state.prec5 = Number(e.target.value);
      refreshPixelAndSim(false);
    });

    document.getElementById("applyDefaultThreshBtn").addEventListener("click", function () {
      state.vpd = 0.96;
      state.prec5 = 195;
      vpdSlider.value = "0.96";
      precSlider.value = "195";
      refreshPixelAndSim(true);
      if (root.Motion) {
        root.Motion.pulseElement(document.getElementById("diagnosisBox"));
      }
    });

    var phaseCanvas = document.getElementById("phaseChartCanvas");
    var phaseDragging = false;
    function updatePhaseFromPointer(e) {
      if (!bootstrap._phaseHandle) return;
      var pt = bootstrap._phaseHandle.coordsFromClient(e.clientX, e.clientY);
      state.vpd = Math.max(0.2, Math.min(1.6, pt.vpd));
      state.prec5 = Math.max(40, Math.min(460, pt.prec5));
      vpdSlider.value = String(state.vpd);
      precSlider.value = String(state.prec5);
      refreshPixelAndSim(false);
    }
    phaseCanvas.addEventListener("mousedown", function (e) {
      phaseDragging = true;
      updatePhaseFromPointer(e);
    });
    global.addEventListener("mousemove", function (e) {
      if (phaseDragging) updatePhaseFromPointer(e);
    });
    global.addEventListener("mouseup", function () {
      phaseDragging = false;
    });

    // Timeline Controls
    document.getElementById("precWindowSelect").addEventListener("change", function (e) {
      state.precWindow = Number(e.target.value) || 5;
      refreshTimeline();
    });

    document.getElementById("precThreshInput").addEventListener("input", function (e) {
      var v = Number(e.target.value);
      if (Number.isFinite(v) && v >= 20 && v <= 600) {
        state.precThresh = v;
        refreshTimeline();
        refreshPixelAndSim(false);
      }
    });

    document.getElementById("yearRangeSelect").addEventListener("change", function (e) {
      state.yearRange = e.target.value;
      state.hoverClimIdx = -1;
      refreshTimeline();
    });

    document.getElementById("showTempSwitch").addEventListener("click", function (e) {
      state.showTemp = !state.showTemp;
      e.currentTarget.classList.toggle("is-on", state.showTemp);
      refreshTimeline();
    });

    var climateCanvas = document.getElementById("climateChartCanvas");
    climateCanvas.addEventListener("mousemove", function (e) {
      if (!bootstrap._timelineHandle) return;
      var idx = bootstrap._timelineHandle.indexFromClientX(e.clientX);
      if (idx !== state.hoverClimIdx) {
        state.hoverClimIdx = idx;
        refreshTimeline();
      }
    });
    climateCanvas.addEventListener("mouseleave", function () {
      if (state.hoverClimIdx !== -1) {
        state.hoverClimIdx = -1;
        refreshTimeline();
      }
    });

    // Topbar Actions
    document.getElementById("reopenGlobeBtn").addEventListener("click", function () {
      globeCtrl.reopen();
    });

    themeBtn.addEventListener("click", function () {
      state.theme = state.theme === "light" ? "dark" : "light";
      document.documentElement.setAttribute("data-theme", state.theme);
      localStorage.setItem("huai_ecohydro_theme", state.theme);
      if (themeLabel) themeLabel.textContent = state.theme === "dark" ? "浅色制图" : "深色模式";
      refreshAll(false);
    });

    document.getElementById("exportPngBtn").addEventListener("click", function () {
      var layerMeta = root.LAYERS[state.activeLayer];
      mapCtrl.exportPng(
        root.SOFTWARE_NAME + " · " + layerMeta.title,
        "研究流域: 淮河流域 (2001–2024) | 筛选格网: " + bootstrap._filterRes.stats.matched + "/" + dataset.meta.gridCount
      );
      showToast("专题空间分布图 PNG 已导出");
    });

    document.getElementById("exportCsvBtn").addEventListener("click", function () {
      var count = root.Export.exportFilteredCsv(dataset.cells, bootstrap._filterRes.matchedIndices);
      showToast("已导出筛选结果 CSV（共 " + count + " 条格网记录）");
    });

    document.getElementById("exportReportBtn").addEventListener("click", function () {
      var layerMeta = root.LAYERS[state.activeLayer];
      var snapUrl = mapCtrl.getSnapshotDataUrl(
        root.SOFTWARE_NAME + " · " + layerMeta.title,
        "研究流域: 淮河流域 (2001–2024) | 筛选格网: " + bootstrap._filterRes.stats.matched + "/" + dataset.meta.gridCount
      );
      root.Export.exportDiagnosticReportHtml({
        dataset: dataset,
        activeLayer: state.activeLayer,
        selectedCell: dataset.cells[state.selectedIndex],
        simEval: bootstrap._lastSimEval,
        filterStats: bootstrap._filterRes.stats,
        climateSummary: bootstrap._climComputed.summary,
        mapSnapshotUrl: snapUrl
      });
      showToast("综合生态水文诊断报告 HTML 已生成并下载");
    });

    // Modals with GSAP transitions
    function openModal(id) {
      var el = document.getElementById(id);
      if (!el) return;
      if (root.Motion) root.Motion.openModal(el);
      else el.classList.add("is-open");
    }
    function closeModals() {
      document.querySelectorAll(".modal-backdrop.is-open").forEach(function (m) {
        if (root.Motion) root.Motion.closeModal(m);
        else m.classList.remove("is-open");
      });
    }

    document.getElementById("openGuideBtn").addEventListener("click", function () { openModal("guideModal"); });
    document.getElementById("openUploadBtn").addEventListener("click", function () { openModal("uploadModal"); });
    document.querySelectorAll("[data-close-modal]").forEach(function (btn) {
      btn.addEventListener("click", closeModals);
    });
    document.querySelectorAll(".modal-backdrop").forEach(function (m) {
      m.addEventListener("click", function (e) {
        if (e.target === m) closeModals();
      });
    });
    global.addEventListener("keydown", function (e) {
      if (e.key === "Escape") closeModals();
    });

    // File Upload Handlers
    document.getElementById("customSpatialInput").addEventListener("change", async function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        var text = await file.text();
        state.customLayer = root.Engine.parseCustomSpatialCsv(text, file.name);
        if (state.activeLayer === "dem") state.activeLayer = "si";
        refreshAll(false);
        showToast("已导入自定义空间图层：" + file.name + " (" + state.customLayer.points.length + " 点)");
        closeModals();
      } catch (err) {
        showToast("空间 CSV 导入失败：" + err.message);
      }
    });

    document.getElementById("clearSpatialBtn").addEventListener("click", function () {
      state.customLayer = null;
      document.getElementById("customSpatialInput").value = "";
      refreshAll(false);
      showToast("已清除自定义空间叠加层");
    });

    document.getElementById("customDemInput").addEventListener("change", async function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        var text = await file.text();
        state.demData = root.Engine.parseAscDem(text, file.name);
        state.activeLayer = "dem";
        refreshAll(false);
        showToast("已载入自定义 DEM：" + state.demData.ncols + "×" + state.demData.nrows);
        closeModals();
      } catch (err) {
        showToast("DEM 解析失败：" + err.message);
      }
    });

    document.getElementById("resetDemBtn").addEventListener("click", function () {
      state.demData = null;
      document.getElementById("customDemInput").value = "";
      refreshAll(false);
      showToast("已恢复默认王家坝 90m DEM 地形预览");
    });

    document.getElementById("customClimateInput").addEventListener("change", async function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      try {
        var text = await file.text();
        var parsed = root.Engine.parseCustomClimateCsv(text, file.name);
        state.climateSource = parsed.climate;
        state.climateLabel = "自定义序列: " + parsed.name + " (" + parsed.climate.length + " 月)";
        state.hoverClimIdx = -1;
        refreshTimeline();
        showToast("已切换气象时间序列：" + parsed.name);
        closeModals();
      } catch (err) {
        showToast("气象序列导入失败：" + err.message);
      }
    });

    document.getElementById("resetClimateBtn").addEventListener("click", function () {
      state.climateSource = dataset.climate;
      state.climateLabel = "淮河流域 2001–2024 月尺度气象序列";
      state.hoverClimIdx = -1;
      document.getElementById("customClimateInput").value = "";
      refreshTimeline();
      showToast("已恢复淮河流域 2001–2024 默认气象序列");
    });

    var initHit = root.Engine.findNearestCell(dataset.cells, 115.62, 32.42);
    state.selectedIndex = initHit.index >= 0 ? initHit.index : 0;
    refreshAll(false);
  }

  global.addEventListener("DOMContentLoaded", bootstrap);
})(typeof window !== "undefined" ? window : globalThis);
