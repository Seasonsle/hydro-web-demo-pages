# 淮河流域植被生产力与复合干旱生态水文诊断系统 V1.0（HuaiEcoHydro Studio V1.0）

本项目已部署至 GitHub Pages（发布分支：`main`，发布目录：`/docs`）：

- 在线访问地址：<https://seasonsle.github.io/hydro-web-demo-pages/>
- 早期前端原型归档：[docs/hydro_platform_demo.html](docs/hydro_platform_demo.html)

## 核心功能概述

- **三维地球选区与定位**：基于本地等距圆柱纹理与球面光照投影，支持拖拽旋转、球面点击反投影与淮河典型断面一键定位。
- **流域专题制图与空间筛选**：集成淮河流域 2001–2024 年 29,675 原像元聚合而成的 5,133 个 0.08° 诊断网格，提供实测 GPP、重建 GPP、空间残差、5 类生态水文主导分区、复合干旱协同指数 (SI)、VPD 胁迫风险概率及王家坝 90 m DEM 地形视图。
- **像元级 SHAP 归因与双阈值相空间推演**：支持单点 5 因子 SHAP 边际贡献分解，以及基于 `VPD = 0.82 kPa` 与 `Ante_prec_5 = 233 mm` 临界阈值的四象限复合干旱风险与灾后恢复时间（TtR）实时推演。
- **Nature 风格科学图表与 GSAP 交互动效**：配备流域指标概览带、悬浮缩放控制坞、浅/深色双主题及 GPU 加速动效编排，纯本地运行无外部依赖。
- **2001–2024 前期水文记忆时序诊断与数据导入/导出**：支持自定义窗口/阈值分析、外部 CSV/DEM 导入以及高清地图 PNG、格网数据 CSV 与可打印 HTML 综合诊断报告一键导出。

## 目录结构

- `docs/index.html`：主应用入口
- `docs/css/`：浅/深色双主题、概览带与工作台布局样式
- `docs/js/`：三维地球、GSAP 动效编排（含本地 `js/vendor/gsap.min.js`）、空间计算引擎、制图与图表渲染、导出模块
- `docs/data/huaihe_dataset.js`：2001–2024 淮河流域空间网格与月尺度气象数据集
- `docs/assets/` 与 `docs/dem_assets/`：本地全球纹理与王家坝 DEM 底图
- `docs/hydro_platform_demo.html`：早期水文平台前端演示原型归档
