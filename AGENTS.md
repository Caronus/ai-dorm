# AI Dorm — 项目工作区规范（AGENTS.md）

本项目（`C:\Antigravity\ai-dorm`）是面向 **Antigravity 桌面端（Windows）** 的四角色 AI 桌宠插件，以标准 Antigravity 插件形态部署到 `~/.gemini/config/plugins/<plugin_name>/`。

完整架构、美术资产管线、接口契约与分阶段实施计划见 [docs/DESIGN_AND_PLAN.md](docs/DESIGN_AND_PLAN.md)。

## 已确认的核心决策（勿重复询问）

1. **呈现形态**：**透明悬浮桌宠 + Antigravity 侧栏控制台（Aux Pane）双模式**。
   - 桌宠由插件 Sidecar 自动托管的轻量 Windows 透明置顶窗渲染，随 Antigravity 启停及插件开关自动联动。
   - 侧栏面板用于角色画廊与换班、角色间互动触发、轮换规则、会话状态/Token 详情、悬浮窗外观与动作预览。
2. **四位角色与美术原则**：
   - 角色阵容：**Claude（克小姐）**、**Gemini（极其猫）**、**ChatGPT（防御龙）**、**DeepSeek（大肥鱼）**。
   - 形象设定参照本机 CrossPet 与 `C:\Codex\ClaudeGirl`，但素材**100% 参照人设全新统一重绘**（Q 版核心动作组透明 `.webp` + Canvas 程序化弹性呼吸/眨眼/拖拽果冻/粒子动效），不直接搬运 CC BY-NC-SA 4.0 原图。
3. **角色切换、互动与脚边 HUD**：
   - **不按当前会话模型自动强行切角**；采用**手动切换** + **角色间互动（串门小剧场）与可选自动轮换机制**（定时 / 轮次 / 时段）。
   - 悬浮桌宠配备头顶气泡（支持单人台词与双人串门对白）以及**脚边精简会话状态 / Token 胶囊**（点击切换总数与输入/输出/缓存明细，鼠标穿透模式下仍保留恢复可点区）。
4. **底层技术栈**：
   - 独立源码仓位于 `C:\Antigravity\ai-dorm`。
   - Sidecar 后端使用 **Node.js 24**（零重框架依赖），悬浮窗使用 **.NET Framework 4.8 WPF + WebView2**（用 Windows 内置 `csc.exe` + 官方 `Microsoft.Web.WebView2` NuGet 包编译，轻量低内存）。

## 合规与工程边界

- **只使用 Antigravity 官方公开机制**：`plugin.json`、`hooks.json`、`sidecars/*/sidecar.json`（`SIDECAR_UI_ENTRYPOINT_AUX_PANE`）、以及 Hook 传入的官方 `transcriptPath`（`transcript.jsonl` 增量读取 Token）；**严禁**修改 Antigravity 客户端文件/启动参数、严禁探测未公开进程凭据或手改 `~/.gemini/config/config.json`。
- **Hook 零干扰**：`hooks.json` 仅订阅 `SessionStart`、`PreInvocation`、`PostToolUse`（`matcher: "*"`）、`Stop`，**不要挂载 `PreToolUse`**（避免干扰正常权限弹窗）；`stdout` 严格仅输出 `{}`，失败必须 fail-open。
- **生命周期零残留**：悬浮窗必须绑定父 Sidecar PID 看门狗，Sidecar 退出或收到 `SIGTERM`/`SIGINT` 时 1 秒内销毁悬浮窗。

## 本机已验证参考路径与工具链

- **CrossPet 角色人设参考**：`C:\Users\19839\AppData\Local\Programs\CrossPet\characters\{claude,gemini,gpt,deepseek}`
- **CrossPet Antigravity Hook 参考**：`C:\Users\19839\AppData\Local\CrossPet\crosspet-hook.py`
- **ClaudeGirl 交互/物理/Alpha 穿透参考**：`C:\Codex\ClaudeGirl`（`src/main/index.ts`、`src/renderer/pet.ts`、`src/renderer/alpha-shape.ts`、`src/shared/physics.ts`）
- **本机可用工具**：`node v24.22.3`、`python 3.11 + Pillow 11.1.0`、`C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe`（含 WPF DLLs）、`Edge WebView2 Runtime 158.0.4370.61`（注：本机未装 `dotnet` SDK、`pnpm`、`ffmpeg`）。
