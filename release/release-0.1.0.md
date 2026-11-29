# dsh-lan-memory 0.1.0

首个公开版本。给 DeepSeek Harness 加上**项目级记忆**：主层 `MEMORY.md` 与分层 `*.md` 保存在当前项目的 `.dsh/memory/`，左侧栏「记忆」面板可直接渲染 Markdown、预览与编辑，Agent 通过 `memory_*` 工具读写，并在每次请求注入主层记忆。

## 安装

```sh
dsh plugin --profile <profile> add dsh-lan-memory
```

或在 Plugins 页 **Add plugin** 选择本包/本目录。安装后刷新页面，左侧栏出现 **记忆** 图标，点开即为主面板。

## 记忆面板

- 左列两组：`主层记忆`（`MEMORY.md`）与 `分层记忆`（其余 `*.md`），顶部按文件名过滤；底部「新建分层记忆」就地输入、文件名即时校验。
- 右列：文件名 + 大小/时间，`预览` / `编辑` 单栏切换；编辑态 **Ctrl/⌘+S** 保存、**Tab** 缩进、有改动时可 `放弃修改`。
- 空态 `创建 MEMORY.md`；只有分层文件、缺主层时左栏也提供创建入口。
- 冲突与删除：文件被外部修改 → `重新加载` / `覆盖保存`；编辑期间文件被删 → `另存为新文件` / `放弃修改`。
- 删除分层文件需就地二次确认，`MEMORY.md` 受保护（只能清空内容）；未保存草稿在切换面板后保留（列表行圆点标记）。

## Agent 工具

| 工具 | 参数 | 说明 |
|---|---|---|
| `memory_list` | — | 列出 `.dsh/memory/` 下的文件（名称、大小、是否主层） |
| `memory_read` | `name?` | 读取一个记忆文件，缺省 `MEMORY.md` |
| `memory_write` | `content`, `name?`, `mode?` | 整文件写入（`replace`，缺失即创建）或 `append` 追加 |
| `memory_delete` | `name` | 删除一个分层文件；`MEMORY.md` 不可删 |

工具按调用会话的**有效工作目录**定位项目，与面板、注入读取同一目录。

## 主层记忆注入

每次请求前读取 `MEMORY.md`，生成 `Project memory (.dsh/memory)` system-prompt 段（附分层文件清单与大小）；文件变化自动失效缓存，超 `injectMaxBytes` 截断并给出省略提示。`injectMainMemory: false` 可完全关闭。

## 配置

在 profile 的 `cordis.patch.yml` 覆盖 `dsh-memory` 行的 `config`：

| 键 | 默认 | 说明 |
|---|---|---|
| `injectMainMemory` | `true` | 是否注入主层记忆 |
| `injectMaxBytes` | `32768` | 注入上限（字节）；`0` 等同关闭 |
| `maxFileBytes` | `262144` | 单文件读写上限 |
| `maxFiles` | `200` | 面板列表上限 |
| `registerTools` | `true` | 是否注册 `memory_*` 工具 |

## 安全与隐私

- **记忆不进入版本库**：插件在 `.dsh/memory/` 内维护 `.gitignore`（`*` + `!.gitignore`），即使项目根没有忽略该目录，git 也会跳过记忆内容，不会被推到远程仓库。
- 面板路由挂宿主 webServer 并复用 DSH 的 Host/Origin 检查与浏览器认证（未认证请求返回 401）。
- 只读写当前项目 `.dsh/memory/`：文件名白名单、拒绝路径穿越/符号链接/NUL 字符，单文件与列表都有上限。
- 运行期零依赖，不 import 任何 `@deepseek-ai/*`；客户端 bundle 只把 `react` 作为宿主外部依赖。
- **npm 包不含 source map**、测试或开发目录；构建固定 `sourcemap: false`，CI 会用 `npm pack --dry-run --json` 复核真实打包结果。

## 兼容性

- DSH 0.2.x（本版在 0.2.2-rc.5 上实测）。
- Node.js >= 20（实际运行在宿主 Node 24）。

## 验证

- CI（`.github/workflows/ci.yml`）在 Ubuntu + Node 24 上：`npm ci` → 构建客户端 → **99 个 `node:test`** → `node --check dist/client.js` → 发布包检查（静态检查 + 真实 `npm pack` 无 `.map`）。
- 安装后活体验证：`main` 与 `sidebar.panellist` 槽位注册为 `dsh-memory`（active）；四个 `memory_*` 工具实机完成 写入 → 追加 → 读取 → 列表 → 删除 往返；主层记忆段出现在 Agent 的 system prompt 中；未认证面板路由返回 401。
- 面板视觉（浅/深色、焦点、读屏）需在真实客户端确认。

## 已知边界

- 分层记忆是扁平 `*.md`：不支持子目录、改名、拖拽。
- 只处理本机文件系统上的项目目录；未保存草稿只存在页面内存（刷新页面丢失）。
- 未运行 `dev:web` 时，改客户端需重新 `npm run build` 并刷新页面。
- 主层注入每次请求都会占用少量 token（默认上限 32 KiB，可关闭）。

## 许可证

MIT
