(function (global) {
  "use strict";

  var root = global.HuaiEcoHydro || {};

  root.VERSION = "V1.0";
  root.SOFTWARE_NAME = "淮河流域植被生产力与复合干旱生态水文诊断系统";
  root.SHORT_NAME = "HuaiEcoHydro Studio V1.0";

  root.THRESHOLDS = {
    vpd: 0.82,
    prec5: 233
  };

  root.COL_INDEX = {
    lon: 0,
    lat: 1,
    obs: 2,
    pred: 3,
    err: 4,
    zone: 5,
    svpd: 6,
    sap5: 7,
    sat3: 8,
    ssoil: 9,
    spet: 10,
    si: 11,
    risk: 12
  };

  root.LAYERS = {
    obs: {
      key: "obs",
      title: "实测总初级生产力 (Observed GPP)",
      shortTitle: "实测 GPP",
      unit: "g C/m²·month",
      cmap: "gpp",
      swatch: "#2B8C67",
      range: [20, 175],
      description: "MODIS 卫星观测植被总初级生产力多年均值空间分布（2001–2024）"
    },
    pred: {
      key: "pred",
      title: "模型重建生产力 (Predicted GPP)",
      shortTitle: "重建 GPP",
      unit: "g C/m²·month",
      cmap: "gpp",
      swatch: "#1A7459",
      range: [40, 165],
      description: "基于时空深度学习框架重建的流域月尺度 GPP 空间分布（R²=0.8411）"
    },
    err: {
      key: "err",
      title: "重建残差分布 (Spatial Error)",
      shortTitle: "空间残差",
      unit: "g C/m²·month",
      cmap: "diverging",
      swatch: "#3D85A8",
      range: [-35, 35],
      description: "重建 GPP 与观测 GPP 的空间偏差分布，零值附近代表高拟合精度"
    },
    zone: {
      key: "zone",
      title: "生态水文主导分区 (Ecological Regimes)",
      shortTitle: "主导分区",
      unit: "5类分区",
      cmap: "zone",
      swatch: "#D95F02",
      range: [1, 5],
      description: "基于 SHAP 绝对贡献度识别的像元级主导生态水文控制分区"
    },
    si: {
      key: "si",
      title: "复合干旱协同指数 (Synergy Index)",
      shortTitle: "协同指数 SI",
      unit: "SI",
      cmap: "diverging",
      swatch: "#C75137",
      range: [-0.015, 0.045],
      description: "负值（红褐色）表示大气干旱与前期降水亏缺产生超线性叠加放大效应"
    },
    risk: {
      key: "risk",
      title: "VPD 胁迫风险概率 (Risk Probability)",
      shortTitle: "VPD 风险",
      unit: "概率 0–1",
      cmap: "risk",
      swatch: "#C98A1C",
      range: [0.18, 0.56],
      description: "高大气饱和水汽压差跨越临界阈值引发植被生产力衰减的条件概率"
    },
    dem: {
      key: "dem",
      title: "王家坝数字高程底图 (DEM Terrain)",
      shortTitle: "地形 DEM",
      unit: "m",
      cmap: "terrain",
      swatch: "#6A9955",
      range: [15, 2020],
      description: "支持默认王家坝 90m DEM 地形渲染及本地 Esri ASCII Grid 栅格导入"
    }
  };

  root.ZONES = {
    1: {
      code: 1,
      name: "大气需水主导 (VPD)",
      short: "大气需水",
      feature: "vpd",
      color: "#D95F02",
      desc: "当前大气蒸散发需求（VPD）对植被光合碳吸收起首要控制作用。"
    },
    2: {
      code: 2,
      name: "前期降水主导 (Ante_Prec_5m)",
      short: "前期降水",
      feature: "Ante_Prec_5m",
      color: "#2563A6",
      desc: "前 5 个月累积降水形成的流域水文记忆主导该像元生产力波动。"
    },
    3: {
      code: 3,
      name: "前期热量主导 (Ante_Temp_3m)",
      short: "前期热量",
      feature: "Ante_Temp_3m",
      color: "#D99B26",
      desc: "前 3 个月积温背景通过物候发育与生长季启动调控植被生产力。"
    },
    4: {
      code: 4,
      name: "土壤水分主导 (Soil)",
      short: "土壤水分",
      feature: "soil",
      color: "#1A7459",
      desc: "根区土壤含水量直接决定干旱期水分补给与植被缓冲能力。"
    },
    5: {
      code: 5,
      name: "潜在蒸散主导 (PET)",
      short: "潜在蒸散",
      feature: "petPM",
      color: "#7B5EA7",
      desc: "能量与最大蒸散发能力主导该区域的水碳耦合响应过程。"
    }
  };

  root.PRESETS = [
    {
      id: "center",
      name: "淮河流域中心",
      short: "流域中心",
      lat: 33.50,
      lon: 116.80,
      note: "皖北半湿润气候过渡带典型网格"
    },
    {
      id: "wjb",
      name: "上游·王家坝",
      short: "王家坝",
      lat: 32.42,
      lon: 115.62,
      note: "淮河干流关键水文控制与生态过渡断面"
    },
    {
      id: "bengbu",
      name: "中游·蚌埠",
      short: "蚌埠闸",
      lat: 32.94,
      lon: 117.36,
      note: "淮河中游农田与水资源调配核心断面"
    },
    {
      id: "xuzhou",
      name: "北翼平原·徐州",
      short: "徐州北翼",
      lat: 34.26,
      lon: 117.18,
      note: "黄淮北翼高纬度恢复滞后敏感区"
    },
    {
      id: "xinyang",
      name: "大别山北麓·信阳",
      short: "信阳南麓",
      lat: 32.13,
      lon: 114.07,
      note: "南部湿润丘陵高植被生产力区"
    }
  ];

  root.SHAP_FACTORS = [
    { key: "svpd", label: "大气水汽压差 (VPD)" },
    { key: "sap5", label: "前期5月降水 (Ante_Prec_5m)" },
    { key: "sat3", label: "前期3月气温 (Ante_Temp_3m)" },
    { key: "ssoil", label: "土壤含水量 (Soil)" },
    { key: "spet", label: "潜在蒸散发 (PET)" }
  ];

  global.HuaiEcoHydro = root;
})(typeof window !== "undefined" ? window : globalThis);
