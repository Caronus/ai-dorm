# AI Dorm — Antigravity 四角色桌宠插件

面向 **Google Antigravity 桌面端（Windows）** 的轻量四角色 AI 宿舍桌宠插件，以标准 Antigravity 插件形态提供 **透明置顶悬浮桌宠** + **Antigravity 侧栏控制台（Aux Pane）** 双模式体验。

> 当前版本：**`v0.1.0`** · 全套 **59 张统一重绘 1.7 头身 Q 版透明 WebP 精绘素材** · **25/25 单元测试通过** · 零第三方 Node 运行时依赖。

---

## 角色阵容

| Claude · 克小姐 | Gemini · 极其猫 | ChatGPT · 防御龙 | DeepSeek · 大肥鱼 |
| :---: | :---: | :---: | :---: |
| <img src="assets/characters/claude/idle.webp" width="150" alt="Claude 克小姐"> | <img src="assets/characters/gemini/idle.webp" width="150" alt="Gemini 极其猫"> | <img src="assets/characters/gpt/idle.webp" width="150" alt="ChatGPT 防御龙"> | <img src="assets/characters/deepseek/idle.webp" width="150" alt="DeepSeek 大肥鱼"> |
| 暖橘长卷发 · 雏菊黑丝带<br>温婉护书学者 | 蓝紫渐变长发 · 猫耳四角星<br>异色星光眸元气猫 | 银白微紫长发 · 白玉龙角<br>严谨免责防御系龙娘 | 深海蓝长发 · 鲸鳍耳与鲸尾<br>爱偷穿衣柜的干饭女仆 |

- 每位角色均配备 **12 套核心动作**（`idle` / `idle_blink` / `thinking` / `reading` / `writing` / `running` / `happy` / `oops` / `pat` / `sleeping` / `asking` / `signature`）+ 头像 / 立绘；
- **互动彩蛋演出**：
  - **克小姐 / 极其猫 / 防御龙**：大肥鱼偷穿她们衣服冒充值班（附带专属 `signature_flee.webp`）→ 点击「拆穿她！」触发 60fps 惊慌小碎步狂奔逃离 + 气泡烟尘轨迹 → 正主急刹车冲回吐槽衣柜，支持一键「抓大肥鱼来值班」；
  - **大肥鱼**：埋头炫大碗白米饭 → 点击「加个鸡腿」触发开心双连蹦跳与彩带撒花。

---

## 核心特性

### 1. 多会话并发跟随与脚边快捷切换
- **按 `conversationId` 隔离的多会话注册表**：每个会话独立维护状态、待决策提醒与增量 Token 统计，并轻量持久化，重载不丢目标。
- **直觉化 4 条跟随规则**：
  1. 任意主会话收到新用户消息 → 立即切过去；
  2. 手动选取会话后保持稳定，不被其他并发会话的常规工具调用抢走焦点；
  3. 任意主会话进入 `asking` / `review`（待回复或审阅）→ 立即切过去并停留；
  4. 当前会话结束回到待机 → 自动接力到次新开始且仍在工作中的主会话（`invoke_subagent` 子代理自动识别排除，永不抢焦点）。
- **脚边胶囊直接点选**：
  - 点击状态栏可直接在桌宠脚边弹出暖奶油风「会话候选栏」一键切换（鼠标穿透模式下同样可点）；
  - 点击 Token 区域切换总量 ↔ `输入 / 输出 / 缓存` 明细；右键菜单与侧栏同步支持切换。

### 2. 零干扰官方协议集成
- 严格遵循 Antigravity 官方插件机制（`plugin.json`、`hooks.json`、`sidecars/*/sidecar.json`）。
- 仅挂载 `SessionStart`、`PreInvocation`、`PostToolUse (*)`、`Stop`，**不挂载 `PreToolUse`**（绝不干扰权限弹窗）；Hook `stdout` 严格仅输出 `{}`，全路径 fail-open。
- 基于官方 `transcript.jsonl` 做 `O(delta)` 字节偏移增量读取，实时同步 Token、待回复提问与工具状态。

### 3. 交互连续性与室友小剧场
- **前后台状态分层**：工作中摸头（`pat`）或观看彩蛋动画时，后台继续实时更新脚边状态与 Token，但绝不打断正在播放的交互动画，演完后无缝衔回当前工作姿势；仅在 `asking` / `review` 时立即提醒。
- **18 组双人室友串门剧本**：支持手动召唤或闲置/大任务完成后自然偶遇，气泡内支持点击正文切下一句、一键「换 XX 值班」（含 30 秒交接宽限期）。
- **默认纯手动换班**：不因会话模型变化强行切角，也可在侧栏按需启用定时 / 轮次 / 时段自动轮换。

### 4. 轻量 Windows 透明悬浮窗（.NET 4.8 WPF + WebView2）
- 零 `.NET SDK` 依赖：使用 Windows 内置 `csc.exe` + 官方 `Microsoft.Web.WebView2` NuGet 包编译，可执行文件仅 **~30 KB**。
- 暖隐藏 / 秒开（`<30ms` 瞬切，隐藏时渲染循环与命中定时器自动休眠至 ~0% CPU）。
- PerMonitorV2 DPI 感知、Alpha 像素级穿透（穿透模式下脚边胶囊与气泡保留可点）、临界阻尼弹簧拖动 + 惯性滑行 + 多屏边缘弹性反弹、父 Sidecar PID 看门狗（1 秒内零残留销毁）。

---

## 环境要求

- **操作系统**：Windows 10 / 11（64 位），已安装 Microsoft Edge WebView2 Runtime
- **Node.js**：v20+（推荐 v24+）
- **Antigravity 桌面端**
- **可选**（仅素材二次处理/像素校验时需要）：Python 3.11+ 与 Pillow

---

## 快速安装

### 一键编译并部署到 Antigravity

```powershell
git clone https://github.com/Caronus/ai-dorm.git
cd ai-dorm
powershell -ExecutionPolicy Bypass -File .\Install-AiDorm.ps1
```

脚本会自动：
1. 下载 `Microsoft.Web.WebView2` NuGet 包并用系统 `csc.exe` 编译 `overlay/bin/AiDormOverlay.exe`；
2. 校验 59 张角色资产完整性（尺寸、透明通道、基线对齐与零绿幕残留）；
3. 部署插件至 `~/.gemini/config/plugins/ai-dorm/`，并在运行中自动触发 Sidecar 优雅热重载。

部署后在 Antigravity 插件管理中启用 **AI Dorm** 即可生效。卸载请运行：

```powershell
powershell -ExecutionPolicy Bypass -File .\Install-AiDorm.ps1 -Uninstall
```

---

## 本地开发与测试

### 运行单元测试与资产校验

```powershell
node --test tests\*.test.mjs
node scripts\verify-assets.mjs
```

### 独立本地预览（不依赖 Antigravity 宿主）

```powershell
node .\sidecars\pet-host\main.mjs
```

- 侧栏控制台：`http://127.0.0.1:18421/`
- 悬浮桌宠画布：`http://127.0.0.1:18421/pet`

---

## 目录结构

```text
ai-dorm/
├── plugin.json                # Antigravity 插件清单
├── hooks.json                 # 官方生命周期 Hook 声明（无 PreToolUse）
├── Install-AiDorm.ps1         # 一键编译、校验、部署与热重载脚本
├── assets/
│   ├── logo.svg               # 插件图标
│   └── characters/            # 4 位角色共 59 张透明 WebP 素材与 manifest.json
├── hooks/
│   └── aidorm-hook.mjs        # 极速 fail-open Hook 转发器
├── overlay/
│   ├── AiDormOverlay.cs       # .NET 4.8 WPF + WebView2 透明悬浮窗宿主
│   └── build-overlay.ps1      # 零 SDK 编译脚本
├── sidecars/pet-host/
│   ├── sidecar.json           # Aux Pane Sidecar 描述文件
│   ├── main.mjs               # HTTP/SSE 桥接、多会话轮询与路由
│   ├── state-store.mjs        # 多会话注册表、聚焦仲裁与互动状态机
│   ├── social-engine.mjs      # 串门小剧场、轮换规则与自动彩蛋调度
│   ├── transcript-usage.mjs   # O(delta) transcript.jsonl 增量解析器
│   ├── characters-catalog.mjs # 角色人设、台词库、串门与彩蛋剧本
│   ├── overlay-manager.mjs    # 悬浮窗生命周期与暖隐藏管理
│   └── web/                   # 桌宠画布 (pet.*) 与侧栏控制台 (panel.*)
├── scripts/
│   ├── process_sprites.py     # 绿幕抠图、去溢色与 512×512 基线对齐脚本
│   └── verify-assets.mjs      # 全量像素级资产质检脚本
├── tests/                     # 6 组单元测试（25 用例）
└── docs/
    └── DESIGN_AND_PLAN.md     # 完整架构与实施设计文档
```

---

## 致谢与声明

- 角色人设灵感致敬社区项目 CrossPet 与 ClaudeGirl；本项目全部 59 张美术素材均为统一画风全新重绘，未直接搬运或分发任何第三方原图。
- 完整架构与工程边界规范见 [docs/DESIGN_AND_PLAN.md](docs/DESIGN_AND_PLAN.md) 与 [AGENTS.md](AGENTS.md)。
