/**
 * 主层记忆的 system-prompt 段：同步读取 + 缓存。
 *
 * `systemPrompt.section().text` 必须是同步函数，所以这里用 `node:fs` 同步 API；
 * 每次装配只做一次目录列举与 stat，内容未变时直接命中缓存。
 */
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs'
import { join } from 'node:path'
import { isValidMemoryName, isMainName, MAIN_FILE, memoryDirOf } from './store.js'
import { renderMemorySection, truncateUtf8 } from './render.js'

/** 缓存条目上限（按项目根计数）。 */
const MAX_CACHE_ENTRIES = 32

/** @type {Map<string, { key: string, text: string }>} */
const sectionCache = new Map()

/** 清空缓存（测试与插件卸载时使用）。 */
export function clearMemorySectionCache() {
  sectionCache.clear()
}

/**
 * lstat，不存在或不可读时返回 undefined。
 * @param {string} path 绝对路径。
 * @returns {import('node:fs').Stats | undefined}
 */
function lstatOrUndefined(path) {
  try {
    return lstatSync(path)
  } catch {
    return undefined
  }
}

/**
 * 只读取文件前缀，避免为记忆注入把超大文件整个读进内存。
 * @param {string} path 文件路径。
 * @param {number} maxBytes 最多读取的字节数。
 * @returns {{ content: string, truncated: boolean }}
 */
function readFilePrefixSync(path, maxBytes) {
  const limit = Math.max(1, Math.floor(maxBytes))
  const handle = openSync(path, 'r')
  try {
    const buffer = Buffer.alloc(limit + 1)
    const read = readSync(handle, buffer, 0, buffer.length, 0)
    const truncated = read > limit
    return { content: buffer.subarray(0, Math.min(read, limit)).toString('utf8'), truncated }
  } finally {
    closeSync(handle)
  }
}

/**
 * 列举分层记忆（不含主层），只取名称与大小。
 * @param {string} memoryDir 记忆目录。
 * @param {number} maxFiles 上限。
 * @returns {{ files: Array<{ name: string, bytes: number }>, truncated: boolean }}
 */
function collectLayeredSync(memoryDir, maxFiles) {
  let entries
  try {
    entries = readdirSync(memoryDir, { withFileTypes: true })
  } catch {
    return { files: [], truncated: false }
  }
  const files = []
  for (const entry of entries) {
    if (!entry.isFile()) continue
    if (isMainName(entry.name) || !isValidMemoryName(entry.name)) continue
    const stat = lstatOrUndefined(join(memoryDir, entry.name))
    if (stat === undefined || !stat.isFile() || stat.isSymbolicLink()) continue
    files.push({ name: entry.name, bytes: stat.size })
  }
  files.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0))
  const truncated = files.length > maxFiles
  return { files: truncated ? files.slice(0, maxFiles) : files, truncated }
}

/**
 * 为一个项目生成记忆段；无记忆、关闭注入或目录不可用时返回空串。
 * @param {string} projectRoot 项目根（绝对路径）。
 * @param {{ injectMainMemory: boolean, injectMaxBytes: number, maxFileBytes: number, maxFiles: number }} config 插件配置。
 * @returns {string}
 */
export function memorySectionFor(projectRoot, config) {
  if (!config.injectMainMemory || config.injectMaxBytes <= 0) return ''
  if (typeof projectRoot !== 'string' || projectRoot.length === 0) return ''
  const memoryDir = memoryDirOf(projectRoot)
  const dirStat = lstatOrUndefined(memoryDir)
  if (dirStat === undefined || !dirStat.isDirectory() || dirStat.isSymbolicLink()) return ''

  const mainStat = lstatOrUndefined(join(memoryDir, MAIN_FILE))
  const readableMain = mainStat !== undefined && mainStat.isFile() && !mainStat.isSymbolicLink() ? mainStat : undefined
  const layered = collectLayeredSync(memoryDir, config.maxFiles)
  const cacheKey = [
    readableMain === undefined ? '-' : `${Math.round(readableMain.mtimeMs)}:${readableMain.size}`,
    layered.files.map((file) => `${file.name}=${file.bytes}`).join(','),
    layered.truncated ? 'more' : '',
    config.injectMaxBytes,
    config.maxFileBytes,
    config.maxFiles,
  ].join('|')
  const hit = sectionCache.get(projectRoot)
  if (hit !== undefined && hit.key === cacheKey) return hit.text

  let main = null
  if (readableMain !== undefined) {
    const cap = Math.min(config.injectMaxBytes, config.maxFileBytes)
    const prefix = readFilePrefixSync(join(memoryDir, MAIN_FILE), cap)
    const cut = truncateUtf8(prefix.content, config.injectMaxBytes)
    const omittedBytes = Math.max(0, readableMain.size - Buffer.byteLength(cut.text, 'utf8'))
    main = { content: cut.text, truncated: cut.truncated || prefix.truncated || omittedBytes > 0, omittedBytes }
  }
  const text = renderMemorySection({ main, files: layered.files, layeredTruncated: layered.truncated })

  if (sectionCache.size >= MAX_CACHE_ENTRIES) sectionCache.clear()
  sectionCache.set(projectRoot, { key: cacheKey, text })
  return text
}
