# 记忆（dsh-lan-memory）

[![CI](https://github.com/lanlan0811/dsh-lan-memory/actions/workflows/ci.yml/badge.svg)](https://github.com/lanlan0811/dsh-lan-memory/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/dsh-lan-memory.svg)](https://www.npmjs.com/package/dsh-lan-memory)
[![license](https://img.shields.io/npm/l/dsh-lan-memory.svg)](LICENSE)

**技术栈**

[![Node.js](https://img.shields.io/badge/Node.js-%E2%89%A520-339933?logo=nodedotjs&logoColor=white)](https://nodejs.org)
[![JavaScript](https://img.shields.io/badge/JavaScript-ESM-F7DF1E?logo=javascript&logoColor=black)](https://developer.mozilla.org/docs/Web/JavaScript)
[![React](https://img.shields.io/badge/React-18%20%28host%29-61DAFB?logo=react&logoColor=black)](https://react.dev)
[![esbuild](https://img.shields.io/badge/esbuild-0.25-FFCF00?logo=esbuild&logoColor=black)](https://esbuild.github.io)
[![Markdown](https://img.shields.io/badge/Markdown-custom%20renderer-000000?logo=markdown&logoColor=white)](#markdown-渲染)
[![DeepSeek Harness](https://img.shields.io/badge/DeepSeek%20Harness-0.2.x-4D6BFE)](https://github.com/deepseek-ai/deepseek-harness)

项目级记忆的 DSH 插件：把长期规则与主题细节以 Markdown 存在**当前项目**的
`.dsh/memory/` 里，提供专属「记忆」主面板（Markdown 渲染、预览、编辑），并把主层
记忆注入每次请求。

- 主层记忆：`.dsh/memory/MEMORY.md`
- 分层记忆：`.dsh/memory/*.md`（按主题拆分，Agent 需要时读取）
- Agent 工具：`memory_list`、`memory_read`、`memory_write`、`memory_delete`
- 主层注入：每次请求把 `MEMORY.md` 作为 system-prompt 段注入（可配置关闭）

## 安装

已发布到 npm（包名 `dsh-lan-memory`），安装为一个 bundle（Loader 行 id `dsh-memory`）：

```sh
# 从 npm 安装
dsh plugin --profile <profile> add dsh-lan-memory

# 或从本地目录安装
dsh plugin --profile <profile> add <本目录>
```

或在 DSH 的 Plugins 页用 **Add plugin** 选择本目录（或 npm 包名）。安装后刷新页面，
左侧栏出现 **记忆** 图标，点开即为主面板。

## 面板用法

面板是三栏工作台：**文件索引 / 文档 / 文件信息栏**；面板变窄时自动收起信息栏，再窄时索引变成可滑出的浮层（工具栏文件选择器打开）。

- 文件索引：`主层记忆`（`MEMORY.md`）与 `分层记忆`（其余 `.md`）两组带计数；顶部按文件名过滤；底部 `新建分层记忆`。
- 文档区：文件名 + 大小/时间/已保存状态；`预览` / `编辑` 切换；编辑态按 **Ctrl/⌘+S** 保存、**Tab** 插入两空格缩进，有未保存修改时可 `放弃修改`。
- 信息栏：大小、修改时间、完整路径；分层索引可直接点开；Git 规则说明；底部删除按钮（`MEMORY.md` 禁用并注明只能清空内容）。
- `新建分层记忆`：输入 `名字` 或 `名字.md`，回车即以 `# 名字` 模板落盘并打开（文件名在输入时就地校验）。
- `删除`：只对分层文件开放，需要二次确认（文档头下方出现确认条）；`MEMORY.md` 受保护。
- 没有记忆时，空态提供 `创建 MEMORY.md`（写入本地化模板）。
- 未保存草稿在文件索引与文档头打点标记，切换面板后仍保留；保存冲突（文件被外部改过、被删除）会出现提示条，选择 `重新加载` / `覆盖保存`。
- 打开不可信仓库前先检查 `.dsh/memory/`：这些文件会被当作项目指令注入。

### Markdown 渲染

面板内置自研渲染器（不依赖第三方 Markdown 库，也不使用 `dangerouslySetInnerHTML`）：
支持标题 1–6、段落与软换行、无序/有序嵌套列表、任务列表、引用、围栏代码块（带语言）、
管道表格、分隔线，以及行内代码、粗体、斜体、删除线、链接与反斜杠转义。原始 HTML
按纯文本显示；只有 `http(s)` 链接可点击（`target="_blank" rel="noopener noreferrer"`），
其它协议只按文本展示，不会进入 `href`。

## 数据与限制

```
<项目根>/.dsh/memory/
├── MEMORY.md          主层（大小写不敏感地视为同一文件）
└── feedback_xxx.md    分层（扁平，无子目录）
```

- 文件名：字母、数字、下划线、连字符、点，`.md` 结尾，最长 80 字符；禁止路径分隔符与符号链接。
- **记忆不进入版本库**：插件在 `.dsh/memory/` 内维护 `.gitignore`（`*` + `!.gitignore`），
  即使项目根没有忽略 `.dsh/memory`，git 也会跳过记忆内容。若某个记忆文件在引入本插件前已被
  提交，需要手动 `git rm --cached .dsh/memory/<文件名>` 移出索引（历史提交无法自动清理）。
- 单文件上限 `maxFileBytes`（默认 256 KiB），列表上限 `maxFiles`（默认 200）。
- 写入走同目录临时文件 + rename 原子替换；面板保存使用 `mtime:size` 版本做乐观并发。
- 只处理本机文件系统上的项目目录（不跨远程/沙箱后端）。

## Agent 工具

| 工具 | 参数 | 说明 |
|---|---|---|
| `memory_list` | — | 列出 `.dsh/memory/` 下的文件（名称、大小、是否主层） |
| `memory_read` | `name?` | 读取一个文件，缺省 `MEMORY.md` |
| `memory_write` | `content`, `name?`, `mode?` | 整文件写入（`replace`，缺失即创建）或追加（`append`） |
| `memory_delete` | `name` | 删除一个分层文件；`MEMORY.md` 不可删 |

工具按调用会话的工作目录定位项目；没有会话时退回部署默认目录。

## 主层记忆注入

每次请求前读取 `MEMORY.md`，生成一段 `# Project memory (.dsh/memory)` 的
system-prompt 段（含分层文件清单与大小）；内容变化后自动失效缓存。注入内容按
`injectMaxBytes` 截断并附省略提示。关闭方式：

```yaml
- id: dsh-memory
  name: dsh-lan-memory
  config:
    injectMainMemory: false
```

## 配置

在 profile 的 `cordis.patch.yml` 里覆盖 `dsh-memory` 行的 `config`（整块替换，未写的键取默认值）：

| 键 | 默认 | 说明 |
|---|---|---|
| `injectMainMemory` | `true` | 是否注入主层记忆 |
| `injectMaxBytes` | `32768` | 注入上限（字节）；`0` 等同关闭 |
| `maxFileBytes` | `262144` | 单文件读写上限 |
| `maxFiles` | `200` | 面板列表上限 |
| `registerTools` | `true` | 是否注册 `memory_*` 工具 |

## 安全与边界

- 面板路由挂在 DSH 自己的 webServer 上，走 `ctx.connection` 的 Host/Origin 与浏览器认证；
  没有该服务时只接受回环 Host 与同源请求。
- 所有文件操作都限制在 `<项目>/.dsh/memory/` 内：文件名白名单校验、拒绝路径分隔符与符号链接。
- 项目根按「会话的有效工作目录（`workingDirectory`）→ 显式 cwd → 部署默认目录」解析；落到默认目录时面板会标注「默认目录」并禁止新建文件，避免把记忆写进无关位置。
- 插件运行期零依赖，不 import 任何 `@deepseek-ai/*`；客户端 bundle 只把 `react` 作为外部依赖。
- 已知边界：只支持扁平分层文件（无子目录、无改名/拖拽）；只支持本机项目目录；
  草稿只存在于当前页面内存（刷新页面即丢失）。

## 开发

```sh
npm install          # 仅 esbuild（构建期）
npm run build        # client/src/*.jsx -> dist/client.js（工厂 id = 包名）
npm test             # node:test：配置/存储/渲染/注入/路由/工具/Markdown/产物
npm run verify       # build + test + 发布包检查（等同 CI 主体）
```

- 改动客户端后重新 `npm run build` 并刷新页面（本安装未运行 `dev:web` 时不会热更）；`dist/client.js` 必须随提交。
- **npm 包不上传 source map**：构建固定 `sourcemap: false`，`npm run check:pack` 会静态拦截 `*.map`/测试/开发目录；CI 与 release workflow 另用 `npm pack --dry-run --json` 复核真实打包结果。
- 发布走 `.github/workflows/release.yml`：先 CI 全绿，再推送 `v*` tag（或手动 workflow_dispatch），gate job 校验该提交的 CI 运行成功后才创建 GitHub Release；npm 发布用 `workflow_dispatch` 的 `publish_npm` 选项（需仓库 secret `NPM_TOKEN`）或本地 `npm publish --access public`。

目录：

```
src/           Host 半：config/store/render/prompt/tools/routes/index
client/src/    Client 半：面板、Markdown、API、草稿镜像、图标与样式
dist/client.js 预构建的浏览器产物
locale/        Plugins 页标题与描述（没有详情图，Plugins 页回退本 README）
```

## 卸载

```sh
dsh plugin --profile <profile> remove dsh-lan-memory
```
