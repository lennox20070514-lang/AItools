# AGY Token Shower

一个轻量、原生兼容 **Google Antigravity (AGY)** 的本地 Token 消耗可视化插件，基于 AGY 原生 **MCP App** 机制，直接在当前对话的右侧辅助栏（`aux_pane`）渲染仿 ChatGPT 个人统计风格的界面，**无需切换对话或打开外部网页，刷新不消耗任何模型额度**。

## 功能特性

- **顶部 5 项核心指标条**：
  - `累计 Token 数`（`Input + Cache Read + Output`）
  - `Token 使用峰值`（单日最高消耗）
  - `最长任务用时`（单会话内相邻步骤间隔 $\le 15$ 分钟的活跃累计时长）
  - `最长连续天数` & `当前连续天数`
- **统一 7 行小方格 `Token 活动` 矩阵（支持 `每天` / `每周` / `累计总量` 切换）**：
  - `每天`：按本地时区展示全年 `1月`–`12月` 每日消耗热度
  - `每周` / `累计总量`：与 ChatGPT 个人统计面板一致的 7 行小方格柱状矩阵
  - 鼠标悬停或点击方格，实时查看对应周期总消耗、**缓存命中率**以及 `Input / Cache / Output` 与调用次数
- **缓存命中率与模型分布**：
  - 展示**总缓存命中率**与**今日缓存命中率**（计算公式：`Cache Read / (Uncached Input + Cache Read)`）
  - 展示各模型的 Token 占比与各自命中率
  - 自动将系统触发的上下文压缩记录单独归类为 **`上下文压缩 (Checkpoint)`**

## 环境要求

- **Node.js >= 20**（已安装 Antigravity 客户端 / `agy`）

## 快速安装与使用

### 1. 拉取并安装插件

```bash
git clone https://github.com/lennox20070514-lang/AItools.git
cd AItools/agy_token_shower
npm install
npm run build
npm run install:plugin
```

`npm run install:plugin` 会自动把插件注册到当前系统的 Antigravity 用户插件目录：
- **Windows**：`%USERPROFILE%\.gemini\config\plugins\agy-token-shower\`
- **macOS / Linux**：`~/.gemini/config/plugins/agy-token-shower/`

（脚本会自动将 `mcp_config.json` 指向你本地当前的 `src/server.mjs` 绝对路径，因此安装后请勿移动源码目录；如果移动了目录，重新执行一次 `npm run install:plugin` 即可。）

### 2. 打开使用

1. 如果当前已经开着 Antigravity，在 **Settings → MCP Servers** 中刷新/重启一次 `agy-token-shower_token-shower`（或重开客户端）。
2. 在**任意对话**右侧辅助栏顶部点击 **`+`** 菜单，选择 **`Token 消耗`** 即可打开面板；也可以在对话里直接输入 `"打开 Token 消耗面板"`。
3. 面板内点击右上角 **`刷新`** 按钮可随时重新扫描本地日志，不产生任何模型调用。

## 本地数据说明

- **数据来源**：仅只读扫描本机 Antigravity 对话日志目录（`~/.gemini/antigravity/brain/*/.system_generated/logs/transcript.jsonl`，支持 `antigravity` / `antigravity-cli` / `antigravity-ide`）。
- **数据去重**：按 `(step_index, type)` 去重，避免流式/重试记录重复计费。
- **统计边界**：只统计本机现存 `transcript.jsonl` 中的记录（手动删除的历史对话不计入）；展示的是精确 Token 数量，与官方 5 小时限流百分比配额各自独立。

## 开发与测试

```bash
npm run build   # 使用 esbuild 打包单文件 UI 到 dist/app.html
npm test        # 运行统计口径单元测试与 MCP stdio 集成测试
```

## 卸载方式

在 Antigravity 的 **Customizations** 页面中停用/卸载 `agy-token-shower`，或直接删除插件目录：
- Windows：`%USERPROFILE%\.gemini\config\plugins\agy-token-shower`
- macOS / Linux：`~/.gemini/config/plugins/agy-token-shower`
