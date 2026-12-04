(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};

  function getCellField(cell, key) {
    if (!cell) return null;
    var idx = root.COL_INDEX[key];
    return typeof idx === "number" ? cell[idx] : null;
  }

  function medianOf(sorted) {
    var n = sorted.length;
    if (!n) return null;
    var mid = Math.floor(n / 2);
    return n % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  }

  /**
   * Locate the nearest spatial cell using cosine-latitude weighted metric.
   */
  function findNearestCell(cells, lon, lat) {
    if (!cells || !cells.length || !Number.isFinite(lon) || !Number.isFinite(lat)) {
      return { cell: null, index: -1, distKm: Infinity, insideBasin: false };
    }
    var cosLat = Math.cos((lat * Math.PI) / 180);
    var bestIdx = 0;
    var bestD2 = Infinity;
    for (var i = 0; i < cells.length; i += 1) {
      var dx = (cells[i][0] - lon) * cosLat;
      var dy = cells[i][1] - lat;
      var d2 = dx * dx + dy * dy;
      if (d2 < bestD2) {
        bestD2 = d2;
        bestIdx = i;
      }
    }
    var distKm = Math.sqrt(bestD2) * 111.32;
    return {
      cell: cells[bestIdx],
      index: bestIdx,
      distKm: Math.round(distKm * 100) / 100,
      insideBasin: distKm <= 25
    };
  }

  /**
   * Filter basin cells by compound drought hotspots, ecological regime, and active layer threshold.
   */
  function filterCells(cells, options) {
    var opts = options || {};
    var activeLayer = opts.activeLayer || "obs";
    var metricKey = activeLayer === "dem" ? "obs" : activeLayer;
    var onlyNegSI = Boolean(opts.onlyNegativeSI);
    var zoneFilter = opts.zoneFilter ? Number(opts.zoneFilter) : 0;
    var threshOn = Boolean(opts.thresholdEnabled);
    var threshOp = opts.thresholdOp === "lt" ? "lt" : "gt";
    var threshVal = Number(opts.thresholdValue);

    var matchedIndices = [];
    var values = [];
    var negSiTotal = 0;
    var validSiTotal = 0;

    for (var i = 0; i < cells.length; i += 1) {
      var c = cells[i];
      var si = c[11];
      if (si !== null && Number.isFinite(si)) {
        validSiTotal += 1;
        if (si < 0) negSiTotal += 1;
      }

      if (onlyNegSI && (si === null || !Number.isFinite(si) || si >= 0)) {
        continue;
      }
      if (zoneFilter > 0 && c[5] !== zoneFilter) {
        continue;
      }
      var v = getCellField(c, metricKey);
      if (threshOn && Number.isFinite(threshVal)) {
        if (v === null || !Number.isFinite(v)) continue;
        if (threshOp === "lt" && !(v < threshVal)) continue;
        if (threshOp === "gt" && !(v >= threshVal)) continue;
      }

      matchedIndices.push(i);
      if (v !== null && Number.isFinite(v)) {
        values.push(v);
      }
    }

    values.sort(function (a, b) { return a - b; });
    var sum = 0;
    for (var j = 0; j < values.length; j += 1) sum += values[j];

    return {
      matchedIndices: matchedIndices,
      stats: {
        total: cells.length,
        matched: matchedIndices.length,
        ratioPct: cells.length ? Math.round((matchedIndices.length * 10000) / cells.length) / 100 : 0,
        min: values.length ? values[0] : null,
        max: values.length ? values[values.length - 1] : null,
        mean: values.length ? sum / values.length : null,
        median: medianOf(values),
        negSiCount: negSiTotal,
        negSiPct: validSiTotal ? Math.round((negSiTotal * 10000) / validSiTotal) / 100 : 0
      }
    };
  }

  /**
   * Compute sliding-window antecedent precipitation & temperature indicators and drought deficit streaks.
   */
  function computeAntecedentSeries(climate, precWindow, tempWindow, precThreshold) {
    var pw = Math.max(1, Math.round(precWindow || 5));
    var tw = Math.max(1, Math.round(tempWindow || 3));
    var thresh = Number.isFinite(precThreshold) ? precThreshold : 233;

    var monthSums = new Array(13).fill(0);
    var monthCounts = new Array(13).fill(0);
    for (var i = 0; i < climate.length; i += 1) {
      var m = climate[i][1];
      if (m >= 1 && m <= 12) {
        monthSums[m] += climate[i][2];
        monthCounts[m] += 1;
      }
    }
    var climMean = monthSums.map(function (s, idx) {
      return monthCounts[idx] ? s / monthCounts[idx] : 0;
    });

    var rows = [];
    var deficitCount = 0;
    var curStreak = 0;
    var maxStreak = 0;
    var streakEndIdx = -1;
    var minAntePrec = Infinity;
    var minAntePrecDate = "—";
    var sumPrec = 0;
    var sumTemp = 0;

    for (var k = 0; k < climate.length; k += 1) {
      var year = climate[k][0];
      var month = climate[k][1];
      var prec = climate[k][2];
      var temp = climate[k][3];
      sumPrec += prec;
      sumTemp += temp;

      var antePrec = null;
      if (k >= pw - 1) {
        var accP = 0;
        for (var p = k - pw + 1; p <= k; p += 1) accP += climate[p][2];
        antePrec = Math.round(accP * 10) / 10;
      }

      var anteTemp = null;
      if (k >= tw - 1) {
        var accT = 0;
        for (var t = k - tw + 1; t <= k; t += 1) accT += climate[t][3];
        anteTemp = Math.round((accT / tw) * 100) / 100;
      }

      var deficit = antePrec !== null && antePrec < thresh;
      var label = year + "-" + String(month).padStart(2, "0");

      if (deficit) {
        deficitCount += 1;
        curStreak += 1;
        if (curStreak > maxStreak) {
          maxStreak = curStreak;
          streakEndIdx = k;
        }
      } else {
        curStreak = 0;
      }

      if (antePrec !== null && antePrec < minAntePrec) {
        minAntePrec = antePrec;
        minAntePrecDate = label;
      }

      rows.push({
        year: year,
        month: month,
        label: label,
        prec: prec,
        temp: temp,
        precAnomaly: Math.round((prec - climMean[month]) * 10) / 10,
        antePrec: antePrec,
        anteTemp: anteTemp,
        deficit: deficit
      });
    }

    var maxStreakPeriod = "—";
    if (maxStreak > 0 && streakEndIdx >= 0) {
      var startIdx = streakEndIdx - maxStreak + 1;
      maxStreakPeriod = rows[startIdx].label + " ~ " + rows[streakEndIdx].label;
    }

    var validAnteCount = Math.max(1, climate.length - pw + 1);
    return {
      rows: rows,
      summary: {
        count: rows.length,
        deficitCount: deficitCount,
        deficitPct: Math.round((deficitCount * 1000) / validAnteCount) / 10,
        longestStreak: maxStreak,
        maxStreakPeriod: maxStreakPeriod,
        minAntePrec: Number.isFinite(minAntePrec) ? minAntePrec : null,
        minAntePrecDate: minAntePrecDate,
        meanPrec: rows.length ? Math.round((sumPrec / rows.length) * 10) / 10 : 0,
        meanTemp: rows.length ? Math.round((sumTemp / rows.length) * 100) / 100 : 0
      }
    };
  }

  /**
   * Evaluate atmospheric-demand vs hydrological-memory phase space and recovery dynamics.
   */
  function evaluatePhaseSpace(vpd, prec5, lat, vpdThresh, precThresh, cell) {
    var vt = Number.isFinite(vpdThresh) ? vpdThresh : 0.82;
    var pt = Number.isFinite(precThresh) ? precThresh : 233;
    var latVal = Number.isFinite(lat) ? lat : 33.5;

    var highVpd = vpd >= vt;
    var lowSupply = prec5 < pt;

    var quadrantId;
    var quadrantName;
    var badgeTone;
    var advice;

    if (!highVpd && !lowSupply) {
      quadrantId = "Q1";
      quadrantName = "Q1 稳定水热区 (低VPD·高供给)";
      badgeTone = "accent";
      advice = "大气蒸散发需求温和且前期降水充沛，生态系统维持正向水文缓冲，生产力处于稳态。";
    } else if (highVpd && !lowSupply) {
      quadrantId = "Q2";
      quadrantName = "Q2 水文记忆缓冲缓解区 (高VPD·高供给)";
      badgeTone = "hydro";
      advice = "虽出现高 VPD 大气干燥胁迫，但充足的前期降水补给了根区水分，部分缓冲了 GPP 剧烈衰减；建议跟踪前期降水持续消耗速度。";
    } else if (!highVpd && lowSupply) {
      quadrantId = "Q3";
      quadrantName = "Q3 慢性水分亏缺潜伏区 (低VPD·低供给)";
      badgeTone = "amber";
      advice = "前期降水显著低于 233 mm 临界阈值，流域抗旱缓冲容量已逐步枯竭；一旦后期伴随高温高 VPD 过程，极易快速演变为复合协同放大灾害。";
    } else {
      quadrantId = "Q4";
      quadrantName = "Q4 复合干旱协同放大高危区 (高VPD·低供给)";
      badgeTone = "drought";
      advice = "高大气需水与前期水文亏缺同步失衡，触发超线性复合干旱放大效应；植被 GPP 易发生骤降且灾后恢复明显滞后，建议优先纳入补水与生态监测重点区域。";
    }

    var supplyDeficit = Math.max(0, (pt - prec5) / Math.max(1, pt));
    var supplySurplus = Math.max(0, (prec5 - pt) / Math.max(1, pt));
    var demandExcess = Math.max(0, (vpd - vt) / Math.max(0.2, vt));
    var demandMargin = Math.max(0, (vt - vpd) / Math.max(0.2, vt));

    var baseRisk =
      42 * Math.min(1.4, supplyDeficit) +
      28 * Math.min(1.4, demandExcess) -
      14 * Math.min(1.0, supplySurplus) -
      10 * Math.min(1.0, demandMargin) +
      (quadrantId === "Q4" ? 24 * Math.min(1.2, supplyDeficit * 0.6 + demandExcess * 0.4 + 0.35) : 0);

    if (cell && cell[11] !== null && cell[11] < 0) {
      baseRisk += 6;
    }
    var riskScore = Math.max(4, Math.min(99, Math.round(baseRisk + 22)));

    // Anchored to empirical gradients: +0.20 mo/deg latitude, Ante_prec_5 (-0.60) stronger than VPD (+0.13)
    var latTerm = 0.20 * (latVal - 31.0);
    var ttrRaw =
      1.65 +
      latTerm +
      3.1 * supplyDeficit -
      0.55 * Math.min(1.0, supplySurplus) +
      0.68 * demandExcess +
      (quadrantId === "Q4" ? 1.45 * supplyDeficit * demandExcess + 0.45 : 0) +
      (cell && cell[11] !== null && cell[11] < 0 ? 0.35 : 0);
    var estimatedTtR = Math.round(Math.max(0.8, Math.min(12.0, ttrRaw)) * 100) / 100;

    return {
      vpd: Math.round(vpd * 100) / 100,
      prec5: Math.round(prec5),
      lat: Math.round(latVal * 100) / 100,
      vpdThresh: vt,
      precThresh: pt,
      quadrantId: quadrantId,
      quadrantName: quadrantName,
      badgeTone: badgeTone,
      dVpd: Math.round((vpd - vt) * 100) / 100,
      dPrec5: Math.round(prec5 - pt),
      riskScore: riskScore,
      estimatedTtR: estimatedTtR,
      advice: advice
    };
  }

  /**
   * Parse custom spatial CSV containing longitude, latitude and one numeric field.
   */
  function parseCustomSpatialCsv(text, filename) {
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length < 2) throw new Error("空间 CSV 内容为空或缺少数据行");

    var headers = lines[0].replace(/^\uFEFF/, "").split(/[,\t;]/).map(function (h) { return h.trim(); });
    var lower = headers.map(function (h) { return h.toLowerCase(); });

    var lonIdx = lower.findIndex(function (h) { return h === "lon" || h === "longitude" || h === "经度" || h === "x"; });
    var latIdx = lower.findIndex(function (h) { return h === "lat" || h === "latitude" || h === "纬度" || h === "y"; });
    if (lonIdx < 0 || latIdx < 0) {
      throw new Error("未检测到经纬度列（请包含 lon/longitude 与 lat/latitude 表头）");
    }

    var valIdx = lower.findIndex(function (h, i) { return i !== lonIdx && i !== latIdx; });
    if (valIdx < 0) {
      throw new Error("未检测到数值属性列");
    }

    var points = [];
    var minV = Infinity;
    var maxV = -Infinity;
    var minLon = Infinity;
    var maxLon = -Infinity;
    var minLat = Infinity;
    var maxLat = -Infinity;

    for (var i = 1; i < lines.length; i += 1) {
      var cols = lines[i].split(/[,\t;]/);
      var lo = Number(cols[lonIdx]);
      var la = Number(cols[latIdx]);
      var val = Number(cols[valIdx]);
      if (!Number.isFinite(lo) || !Number.isFinite(la) || !Number.isFinite(val)) continue;
      points.push([lo, la, val]);
      if (val < minV) minV = val;
      if (val > maxV) maxV = val;
      if (lo < minLon) minLon = lo;
      if (lo > maxLon) maxLon = lo;
      if (la < minLat) minLat = la;
      if (la > maxLat) maxLat = la;
    }

    if (!points.length) throw new Error("未解析出有效的数值坐标点");
    return {
      name: filename || "自定义空间图层",
      valueCol: headers[valIdx],
      points: points,
      min: minV,
      max: maxV,
      bounds: { minLon: minLon, maxLon: maxLon, minLat: minLat, maxLat: maxLat }
    };
  }

  /**
   * Parse Esri ASCII Grid or pure-numeric CSV DEM file.
   */
  function parseAscDem(text, filename) {
    var rawLines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (rawLines.length < 2) throw new Error("DEM 文件内容过少");

    var header = {};
    var dataStart = 0;
    var headerKeys = ["ncols", "nrows", "xllcorner", "yllcorner", "xllcenter", "yllcenter", "cellsize", "nodata_value"];
    for (var i = 0; i < Math.min(16, rawLines.length); i += 1) {
      var parts = rawLines[i].split(/\s+/);
      var key = parts[0].toLowerCase();
      var val = Number(parts[1]);
      if (headerKeys.indexOf(key) !== -1 && Number.isFinite(val)) {
        header[key] = val;
        dataStart = i + 1;
      } else {
        break;
      }
    }

    var nodata = Number.isFinite(header.nodata_value) ? header.nodata_value : -9999;
    var ncols;
    var nrows;
    var values;

    if (Number.isFinite(header.ncols) && Number.isFinite(header.nrows)) {
      ncols = Math.round(header.ncols);
      nrows = Math.round(header.nrows);
      values = rawLines.slice(dataStart).join(" ").split(/\s+/).map(Number).slice(0, ncols * nrows);
      if (values.length < ncols * nrows) throw new Error("ASCII Grid 像元数不足");
    } else {
      var rows = rawLines.map(function (line) {
        return line.split(/[,\s]+/).filter(Boolean).map(Number);
      });
      nrows = rows.length;
      ncols = Math.max.apply(null, rows.map(function (r) { return r.length; }));
      values = [];
      for (var r = 0; r < rows.length; r += 1) {
        for (var c = 0; c < ncols; c += 1) {
          values.push(Number.isFinite(rows[r][c]) ? rows[r][c] : nodata);
        }
      }
    }

    var minV = Infinity;
    var maxV = -Infinity;
    var validCnt = 0;
    for (var k = 0; k < values.length; k += 1) {
      var v = values[k];
      if (Number.isFinite(v) && v !== nodata) {
        validCnt += 1;
        if (v < minV) minV = v;
        if (v > maxV) maxV = v;
      }
    }
    if (!validCnt) throw new Error("DEM 中缺少有效高程数值");

    return {
      name: (filename || "自定义DEM").replace(/\.[^.]+$/, ""),
      ncols: ncols,
      nrows: nrows,
      values: values,
      nodata: nodata,
      min: minV,
      max: maxV
    };
  }

  /**
   * Parse custom monthly climate CSV (Year, Month, Prec, Temp).
   */
  function parseCustomClimateCsv(text, filename) {
    var lines = String(text || "").split(/\r?\n/).map(function (l) { return l.trim(); }).filter(Boolean);
    if (lines.length < 7) throw new Error("气象序列至少需要 6 个月以上数据");

    var headers = lines[0].replace(/^\uFEFF/, "").split(/[,\t;]/).map(function (h) { return h.trim().toLowerCase(); });
    var yIdx = headers.findIndex(function (h) { return h === "year" || h === "年" || h === "yyyy"; });
    var mIdx = headers.findIndex(function (h) { return h === "month" || h === "月" || h === "mm"; });
    var pIdx = headers.findIndex(function (h) { return h.indexOf("prec") !== -1 || h.indexOf("rain") !== -1 || h.indexOf("降水") !== -1; });
    var tIdx = headers.findIndex(function (h) { return h.indexOf("temp") !== -1 || h.indexOf("tmp") !== -1 || h.indexOf("气温") !== -1; });

    if (yIdx < 0 || mIdx < 0 || pIdx < 0) {
      throw new Error("未检测到必要列（需包含 Year, Month, Prec 及可选 Temp 列）");
    }

    var rows = [];
    for (var i = 1; i < lines.length; i += 1) {
      var cols = lines[i].split(/[,\t;]/);
      var y = parseInt(cols[yIdx], 10);
      var m = parseInt(cols[mIdx], 10);
      var p = Number(cols[pIdx]);
      var t = tIdx >= 0 ? Number(cols[tIdx]) : 15.0;
      if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(p)) {
        rows.push([y, m, Math.round(p * 10) / 10, Number.isFinite(t) ? Math.round(t * 100) / 100 : 15.0]);
      }
    }
    if (rows.length < 6) throw new Error("有效月气象记录不足 6 条");
    rows.sort(function (a, b) { return a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]; });
    return { name: filename || "自定义气象序列", climate: rows };
  }

  root.Engine = {
    getCellField: getCellField,
    findNearestCell: findNearestCell,
    filterCells: filterCells,
    computeAntecedentSeries: computeAntecedentSeries,
    evaluatePhaseSpace: evaluatePhaseSpace,
    parseCustomSpatialCsv: parseCustomSpatialCsv,
    parseAscDem: parseAscDem,
    parseCustomClimateCsv: parseCustomClimateCsv
  };
})(typeof window !== "undefined" ? window : globalThis);
