/**
 * 插件配置（`cordis.patch.yml` 里那一行的 config）与自校验。
 *
 * 运行期不 import 任何 `@deepseek-ai/*`，所以配置没有宿主 schema 可依；
 * 这里手写校验：非法值直接抛错，Plugins 页会显示激活失败。
 */

/** 全部默认值；键集合也用于拒绝未知字段。 */
export const DEFAULT_CONFIG = Object.freeze({
  /** 是否把主层 MEMORY.md 注入每次请求的 system prompt。 */
  injectMainMemory: true,
  /** 注入上限（字节）；0 等同于关闭注入。 */
  injectMaxBytes: 32768,
  /** 单个记忆文件的读写上限（字节）。 */
  maxFileBytes: 262144,
  /** 记忆面板一次列出的文件上限。 */
  maxFiles: 200,
  /** 是否注册 memory_* 工具。 */
  registerTools: true,
})

const CONFIG_KEYS = Object.keys(DEFAULT_CONFIG)

/**
 * 校验并归一化用户配置。
 * @param {unknown} raw Loader 行里的 config（可能为空）。
 * @returns {typeof DEFAULT_CONFIG} 带默认值的完整配置。
 * @throws 未知字段或非法取值时抛出可读错误。
 */
export function resolveConfig(raw) {
  if (raw === undefined || raw === null) return { ...DEFAULT_CONFIG }
  if (typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error('dsh-lan-memory: config 必须是对象')
  }
  const input = /** @type {Record<string, unknown>} */ (raw)
  const unknown = Object.keys(input).filter((key) => !CONFIG_KEYS.includes(key))
  if (unknown.length > 0) {
    throw new Error(`dsh-lan-memory: 未知的 config 字段 ${unknown.join('、')}；支持 ${CONFIG_KEYS.join('、')}`)
  }
  const config = { ...DEFAULT_CONFIG }
  if (input.injectMainMemory !== undefined) {
    if (typeof input.injectMainMemory !== 'boolean') {
      throw new Error('dsh-lan-memory: config.injectMainMemory 必须是布尔值')
    }
    config.injectMainMemory = input.injectMainMemory
  }
  config.injectMaxBytes = integerField(input, 'injectMaxBytes', config.injectMaxBytes, 0, 1024 * 1024)
  config.maxFileBytes = integerField(input, 'maxFileBytes', config.maxFileBytes, 1024, 8 * 1024 * 1024)
  config.maxFiles = integerField(input, 'maxFiles', config.maxFiles, 1, 1000)
  if (input.registerTools !== undefined) {
    if (typeof input.registerTools !== 'boolean') {
      throw new Error('dsh-lan-memory: config.registerTools 必须是布尔值')
    }
    config.registerTools = input.registerTools
  }
  return config
}

/**
 * 读取一个整数配置项并校验范围。
 * @param {Record<string, unknown>} input 原始 config。
 * @param {string} key 字段名。
 * @param {number} fallback 默认值。
 * @param {number} min 最小允许值（含）。
 * @param {number} max 最大允许值（含）。
 * @returns {number}
 */
function integerField(input, key, fallback, min, max) {
  const value = input[key]
  if (value === undefined) return fallback
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    throw new Error(`dsh-lan-memory: config.${key} 必须是 ${min}–${max} 之间的整数（当前 ${String(value)}）`)
  }
  return value
}
