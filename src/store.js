/**
 * 项目级记忆的存储核心：`<项目根>/.dsh/memory/`。
 *
 * 面板路由与 Agent 工具共用本模块，保证命名规则、大小上限与版本语义一致。
 * 只使用 `node:` 内置模块；不 import 任何 `@deepseek-ai/*`。
 *
 * 目录形状：
 *   .dsh/memory/MEMORY.md          主层记忆（固定文件名，写入时统一为大写）
 *   .dsh/memory/<其它>.md          分层记忆（扁平，无子目录）
 */
import { promises as fs } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'

/** 主层记忆的规范文件名。 */
export const MAIN_FILE = 'MEMORY.md'

/** 记忆目录相对项目根的路径（用于展示与文档）。 */
export const MEMORY_DIR_LABEL = '.dsh/memory'

const NAME_PATTERN = /^[\p{L}\p{N}_-][\p{L}\p{N}._-]{0,63}\.md$/u
const MAIN_NAME_PATTERN = /^memory\.md$/i
const MAX_NAME_LENGTH = 80
const TEMP_PREFIX = '.dsh-memory-tmp-'

/** 记忆目录自带的忽略文件（让记忆永不进入版本库）。 */
export const GITIGNORE_FILE = '.gitignore'

/** 写入记忆目录 `.gitignore` 的固定块：忽略目录内一切、只保留忽略文件本身。 */
const GITIGNORE_BLOCK = [
  '# dsh-lan-memory: 项目记忆不进入版本库（由插件自动维护）',
  '*',
  '!.gitignore',
  '',
].join('\n')

const GITIGNORE_SENTINEL = 'dsh-lan-memory'

/**
 * 确保记忆目录自带 `.gitignore`：`*` 忽略目录内全部文件，`!.gitignore` 让规则本身可被提交。
 *
 * 这是“记忆不提交到远程仓库”的兜底：即使项目根没有忽略 `.dsh/memory`，
 * git 也会因为目录内的忽略文件而跳过记忆内容。best-effort——任何失败只返回 false，
 * 不阻断记忆读写。已有自定义 `.gitignore` 时追加规则而不是覆盖。
 * @param {string} memoryDir 记忆目录（必须已存在）。
 * @returns {Promise<boolean>} true 表示本次新建或修正了忽略文件。
 */
export async function ensureMemoryDirIgnored(memoryDir) {
  try {
    const ignorePath = join(memoryDir, GITIGNORE_FILE)
    const stat = await lstatOrUndefined(ignorePath)
    if (stat !== undefined) {
      if (stat.isSymbolicLink() || !stat.isFile()) return false
      const current = await fs.readFile(ignorePath, 'utf8')
      if (current.includes(GITIGNORE_SENTINEL)) return false
      const lines = current.split(/\r?\n/).map((line) => line.trim())
      // 已经忽略全部（`*` 或 `/*`）时不再重复追加。
      if (lines.includes('*') || lines.includes('/*')) return false
      const needsBreak = current.length > 0 && !current.endsWith('\n')
      const prefix = current.length === 0 ? '' : `${current}${needsBreak ? '\n' : ''}\n`
      await fs.writeFile(ignorePath, `${prefix}${GITIGNORE_BLOCK}`, 'utf8')
      return true
    }
    await fs.writeFile(ignorePath, GITIGNORE_BLOCK, 'utf8')
    return true
  } catch {
    return false
  }
}

/**
 * 带稳定错误码的记忆错误；路由据此映射 HTTP 状态，工具据此给出可读消息。
 */
export class MemoryError extends Error {
  /**
   * @param {string} code 稳定错误码（INVALID_NAME / NOT_FOUND / STALE …）。
   * @param {string} message 用户可读消息。
   * @param {Record<string, unknown>} [details] 附加字段（version、bytes 等）。
   */
  constructor(code, message, details = {}) {
    super(message)
    this.name = 'MemoryError'
    this.code = code
    Object.assign(this, details)
  }
}

/**
 * 记忆目录的绝对路径。
 * @param {string} projectRoot 已归一化的项目绝对路径。
 * @returns {string}
 */
export function memoryDirOf(projectRoot) {
  return join(projectRoot, '.dsh', 'memory')
}

/**
 * 校验项目根；只接受绝对路径（存在性由 `assertProjectDirectory` 检查）。
 * @param {unknown} value 待校验值。
 * @returns {string} `resolve` 后的绝对路径。
 */
export function assertProjectPath(value) {
  if (typeof value !== 'string' || value.trim().length === 0 || !isAbsolute(value)) {
    throw new MemoryError('INVALID_PROJECT', '无法确定项目目录：需要一个已存在的绝对路径')
  }
  return resolve(value)
}

/**
 * 校验项目目录确实存在且是目录。
 * @param {unknown} value 待校验值。
 * @returns {Promise<string>} 绝对路径。
 */
export async function assertProjectDirectory(value) {
  const root = assertProjectPath(value)
  let stat
  try {
    stat = await fs.stat(root)
  } catch {
    stat = undefined
  }
  if (stat === undefined || !stat.isDirectory()) {
    throw new MemoryError('INVALID_PROJECT', `项目目录不存在或不可用：${root}`)
  }
  return root
}

/**
 * 判断是否为主层记忆的文件名（大小写不敏感）。
 * @param {string} name 文件名。
 * @returns {boolean}
 */
export function isMainName(name) {
  return typeof name === 'string' && MAIN_NAME_PATTERN.test(name)
}

/**
 * 判断是否为合法的分层记忆文件名（不含路径、不以主层名冒充）。
 * @param {unknown} name 文件名。
 * @returns {boolean}
 */
export function isValidMemoryName(name) {
  if (typeof name !== 'string') return false
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) return false
  if (name !== name.trim()) return false
  if (name.includes('/') || name.includes('\\') || name.includes('\0')) return false
  if (name.startsWith('.')) return false
  if (isMainName(name)) return false
  return NAME_PATTERN.test(name)
}

/**
 * 归一化调用方给出的记忆文件名：主层名的任何大小写都映射为 `MEMORY.md`。
 * @param {unknown} raw 原始文件名；空值默认主层。
 * @returns {string} 通过校验的文件名。
 */
export function normalizeName(raw) {
  if (raw === undefined || raw === null || raw === '') return MAIN_FILE
  if (typeof raw !== 'string') {
    throw new MemoryError('INVALID_NAME', '记忆文件名必须是字符串')
  }
  const name = raw.trim()
  if (name.length === 0 || name.length > MAX_NAME_LENGTH) {
    throw new MemoryError('INVALID_NAME', `记忆文件名长度必须在 1–${MAX_NAME_LENGTH} 之间`)
  }
  if (name.includes('/') || name.includes('\\') || name.includes('\0')) {
    throw new MemoryError('INVALID_NAME', `记忆文件名不能包含路径分隔符：${raw}`)
  }
  if (isMainName(name)) return MAIN_FILE
  if (!isValidMemoryName(name)) {
    throw new MemoryError(
      'INVALID_NAME',
      `记忆文件名不合法：${raw}（只允许字母、数字、下划线、连字符、点组成的 .md 文件名，最长 ${MAX_NAME_LENGTH} 字符）`,
    )
  }
  return name
}

/**
 * 单个记忆文件的绝对路径。
 * @param {string} projectRoot 项目根。
 * @param {string} name 已归一化的文件名。
 * @returns {string}
 */
export function memoryFilePath(projectRoot, name) {
  return join(memoryDirOf(projectRoot), name)
}

/**
 * 文件版本串：`<mtimeMs>:<size>`，用于乐观并发检测。
 * @param {{ mtimeMs: number, size: number }} stat 文件 stat。
 * @returns {string}
 */
export function versionOf(stat) {
  return `${Math.round(stat.mtimeMs)}:${stat.size}`
}

/**
 * lstat，不存在时返回 undefined（不吞其它错误）。
 * @param {string} path 绝对路径。
 * @returns {Promise<import('node:fs').Stats | undefined>}
 */
async function lstatOrUndefined(path) {
  try {
    return await fs.lstat(path)
  } catch (error) {
    if (error !== null && typeof error === 'object' && error.code === 'ENOENT') return undefined
    throw error
  }
}

/**
 * 断言目标是普通记忆文件（拒绝符号链接与目录）。
 * @param {string} projectRoot 项目根。
 * @param {string} name 已归一化的文件名。
 * @returns {Promise<{ path: string, stat: import('node:fs').Stats }>}
 */
async function assertRegularMemoryFile(projectRoot, name) {
  const path = memoryFilePath(projectRoot, name)
  const stat = await lstatOrUndefined(path)
  if (stat === undefined) throw new MemoryError('NOT_FOUND', `记忆文件不存在：${name}`)
  if (stat.isSymbolicLink()) throw new MemoryError('SYMLINK', `记忆文件是符号链接，已拒绝：${name}`)
  if (!stat.isFile()) throw new MemoryError('NOT_A_FILE', `记忆目标不是普通文件：${name}`)
  return { path, stat }
}

/**
 * 读取记忆目录状态（面板左侧列表）。
 * @param {unknown} projectRootRaw 项目根。
 * @param {{ maxFiles?: number }} [options] 列表上限。
 * @returns {Promise<{ projectRoot: string, memoryDir: string, exists: boolean, mainExists: boolean, files: Array<{ name: string, bytes: number, mtimeMs: number, main: boolean }>, truncated: boolean }>}
 */
export async function readMemoryState(projectRootRaw, options = {}) {
  const projectRoot = await assertProjectDirectory(projectRootRaw)
  const memoryDir = memoryDirOf(projectRoot)
  const maxFiles = Number.isInteger(options.maxFiles) && options.maxFiles > 0 ? options.maxFiles : 200
  const dirStat = await lstatOrUndefined(memoryDir)
  if (dirStat === undefined || dirStat.isSymbolicLink() || !dirStat.isDirectory()) {
    return { projectRoot, memoryDir, exists: false, mainExists: false, files: [], truncated: false }
  }
  // 记忆目录已存在：顺手补齐“不进入版本库”的忽略文件（best-effort，不阻断列表）。
  await ensureMemoryDirIgnored(memoryDir)
  let entries
  try {
    entries = await fs.readdir(memoryDir, { withFileTypes: true })
  } catch {
    entries = []
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (!isMainName(entry.name) && !isValidMemoryName(entry.name)) continue
    let stat
    try {
      stat = await fs.lstat(join(memoryDir, entry.name))
    } catch {
      continue
    }
    if (!stat.isFile() || stat.isSymbolicLink()) continue
    files.push({ name: entry.name, bytes: stat.size, mtimeMs: Math.round(stat.mtimeMs), main: isMainName(entry.name) })
  }
  files.sort((left, right) => {
    if (left.main !== right.main) return left.main ? -1 : 1
    return left.name < right.name ? -1 : left.name > right.name ? 1 : 0
  })
  const truncated = files.length > maxFiles
  return {
    projectRoot,
    memoryDir,
    exists: true,
    mainExists: files.some((file) => file.main),
    files: truncated ? files.slice(0, maxFiles) : files,
    truncated,
  }
}

/**
 * 读取一个记忆文件。
 * @param {unknown} projectRootRaw 项目根。
 * @param {unknown} nameRaw 文件名（空值 = MEMORY.md）。
 * @param {{ maxBytes?: number }} [options] 读取上限。
 * @returns {Promise<{ name: string, path: string, content: string, bytes: number, mtimeMs: number, version: string }>}
 */
export async function readMemory(projectRootRaw, nameRaw, options = {}) {
  const projectRoot = await assertProjectDirectory(projectRootRaw)
  const name = normalizeName(nameRaw)
  const { path, stat } = await assertRegularMemoryFile(projectRoot, name)
  const maxBytes = options.maxBytes
  if (Number.isInteger(maxBytes) && maxBytes > 0 && stat.size > maxBytes) {
    throw new MemoryError('TOO_LARGE', `记忆文件过大（${stat.size} 字节 > 上限 ${maxBytes} 字节）：${name}`, { bytes: stat.size })
  }
  const content = await fs.readFile(path, 'utf8')
  return {
    name,
    path,
    content,
    bytes: stat.size,
    mtimeMs: Math.round(stat.mtimeMs),
    version: versionOf(stat),
  }
}

/**
 * 原子写入：先写同目录临时文件再 rename 覆盖。
 * @param {string} memoryDir 记忆目录（必须已存在）。
 * @param {string} path 目标文件路径。
 * @param {string} content UTF-8 文本。
 * @returns {Promise<void>}
 */
async function writeFileAtomic(memoryDir, path, content) {
  const tempPath = join(memoryDir, `${TEMP_PREFIX}${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}`)
  try {
    await fs.writeFile(tempPath, content, 'utf8')
    await fs.rename(tempPath, path)
  } catch (error) {
    try {
      await fs.rm(tempPath, { force: true })
    } catch {
      /* 清理失败不覆盖原始错误 */
    }
    throw new MemoryError('IO', `写入记忆文件失败：${error instanceof Error ? error.message : String(error)}`)
  }
}

/**
 * 写入一个记忆文件。
 * @param {unknown} projectRootRaw 项目根。
 * @param {{ name?: unknown, content: unknown, mode?: 'create'|'replace'|'overwrite'|'append'|'upsert', version?: unknown, maxBytes?: number }} input 写入参数。
 * @returns {Promise<{ name: string, path: string, bytes: number, mtimeMs: number, version: string, created: boolean }>}
 */
export async function writeMemory(projectRootRaw, input) {
  const projectRoot = await assertProjectDirectory(projectRootRaw)
  const name = normalizeName(input.name)
  const mode = input.mode === undefined ? 'replace' : input.mode
  if (mode !== 'create' && mode !== 'replace' && mode !== 'overwrite' && mode !== 'append' && mode !== 'upsert') {
    throw new MemoryError('INVALID_MODE', `未知的写入模式：${String(mode)}`)
  }
  if (typeof input.content !== 'string') {
    throw new MemoryError('INVALID_CONTENT', '记忆内容必须是字符串')
  }
  if (input.content.includes('\0')) {
    throw new MemoryError('INVALID_CONTENT', '记忆内容不能包含 NUL 字符')
  }
  const maxBytes = input.maxBytes
  const memoryDir = memoryDirOf(projectRoot)
  const path = join(memoryDir, name)

  let content = input.content
  const existing = await lstatOrUndefined(path)
  if (existing !== undefined && existing.isSymbolicLink()) {
    throw new MemoryError('SYMLINK', `记忆文件是符号链接，已拒绝：${name}`)
  }
  if (existing !== undefined && !existing.isFile()) {
    throw new MemoryError('NOT_A_FILE', `记忆目标不是普通文件：${name}`)
  }

  if (mode === 'create' && existing !== undefined) {
    throw new MemoryError('EXISTS', `记忆文件已存在：${name}`, { version: versionOf(existing) })
  }
  if (mode === 'replace') {
    if (existing === undefined) throw new MemoryError('NOT_FOUND', `记忆文件不存在：${name}`)
    if (typeof input.version === 'string' && input.version !== versionOf(existing)) {
      throw new MemoryError('STALE', `记忆文件已被外部修改：${name}`, { version: versionOf(existing) })
    }
  }
  if (mode === 'append') {
    const before = existing === undefined ? '' : await fs.readFile(path, 'utf8')
    content = before.trim().length === 0 ? content : `${before.replace(/\s+$/, '')}\n\n${content}`
  }

  if (Number.isInteger(maxBytes) && maxBytes > 0) {
    const bytes = Buffer.byteLength(content, 'utf8')
    if (bytes > maxBytes) {
      throw new MemoryError('TOO_LARGE', `记忆内容过大（${bytes} 字节 > 上限 ${maxBytes} 字节）：${name}`, { bytes })
    }
  }

  await fs.mkdir(memoryDir, { recursive: true })
  await ensureMemoryDirIgnored(memoryDir)
  await writeFileAtomic(memoryDir, path, content)
  const stat = await fs.lstat(path)
  return {
    name,
    path,
    bytes: stat.size,
    mtimeMs: Math.round(stat.mtimeMs),
    version: versionOf(stat),
    created: existing === undefined,
  }
}

/**
 * 删除一个分层记忆文件；主层记忆受保护。
 * @param {unknown} projectRootRaw 项目根。
 * @param {unknown} nameRaw 文件名。
 * @returns {Promise<{ name: string, deleted: true }>}
 */
export async function deleteMemory(projectRootRaw, nameRaw) {
  const projectRoot = await assertProjectDirectory(projectRootRaw)
  const name = normalizeName(nameRaw)
  if (name === MAIN_FILE) {
    throw new MemoryError('MAIN_FILE_PROTECTED', `主层记忆 ${MAIN_FILE} 不能删除；可以把内容清空后保存`)
  }
  const { path } = await assertRegularMemoryFile(projectRoot, name)
  try {
    await fs.unlink(path)
  } catch (error) {
    throw new MemoryError('IO', `删除记忆文件失败：${error instanceof Error ? error.message : String(error)}`)
  }
  return { name, deleted: true }
}
