/**
 * 与 Host 路由通信的唯一入口：同源 fetch，带 DSH 自己的浏览器凭证 cookie。
 *
 * 路由前缀与 Host 侧 `ROUTE_PREFIX` 一致；错误统一抛出 MemoryApiError
 * （携带 HTTP 状态与 Host 的稳定 code，供面板区分 NOT_FOUND / STALE 等分支）。
 */

const PREFIX = '/dsh-memory'

/** Host 返回的稳定错误码。 */
export class MemoryApiError extends Error {
  /**
   * @param {string} message 可读消息。
   * @param {{ status?: number, code?: string, version?: string }} [details]
   */
  constructor(message, details = {}) {
    super(message)
    this.name = 'MemoryApiError'
    this.status = details.status
    this.code = details.code
    this.version = details.version
  }
}

/**
 * 把作用域（会话或目录）写进查询串。
 * @param {{ sessionId?: string | null, cwd?: string | null }} scope 作用域。
 * @param {Record<string, string>} [extra] 附加参数。
 * @returns {string}
 */
function queryOf(scope, extra = {}) {
  const params = new URLSearchParams()
  if (scope?.sessionId) params.set('sessionId', scope.sessionId)
  if (scope?.cwd) params.set('cwd', scope.cwd)
  for (const [key, value] of Object.entries(extra)) {
    if (typeof value === 'string' && value.length > 0) params.set(key, value)
  }
  const text = params.toString()
  return text.length > 0 ? `?${text}` : ''
}

/**
 * 发一个请求并解析 JSON。
 * @param {string} path 相对路径。
 * @param {{ method?: string, query?: string, body?: unknown, signal?: AbortSignal }} options
 * @returns {Promise<any>}
 */
async function requestJson(path, options = {}) {
  const response = await fetch(`${PREFIX}/${path}${options.query ?? ''}`, {
    method: options.method ?? 'GET',
    credentials: 'same-origin',
    signal: options.signal,
    ...(options.body === undefined ? {} : {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(options.body),
    }),
  })
  const text = await response.text().catch(() => '')
  let data
  try {
    data = text.length > 0 ? JSON.parse(text) : undefined
  } catch {
    data = undefined
  }
  if (!response.ok) {
    throw new MemoryApiError(data?.error ?? `HTTP ${response.status}`, {
      status: response.status,
      code: data?.code,
      version: data?.version,
    })
  }
  return data
}

/**
 * 读取记忆目录状态。
 * @param {{ sessionId?: string | null, cwd?: string | null }} scope 作用域。
 * @param {AbortSignal} [signal] 取消信号。
 * @returns {Promise<any>}
 */
export function fetchState(scope, signal) {
  return requestJson('state', { query: queryOf(scope), signal })
}

/**
 * 读取一个记忆文件。
 * @param {{ sessionId?: string | null, cwd?: string | null }} scope 作用域。
 * @param {string} name 文件名。
 * @param {AbortSignal} [signal] 取消信号。
 * @returns {Promise<any>}
 */
export function fetchFile(scope, name, signal) {
  return requestJson('file', { query: queryOf(scope, { name }), signal })
}

/**
 * 保存一个记忆文件。
 * @param {{ sessionId?: string | null, cwd?: string | null }} scope 作用域。
 * @param {{ name: string, content: string, mode: 'create'|'replace'|'overwrite', version?: string }} input 写入参数。
 * @returns {Promise<any>}
 */
export function saveFile(scope, input) {
  return requestJson('save', {
    method: 'POST',
    body: {
      sessionId: scope?.sessionId ?? undefined,
      cwd: scope?.cwd ?? undefined,
      name: input.name,
      content: input.content,
      mode: input.mode,
      ...(input.version === undefined ? {} : { version: input.version }),
    },
  })
}

/**
 * 删除一个分层记忆文件。
 * @param {{ sessionId?: string | null, cwd?: string | null }} scope 作用域。
 * @param {string} name 文件名。
 * @returns {Promise<any>}
 */
export function deleteFile(scope, name) {
  return requestJson('delete', {
    method: 'POST',
    body: {
      sessionId: scope?.sessionId ?? undefined,
      cwd: scope?.cwd ?? undefined,
      name,
    },
  })
}
