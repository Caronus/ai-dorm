# AI Dorm — Antigravity 桌面端四角色桌宠插件设计方案与实施计划

> **文档说明**：本方案由前期调研与需求确认沉淀而成，已完整对齐本机参考项目、Antigravity 桌面端官方插件接口及本机工具链现状。在新会话中可直接基于本文档进入实施。

---

## 一、已确认需求摘要

| 维度 | 用户已确认方案 |
| :--- | :--- |
| **适配平台** | Antigravity 桌面端（Windows），原生插件形态（`~/.gemini/config/plugins/<name>/`） |
| **源码位置** | `C:\Antigravity\ai-dorm`（通过安装脚本构建并部署至全局插件目录） |
| **呈现形态** | **透明悬浮桌宠 + Antigravity 右侧栏控制台（Aux Pane）双模式** |
| **角色阵容** | **Claude（克小姐）**、**Gemini（极其猫）**、**ChatGPT（防御龙）**、**DeepSeek（大肥鱼）** |
| **美术方案** | 参照本机 CrossPet 与 `C:\Codex\ClaudeGirl` 的角色人设，**100% 全新统一重绘 4 位角色的 Q 版核心动作组（透明 PNG/WebP）+ Canvas 程序化弹性呼吸/眨眼/拖拽果冻/粒子动效** |
| **角色切换与互动** | **不按会话模型自动切角**；采用**手动切换** + **角色间互动（串门小剧场）与可选自动轮换机制**（定时 / 轮次 / 时段） |
| **悬浮窗 HUD** | 头顶聊天气泡（含双人串门对白）+ **脚边精简会话状态与 Token 胶囊** |
| **悬浮窗技术栈** | 插件 Sidecar（Node.js 24）托管轻量 **.NET Framework 4.8 WPF + WebView2** 透明置顶悬浮窗 |

### 待新会话开工前快速确认的 2 项细节
1. **插件 ID / 显示名**：默认使用目录名 `ai-dorm`、显示名 `AI Dorm`（已核实 `~/.gemini/config/plugins/` 下无重名冲突；当前已装插件为 `agy-dart`、`agy-fast`、`agy-smart-compact`、`antigravity-pulse`、`deja`、`egm`）。
2. **Phase 1 美术验收节奏**：先生成 **4 位角色基准母版图** 经你目检确认后再批量重绘 48 张核心动作图，还是一次性统一定稿全部产出后一并预览验收。

---

## 二、本机实测参考与环境盘点

### 1. 角色人设参考（仅作人设与交互参考，美术全部原创重绘）
- **CrossPet 角色设定与台词参考**：`C:\Users\19839\AppData\Local\Programs\CrossPet\characters\`
  - `claude`（克小姐）：暖橘长卷发、橘色雏菊黑丝带发饰、米白黑金欧风礼服裙、橘金琥珀眼、手捧典籍；温婉知性、护书、爱泡茶/可可。
  - `gemini`（极其猫）：蓝紫渐变长卷发、紫白猫耳与呆毛、虹彩四角星发卡、星空藏青偶像短裙、异色/星光眸、蓬松蓝紫猫尾；古灵精怪、语尾带“喵”、反重力漂浮、夜猫子。
  - `gpt`（防御龙）：银白微紫长卷发、白玉龙角与尖耳、淡紫小龙翼、银白鳞纹大龙尾、白金礼服与六边结饰、清冷紫灰眸；高冷傲娇、嘴硬心软、不让摸角但尾巴诚实。
  - `deepseek`（大肥鱼）：深海蓝渐变长发、鲸鳍耳与深蓝鲸尾、白色蕾丝女仆头饰与海蓝鲸鱼纹女仆装、小虎牙元气笑眼；吃货元气、端大白米饭碗、爱摸鱼、被说胖会强调“只是骨架大”。
- **ClaudeGirl 桌面交互参考**：`C:\Codex\ClaudeGirl`
  - Alpha 像素扫描命中矩形：`src/renderer/alpha-shape.ts`
  - 弹簧拖动、惯性释放与多屏工作区反弹：`src/shared/physics.ts`、`src/main/index.ts`
  - 离屏双缓冲防闪烁绘制、脚底 HUD 自动贴合可见角色底边：`src/renderer/pet.ts`
  - K/M/B Token 简写与点击切换总计/明细：`src/shared/token-format.ts`

### 2. 本机已验证构建与运行环境
- **Node.js**：`v24.22.3`（内置 `node:test`、ESM、`fetch`，无需额外安装 `pnpm`/`npm` 即可运行 Sidecar 与测试）
- **Python**：`3.11` + `Pillow 11.1.0`（用于批量抠图、去溢色、统一脚底基线对齐、`512×512` 透明 `.webp` 导出）
- **Windows .NET 4.8 编译器**：`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe` + WPF 程序集（`PresentationCore.dll`、`PresentationFramework.dll`、`WindowsBase.dll`、`System.Xaml.dll` 均就绪）
- **WebView2 Runtime**：已安装 `158.0.4370.61`（编译期从官方 `nuget.org` 拉取 `Microsoft.Web.WebView2` 的 `Core`/`Wpf` DLL 与 `WebView2Loader.dll` 即可零 SDK 编译出 ~100KB 悬浮窗可执行文件）
- **未安装项（设计已规避）**：无 `.NET 8 SDK`、无 `pnpm`、无 `ffmpeg`、无 `ImageMagick`。

### 3. Antigravity 官方插件接口核验
- **插件发现目录**：`~/.gemini/config/plugins/<name>/`（包含 `plugin.json`、`hooks.json`、`sidecars/<sidecar>/sidecar.json`、`assets/logo.svg`）。
- **Hooks 契约**：
  - 订阅 `SessionStart`、`PreInvocation`、`PostToolUse`（`matcher: "*"`）、`Stop`；**严禁挂载 `PreToolUse`**（避免影响正常授权弹窗）。
  - `stdin` 为 protojson camelCase，包含 `conversationId`、`transcriptPath`、`hookEventName`、`toolCall`（`name`/`args`）、`error`、`terminationReason`、`fullyIdle`、`cwd`、`modelName`。
  - `stdout` 严格输出 `{}`，失败 fail-open。
- **官方 Token 数据源（零 Hack）**：
  - 实测 Antigravity 官方 `transcript.jsonl`（由 Hook 的 `transcriptPath` 提供）中每条 `PLANNER_RESPONSE` 记录直接包含：
    `model`、`input_tokens`、`cache_read_tokens`、`output_tokens`、`step_index`、`created_at`。
  - Sidecar 按文件字节偏移做 O(delta) 增量解析，毫秒级获取精准本会话累计 Token 与拆分明细。
- **Sidecar Aux Pane 契约**：
  - `sidecars/pet-host/sidecar.json` 声明 `"has_web_ui": true` 与 `"entrypoint": "SIDECAR_UI_ENTRYPOINT_AUX_PANE"`。
  - Antigravity 启动 Sidecar 时注入 `ANTIGRAVITY_SIDECAR_WEB_PORT`、`ANTIGRAVITY_SIDECAR_UI_TOKEN`、`ANTIGRAVITY_EXECUTABLE_DATA_DIR` 及 `sidecar_sdk`（`SidecarApp`/`Response`）；同时内置独立 HTTP 预览模式便于无宿主本地调试。

---

## 三、系统架构

```mermaid
flowchart LR
    AGY["Antigravity 桌面端"]
    HOOK["插件 hooks.json\n(hooks/agypet-hook.mjs)"]
    TR["官方 transcript.jsonl\n(字节偏移增量 Token 解析)"]
    SC["插件 Sidecar (Node.js 24)\nsidecars/pet-host/main.mjs"]
    PANE["Antigravity 右侧 Aux Pane\n(宿舍画廊 / 串门 / 轮换 / 设置)"]
    OVL["AiDormOverlay.exe\n(.NET 4.8 WPF + WebView2 透明窗)"]
    PET["桌宠渲染页 (pet.html)\nCanvas 动效 + Alpha 穿透 + 气泡 + 脚边 HUD"]

    AGY -- "SessionStart / PreInvocation\nPostToolUse / Stop" --> HOOK
    HOOK -- "HTTP POST + 原子 JSON 兜底" --> SC
    TR -- "O(delta) 增量解析" --> SC
    SC -- "SidecarApp / HTTP UI" --> PANE
    SC -- "子进程托管 + 父 PID 看门狗" --> OVL
    SC -- "SSE 实时推送 + REST 控制" --> PET
    OVL --- PET
```

---

## 四、工程目录规划（`C:\Antigravity\ai-dorm`）

```text
C:\Antigravity\ai-dorm\
├── AGENTS.md                          # 工作区规范与上下文速览
├── README.md                          # 安装、使用与开发说明
├── plugin.json                        # Antigravity 插件清单
├── hooks.json                         # Antigravity 生命周期 Hook 声明
├── Install-AiDorm.ps1                 # 一键编译悬浮窗 + 部署/卸载至 ~/.gemini/config/plugins/ai-dorm/
├── docs/
│   └── DESIGN_AND_PLAN.md             # 本文档
├── assets/
│   ├── logo.svg                       # 128x128 透明高对比插件图标
│   └── characters/
│       ├── claude/                    # manifest.json + portrait.webp + avatar.webp + 12 姿势 .webp
│       ├── gemini/                    # manifest.json + portrait.webp + avatar.webp + 12 姿势 .webp
│       ├── gpt/                       # manifest.json + portrait.webp + avatar.webp + 12 姿势 .webp
│       └── deepseek/                  # manifest.json + portrait.webp + avatar.webp + 12 姿势 .webp
├── hooks/
│   └── aidorm-hook.mjs                # 轻量 Node Hook 脚本（<30ms，零第三方依赖）
├── overlay/
│   ├── AiDormOverlay.cs               # WPF + WebView2 透明置顶悬浮窗、Alpha 穿透、物理拖动、右键菜单、PID 看门狗
│   ├── app.manifest                   # PerMonitorV2 DPI 感知清单（防 125%/150% 缩放漂移）
│   ├── build-overlay.ps1              # 拉取官方 Microsoft.Web.WebView2 NuGet 包并用系统 csc.exe 编译
│   └── bin/                           # 编译产出 AiDormOverlay.exe + WebView2 DLLs
├── sidecars/
│   └── pet-host/
│       ├── sidecar.json               # has_web_ui: true + SIDECAR_UI_ENTRYPOINT_AUX_PANE
│       ├── main.mjs                   # Sidecar 主入口（Aux Pane + Overlay 本地 HTTP/SSE + 生命周期托管）
│       ├── state-store.mjs            # Hook 状态聚合、短工具动作保活、打瞌睡状态机、设置持久化
│       ├── transcript-usage.mjs       # transcript.jsonl 增量 Token 解析器
│       ├── social-engine.mjs          # 手动切换、自动轮换（定时/轮次/时段）、角色串门小剧场编排
│       ├── characters-catalog.mjs     # 4 位角色人设、12 姿势台词库、12+ 组双人串门互动剧本
│       ├── overlay-manager.mjs        # 启动/守护/优雅退出 AiDormOverlay.exe
│       └── web/
│           ├── pet.html               # 悬浮桌宠渲染页
│           ├── pet.css                # 透明画布、气泡、双人串门小卡、脚边状态/Token 胶囊
│           ├── pet.js                 # Canvas 双缓冲动效（眨眼/呼吸/拖拽倾斜/8种粒子）、Alpha 矩形上报
│           ├── alpha-shape.js         # 透明像素命中矩形扫描与合并
│           ├── panel.html             # Antigravity 右侧 Aux Pane 宿舍控制台
│           ├── panel.css              # 深浅色主题自适应样式
│           └── panel.js               # 角色画廊、一键串门、轮换策略、外观调节、12 动作试演台
├── scripts/
│   ├── process_sprites.py             # Python Pillow 批量去背（色键/洪泛+去溢色）+ 脚底基线对齐 + 512px WebP
│   └── verify-assets.mjs              # 校验 4 角色素材完整性、透明通道、分辨率与脚底对齐一致性
└── tests/
    ├── state-store.test.mjs           # 状态映射、短工具保活、闲置睡眠单测
    ├── transcript-usage.test.mjs      # transcript.jsonl 增量解析与 Token 格式化单测
    ├── social-engine.test.mjs         # 手动切换、自动轮换、串门小剧场触发单测
    ├── alpha-shape.test.mjs           # Alpha 轮廓矩形扫描与 HUD 恢复区计算单测
    └── hook.test.mjs                  # Antigravity Hook stdin→stdout 协议合规单测
```

---

## 五、分阶段实施路线

### Phase 1：统一画风美术母版与 48 张动作素材管线
1. **图像处理脚本 (`scripts/process_sprites.py`)**：
   - 使用高对比纯色背景生成 → 洪泛透明化 + 边缘色溢去除（despill）→ 裁剪外框并按底部透明像素对齐统一脚底基线（`512×512` 透明 `.webp`）→ 自动导出 `128×128` 圆形头像 `avatar.webp`。
2. **4 位角色统一画风母版（Master Sheets）+ 插件 Logo**：
   - 统一 2.2 头身 Q 版赛璐璐画风、暖深棕/炭灰干净描边、宝石光泽大眼、柔和阴影。
   - 调用 `image-generator` 产出 4 位角色基准立绘（`portrait.webp` 源图与正视图基准）与透明插件图标 `assets/logo.svg`。
3. **4 × 12 = 48 张核心动作透明 WebP**：
   - 每位角色固定 12 套动作：
     - `idle`（待机）
     - `idle_blink`（闭眼眨眼帧，配合 `idle` 做真实随机双连眨）
     - `thinking`（思考凝神）
     - `reading`（翻书/读文件）
     - `writing`（执笔/改代码）
     - `running`（敲键盘/跑命令冲刺）
     - `happy`（任务完成欢呼）
     - `oops`（报错惊慌）
     - `pat`（被摸头享受）
     - `sleeping`（打瞌睡）
     - `asking`（举手等待回复）
     - `signature`（专属彩蛋：克小姐抱书喝热可可 / 极其猫反重力星光漂浮 / 防御龙展翼冰咖啡 / 大肥鱼干饭大白米饭碗）
   - 全部经 `verify-assets.mjs` 自动化检查通过。

### Phase 2：Hook、Token 解析与角色互动引擎
1. **`hooks/aidorm-hook.mjs` + `hooks.json`**：
   - 工具名映射：`read_file` / `read_slices` / `batch_search` → `reading`；`write_file` / `edit_file` / `apply_edits` → `writing`；`run_command` / `run_checks` → `running`；`ask_question` → `asking`；`invoke_subagent` / `run_workflow` → `thinking`；报错 → `oops`；正常 `Stop` → `happy`。
   - 短工具动作保活（避免毫秒级工具调用被紧随其后的 `PreInvocation` 瞬间覆盖）。
2. **`transcript-usage.mjs`**：
   - 增量读取最新活跃会话的 `transcriptPath`，统计 `total` 及 `input / output / cacheRead`，脚边胶囊支持 `12.4K tokens` ↔ `4.2K / 1.1K / 7.1K` 点击切换。
3. **`social-engine.mjs` + `characters-catalog.mjs`**：
   - 手动一键换班（默认模式，绝不随模型乱切）。
   - 可选自动轮换：`interval`（定时换班）、`turns`（完成 N 轮任务换班）、`time_of_day`（早克小姐 / 午大肥鱼 / 晚防御龙 / 深夜极其猫），交接时附带告别与上岗台词。
   - 12+ 组双人串门互动剧本（闲置/大任务完成后低频触发，或从侧栏/右键手动召唤），气泡内展示串门角色小头像与 2–3 轮交替对白，并可一键“顺便换她值班”。

### Phase 3：轻量 Windows 透明悬浮窗（.NET 4.8 WPF + WebView2）
1. `overlay/build-overlay.ps1` 自动下载官方 `Microsoft.Web.WebView2` NuGet 包并用 `csc.exe` 零依赖编译 `AiDormOverlay.exe`（内嵌 `PerMonitorV2` 清单）。
2. `overlay/AiDormOverlay.cs` 实现：
   - 透明无边框置顶窗（`AllowsTransparency=True`、`Topmost=True`、`ShowInTaskbar=False`、`DefaultBackgroundColor=Transparent`）。
   - Alpha 像素矩形动态切换 `WS_EX_TRANSPARENT`；开启“角色穿透”时脚边 HUD 恢复区始终可点击与右键。
   - >5px 启动弹簧拖动 + 惯性滑动 + 多屏工作区边缘弹性反弹（固定逻辑尺寸防 Windows 分数 DPI 漂移）。
   - 父 Sidecar PID 看门狗 + 原生右键菜单。

### Phase 4：桌宠画布动效与 Antigravity 侧栏控制台
1. **桌宠画布 (`pet.js`)**：离屏双缓冲防闪烁 + 真实眨眼 + 脚底锚定呼吸弹性 + 拖拽倾摆果冻变形 + 8 种主题粒子（✦星光、🫧气泡、♥爱心、💡灵感、Zzz、♨️饭香热气、🛡️符文微光、🎉彩带）。
2. **Antigravity 右侧 Aux Pane (`panel.html`/`panel.js`)**：四位宿舍角色立绘卡片、一键上岗、一键召唤串门、轮换模式设置、实时会话状态与 Token 明细、悬浮窗开关/缩放/透明度/穿透/打瞌睡调节、12 动作预览调试台。

### Phase 5：自动化测试、安装部署与真机验收
1. 运行 `node --test tests/*.test.mjs` 全量单测通过。
2. 运行 `overlay/build-overlay.ps1` 与 `scripts/verify-assets.mjs` 全量资产与二进制校验通过。
3. 运行 `Install-AiDorm.ps1` 部署到 `~/.gemini/config/plugins/ai-dorm/`，通过 Antigravity `GetAllPlugins` 核验插件、`hooks.json` 与 `sidecars/pet-host` 正常识别，并输出 `[AI Dorm](customization://ai-dorm)` 管理链接。
