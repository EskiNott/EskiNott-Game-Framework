---
name: dev-workbench
description: Automatically equip new or modified game features with dual-track data tables, asset manifest bindings, declarative dev-companion registrations, gyms, and console commands inside the unified Electron Dev Workbench.
---

# 开发工作台与伴生配置流程

当新增、修改或删除游戏特性时使用本流程，确保**数据表**、**资产绑定清单**、**调试伴生模块**和**训练场**与游戏代码同生共死、持续演进，并统一接入游戏项目的**开发工作台**。

## 触发矩阵

| 变更类型 | 必须同步完成 |
| --- | --- |
| 新增/实质修改玩法数值、平衡参数 | 将数值收敛进 `data/schemas/` + `data/tables/`（禁止硬编码魔数），同步更新校验与伴生调参项 |
| 新增/实质修改敌人 AI 或复杂行为 | 更新对应**数据表**与外键引用，补充控制台命令（生成/切状态）与可重置**训练场** |
| 新增/实质修改技能、武器或连招机制 | 绑定逻辑 ID 至 `data/asset-manifest.json`，提供调试命令或**训练场**验证入口 |
| 新增/实质修改材质、光照或后处理 | 将关键 Three.js / TSL 参数接入 LookDev 分组及必要的 3D 辅助线开关（视觉部分同时遵循 `art-production`） |
| 新增/实质修改关卡机制或空间交互 | 补充**训练场**入口、重置动作与必要的辅助线开关 |
| 删除特性 | 同步删除对应**调试伴生模块**、废弃表字段与失效**训练场**，禁止留僵尸入口 |
| 纯内部重构或非参数化小修 | 不强制新增工具或**训练场**，但须保证既有伴生模块与校验门禁继续通过 |

## 双轨数据与自定义策划表（80/15/5 分级）

1. **双轨解耦**：玩法数值、AI 配置与预设放纯 JSON **数据表**（`data/tables/*.json`），结构契约使用标准 JSON Schema（`data/schemas/*.schema.json`）；逻辑 ID 到资产文件路径的映射独立放 `data/asset-manifest.json`，玩法表内禁止直写文件路径或 `uid://`。
2. **按玩法概念拆表与展示元数据**：按游戏概念拆表（如敌人、武器、波次）并以规范小写 `snake_case` 字符串 ID 关联。Schema 字段通过 `x-eskinott` 提供 `label`（中文名）、`group`（属性分组）、`widget`（`slider` / `number` / `text` / `toggle` / `enum` / `color` / `vec3` / `ref`）、`ref`（外键目标表）、`min` / `max` / `step` 与 `description`。
3. **80/15/5 承载分级**：
   - **~80% 常规表**：依靠 Schema 展示元数据交由**开发工作台**通用分组表单自动生成，禁止手写重复表单。
   - **~15% 通用复杂结构**（曲线、时间轴、节点图）：按首个真实需求懒创建，优先调研开源控件。
   - **~5% 独创复杂配置**：允许在该特性旁挂接专属扩展视图，但必须读写同一份**数据表**并通过同一校验与写回管线。
4. **核心新表首建确认**：首次新建核心策划大表或大幅重构表结构时，先向人类展示表拆分与字段分组并获确认后再批量填充；结构确定后的条目增改与微调自动执行。
5. **Clean-Break 演进**：Schema 变化时在同一任务中迁移全量数据并删除废弃字段，通过框架 `@eskinott/game-framework/devtools` 的 `validateDataSet` 校验。

## 复用优先、开源先查与统一交互契约

- **内部复用优先**：优先使用框架 `@eskinott/game-framework/devtools`（注册表、内存覆盖、录制导出）、`@eskinott/game-framework/devtools-preload` 与工作台既有通用控件；禁止为单个特性手写独立风格的悬浮调试面板。
- **通用能力先查开源**：需要通用基础设施或复杂工作台组件时，先调研并向人类提交 1–2 个成熟、商用友好许可（`MIT` / `Apache-2.0` / `BSD` / `Zlib`）且已核实真实包名与版本的开源候选，批准后封装在薄适配层后使用。严禁离线编造包名、版本或 URL，严禁直接修改上游源码；核心差异化游戏玩法自研。
- **统一交互契约**：所有调试能力统一走工作台快捷键呼出、焦点拦截与 Pointer Lock 释放、顶部时间条（暂停 / +1 tick / 倍速 / 弹出副窗 / 导出检查场景）、Base/Override 差异高亮、单项与整表重置、Pin 钉选和校验后写回仓库。

## 持续演进与三道硬闸门

- **伴生同址**：每个可调试特性的**调试伴生模块**（如 `dev.ts`）紧邻特性源码存放，支持 HMR 热替换与卸载清理（无幽灵条目）。
- **构建期剥离**：模板仅在 `if (import.meta.env.DEV)` 分支内动态发现并加载伴生模块、工作台 UI 与 `exposeDevtoolsBridge()`，确保生产构建物理剥离。
- **主进程三条件开关**：`startDesktop({ devtools: { enabled: true, writeAllowlist, validateWrite } })` 仅在未打包、非自动化检查且显式启用时开放白名单写回与独立副窗；写回严格校验、2 空格稳定键序原子替换，绝不自动提交 Git。
- **自动化检查隔离**：D1 门禁扫描生产构建产物确认零工作台与开发态 IPC 残留；`inspection` 模式下自动隐藏工作台并锁定基准数据，仅接受场景显式传入的覆盖。

## 交付自检

完成特性后在汇报中简述：新增/更新/删除了哪些**数据表**、**资产绑定清单**项、**调试伴生模块**注册项与**训练场**/命令，以及 D1 校验（含零残留检查）与复查结果。
