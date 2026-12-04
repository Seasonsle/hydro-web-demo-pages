(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro = global.HuaiEcoHydro || {};

  function triggerDownload(filename, content, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 1000);
  }

  function exportFilteredCsv(cells, matchedIndices) {
    var indices = matchedIndices && matchedIndices.length
      ? matchedIndices
      : cells.map(function (_, i) { return i; });

    var header = [
      "经度(Lon)",
      "纬度(Lat)",
      "实测GPP(gC/m2/mo)",
      "重建GPP(gC/m2/mo)",
      "空间残差",
      "主导分区编码",
      "主导控制机制",
      "SHAP_VPD",
      "SHAP_AntePrec5m",
      "SHAP_AnteTemp3m",
      "SHAP_Soil",
      "SHAP_PET",
      "协同指数SI",
      "VPD胁迫风险概率"
    ].join(",");

    var lines = [header];
    for (var i = 0; i < indices.length; i += 1) {
      var c = cells[indices[i]];
      if (!c) continue;
      var z = root.ZONES[c[5]];
      lines.push([
        c[0],
        c[1],
        c[2],
        c[3],
        c[4],
        c[5],
        z ? z.name : "",
        c[6],
        c[7],
        c[8],
        c[9],
        c[10],
        c[11] === null ? "" : c[11],
        c[12] === null ? "" : c[12]
      ].join(","));
    }

    var filename = "HuaiEcoHydro_Filtered_Cells_" + new Date().toISOString().slice(0, 10) + ".csv";
    triggerDownload(filename, "\uFEFF" + lines.join("\n"), "text/csv;charset=utf-8");
    return indices.length;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function exportDiagnosticReportHtml(ctx) {
    var cell = ctx.selectedCell;
    var zone = cell && root.ZONES[cell[5]];
    var sim = ctx.simEval;
    var filterStats = ctx.filterStats;
    var climSummary = ctx.climateSummary;
    var meta = ctx.dataset.meta;
    var layerMeta = root.LAYERS[ctx.activeLayer] || root.LAYERS.obs;
    var generatedAt = new Date().toLocaleString("zh-CN");

    var shapRows = root.SHAP_FACTORS.map(function (f) {
      var v = cell ? cell[root.COL_INDEX[f.key]] : 0;
      return "<tr><td>" + escapeHtml(f.label) + "</td><td>" + (v >= 0 ? "+" : "") + v.toFixed(5) + "</td></tr>";
    }).join("");

    var html = [
      "<!DOCTYPE html><html lang='zh-CN'><head><meta charset='UTF-8'>",
      "<title>" + escapeHtml(root.SOFTWARE_NAME) + " - 生态水文诊断报告</title>",
      "<style>",
      "body{font-family:'Microsoft YaHei','PingFang SC',sans-serif;color:#172722;background:#fff;margin:32px auto;max-width:920px;line-height:1.65;}",
      "h1{font-size:21px;margin:0 0 6px;border-bottom:2px solid #1A7459;padding-bottom:8px;}",
      "h2{font-size:15px;margin:22px 0 8px;color:#1A7459;}",
      ".meta{font-size:12px;color:#566A62;margin-bottom:16px;}",
      "table{width:100%;border-collapse:collapse;font-size:12.5px;margin-bottom:12px;}",
      "th,td{border:1px solid #DCD8CC;padding:7px 10px;text-align:left;}",
      "th{background:#F4F2EC;font-weight:700;}",
      ".img-wrap{border:1px solid #DCD8CC;padding:8px;background:#FAF9F5;margin:10px 0;}",
      ".img-wrap img{width:100%;height:auto;display:block;}",
      ".box{padding:12px 14px;background:#F4F2EC;border-left:4px solid #1A7459;font-size:13px;}",
      "@media print{body{margin:12mm;}}",
      "</style></head><body>",
      "<h1>" + escapeHtml(root.SOFTWARE_NAME) + " · 诊断分析报告</h1>",
      "<div class='meta'>软件版本：" + escapeHtml(root.VERSION) + " ｜ 研究流域：" + escapeHtml(meta.basin) + "（" + escapeHtml(meta.period) + "）｜ 当前专题图层：" + escapeHtml(layerMeta.title) + " ｜ 生成时间：" + escapeHtml(generatedAt) + "</div>",
      "<h2>一、流域总体模型评估与当前空间筛选概况</h2>",
      "<table><tr><th>全流域像元数</th><th>Web聚合网格数</th><th>流域R² / RMSE</th><th>协同放大占比(SI&lt;0)</th><th>当前筛选命中网格</th></tr>",
      "<tr><td>" + meta.fullPixelCount + "</td><td>" + meta.gridCount + "</td><td>" + meta.modelMetrics.r2 + " / " + meta.modelMetrics.rmse + " g C/m²·mo</td><td>" + meta.synergyNegPctFull + "%（网格均值 " + meta.synergyNegPctGrid + "%）</td><td>" + filterStats.matched + " / " + filterStats.total + "（" + filterStats.ratioPct + "%）</td></tr></table>",
      "<div class='img-wrap'><img src='" + ctx.mapSnapshotUrl + "' alt='流域专题分布图'/></div>",
      "<h2>二、选定断面/像元生态水文诊断</h2>",
      "<table><tr><th>像元经纬度</th><th>实测 GPP</th><th>重建 GPP</th><th>空间残差</th><th>协同指数 SI</th><th>VPD 胁迫风险</th><th>主导控制分区</th></tr>",
      "<tr><td>" + (cell ? cell[1].toFixed(3) + "°N, " + cell[0].toFixed(3) + "°E" : "—") + "</td>",
      "<td>" + (cell ? cell[2].toFixed(1) : "—") + "</td>",
      "<td>" + (cell ? cell[3].toFixed(1) : "—") + "</td>",
      "<td>" + (cell ? cell[4].toFixed(1) : "—") + "</td>",
      "<td>" + (cell && cell[11] !== null ? cell[11].toFixed(4) : "—") + "</td>",
      "<td>" + (cell && cell[12] !== null ? (cell[12] * 100).toFixed(1) + "%" : "—") + "</td>",
      "<td>" + escapeHtml(zone ? zone.name : "—") + "</td></tr></table>",
      "<table><tr><th>SHAP 归因驱动因子</th><th>边际贡献值 (SHAP)</th></tr>" + shapRows + "</table>",
      "<h2>三、双阈值相空间情境推演结果</h2>",
      "<table><tr><th>设定 VPD / 阈值</th><th>设定前期降水 / 阈值</th><th>相空间象限</th><th>复合干旱风险评分</th><th>预估灾后恢复时间 TtR</th></tr>",
      "<tr><td>" + sim.vpd + " / " + sim.vpdThresh + " kPa</td><td>" + sim.prec5 + " / " + sim.precThresh + " mm</td><td>" + escapeHtml(sim.quadrantName) + "</td><td>" + sim.riskScore + " / 100</td><td>" + sim.estimatedTtR + " 个月</td></tr></table>",
      "<div class='box'><strong>生态水文诊断建议：</strong>" + escapeHtml(sim.advice) + "</div>",
      "<h2>四、" + escapeHtml(meta.period) + " 前期水文记忆时间序列特征</h2>",
      "<table><tr><th>统计总月数</th><th>前期亏缺月数</th><th>最长连续亏缺时长与时段</th><th>极端最低前期降水</th><th>月均降水 / 均温</th></tr>",
      "<tr><td>" + climSummary.count + " 个月</td><td>" + climSummary.deficitCount + " 个月（" + climSummary.deficitPct + "%）</td><td>" + climSummary.longestStreak + " 个月（" + escapeHtml(climSummary.maxStreakPeriod) + "）</td><td>" + climSummary.minAntePrec + " mm（" + escapeHtml(climSummary.minAntePrecDate) + "）</td><td>" + climSummary.meanPrec + " mm / " + climSummary.meanTemp + " ℃</td></tr></table>",
      "</body></html>"
    ].join("\n");

    var filename = "HuaiEcoHydro_Diagnostic_Report_" + new Date().toISOString().slice(0, 10) + ".html";
    triggerDownload(filename, html, "text/html;charset=utf-8");
  }

  root.Export = {
    exportFilteredCsv: exportFilteredCsv,
    exportDiagnosticReportHtml: exportDiagnosticReportHtml
  };
})(typeof window !== "undefined" ? window : globalThis);
