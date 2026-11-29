/**
 * Host HTTP 路由：记忆面板的数据接口（挂在 DSH 自己的 webServer 上，owner-only）。
 *
 * | 路由 | 行为 |
 * |---|---|
 * | GET  /dsh-memory/state          | 记忆目录状态 + 文件列表 |
 * | GET  /dsh-memory/file?name=     | 读取一个记忆文件（含版本） |
 * | POST /dsh-memory/save           | 创建/覆盖/追加一个记忆文件 |
 * | POST /dsh-memory/delete         | 删除一个分层记忆文件 |
 *
 * 认证：`ctx.connection.requestRejection` 套用 DSH 自己的 Host/Origin 检查与浏览器
 * 认证；没有 connection 服务时退化为「仅回环 Host + 同源」。
 */
import { statSync } from 'node:fs'
import { isAbsolute, join, resolve } from 'node:path'
import { deleteMemory, MEMORY_DIR_LABEL, MemoryError, readMemory, readMemoryState, writeMemory } from './store.js'

/** 本插件路由前缀。 */
export const ROUTE_PREFIX = '/dsh-memory'
const MAX_SESSION_ID_LENGTH = 200
const MIN_BODY_BYTES = 1024 * 1024
const MAX_BODY_BYTES = 8 * 1024 * 1024

/** 记忆错误码 → HTTP 状态。 */
const STATUS_BY_CODE = {
  INVALID_NAME: 400,
  INVALID_PROJECT: 400,
  INVALID_CONTENT: 400,
  INVALID_MODE: 400,
  SYMLINK: 400,
  NOT_A_FILE: 400,
  MAIN_FILE_PROTECTED: 400,
  BAD_JSON: 400,
  NOT_FOUND: 404,
  EXISTS: 409,
  STALE: 409,
  TOO_LARGE: 413,
  BODY_TOO_LARGE: 413,
}

/**
 * 写一个 JSON 响应。
 * @param {import('node:http').ServerResponse} res 响应对象。
 * @param {number} status HTTP 状态。
 * @param {unknown} value JSON 值。
 */
function sendJson(res, status, value) {
  if (res.headersSent) return
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(JSON.stringify(value))
}

/**
 * 写一个纯文本响应。
 * @param {import('node:http').ServerResponse} res 响应对象。
 * @param {number} status HTTP 状态。
 * @param {string} body 文本内容。
 */
function sendText(res, status, body) {
  if (res.headersSent) return
  res.writeHead(status, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  })
  res.end(body)
}

/**
 * 路由的 owner-only 认证；返回 undefined 表示放行。
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {import('node:http').IncomingMessage} req 请求。
 * @returns {401 | 403 | undefined}
 */
function rejectionOf(ctx, req) {
  const connection = ctx.get('connection')
  if (connection !== undefined && connection !== null && typeof connection.requestRejection === 'function') {
    try {
      return connection.requestRejection({ headers: req.headers })
    } catch (error) {
      ctx.logger.warn(`dsh-lan-memory: 路由认证检查失败：${error instanceof Error ? error.message : String(error)}`)
      return 403
    }
  }
  const host = typeof req.headers.host === 'string' ? req.headers.host : ''
  if (!/^(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?$/i.test(host)) return 403
  const origin = req.headers.origin
  if (origin !== undefined && origin !== `http://${host}` && origin !== `https://${host}`) return 403
  return undefined
}

/**
 * 认证失败时写响应并返回 false。
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {import('node:http').IncomingMessage} req 请求。
 * @param {import('node:http').ServerResponse} res 响应。
 * @returns {boolean}
 */
function guarded(ctx, req, res) {
  const rejection = rejectionOf(ctx, req)
  if (rejection === undefined) return true
  sendText(res, rejection, rejection === 401 ? 'unauthorized' : 'forbidden')
  return false
}

/**
 * 读取 JSON 请求体（带字节上限）。
 * @param {import('node:http').IncomingMessage} req 请求。
 * @param {number} limit 字节上限。
 * @returns {Promise<Record<string, unknown>>}
 */
function readJson(req, limit) {
  return new Promise((resolvePromise, rejectPromise) => {
    let raw = ''
    let bytes = 0
    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      rejectPromise(error)
    }
    req.setEncoding('utf8')
    req.on('error', (error) => {
      fail(new MemoryError('BAD_JSON', `读取请求体失败：${error instanceof Error ? error.message : String(error)}`))
    })
    req.on('data', (chunk) => {
      if (settled) return
      bytes += Buffer.byteLength(/** @type {string} */ (chunk), 'utf8')
      if (bytes > limit) {
        fail(new MemoryError('BODY_TOO_LARGE', `请求体过大（上限 ${limit} 字节）`))
        return
      }
      raw += chunk
    })
    req.on('end', () => {
      if (settled) return
      try {
        const parsed = JSON.parse(raw.length === 0 ? '{}' : raw)
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
          fail(new MemoryError('BAD_JSON', '请求体必须是 JSON 对象'))
          return
        }
        settled = true
        resolvePromise(/** @type {Record<string, unknown>} */ (parsed))
      } catch {
        fail(new MemoryError('BAD_JSON', '请求体不是合法 JSON'))
      }
    })
  })
}

/**
 * 只接受已存在的目录绝对路径。
 * @param {unknown} value 候选路径。
 * @returns {string | undefined}
 */
function existingDirectory(value) {
  if (typeof value !== 'string' || value.length === 0 || !isAbsolute(value)) return undefined
  try {
    return statSync(value).isDirectory() ? resolve(value) : undefined
  } catch {
    return undefined
  }
}

/**
 * 由请求参数推导项目根：会话的有效工作目录 → 显式 cwd → 部署默认目录。
 *
 * 会话这一路必须走 `workingDirectory.get(session)`（与 Agent 工具、注入段读取的是
 * 同一个“当前工作目录投影”），`header.cwd` 只是不可变的原始项目，仅在该服务不可用时兜底。
 * 返回 `source` 让面板能区分“真的绑定了项目”与“只落到部署默认目录”——后者不允许新建文件。
 *
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {{ sessionId?: unknown, cwd?: unknown }} input 请求参数。
 * @returns {{ root: string, source: 'session' | 'cwd' | 'default' }}
 */
export function resolveProjectRoot(ctx, input) {
  const sessionId = typeof input.sessionId === 'string' ? input.sessionId.slice(0, MAX_SESSION_ID_LENGTH) : ''
  if (sessionId.length > 0) {
    const sessions = ctx.get('sessions')
    if (sessions !== undefined && sessions !== null && typeof sessions.get === 'function') {
      let session
      try {
        session = sessions.get(sessionId)
      } catch {
        session = undefined
      }
      if (session !== undefined && session !== null) {
        let cwd
        const workingDirectory = ctx.get('workingDirectory')
        if (workingDirectory !== undefined && workingDirectory !== null && typeof workingDirectory.get === 'function') {
          try {
            cwd = workingDirectory.get(session)
          } catch {
            cwd = undefined
          }
        }
        if (typeof cwd !== 'string' || cwd.length === 0) {
          cwd = session.header === undefined || session.header === null ? undefined : session.header.cwd
        }
        const root = existingDirectory(cwd)
        if (root !== undefined) return { root, source: 'session' }
      }
    }
  }
  const direct = existingDirectory(input.cwd)
  if (direct !== undefined) return { root: direct, source: 'cwd' }
  const workingDirectory = ctx.get('workingDirectory')
  const fallback = workingDirectory === undefined || workingDirectory === null ? undefined : workingDirectory.defaultDirectory
  const fallbackRoot = existingDirectory(fallback)
  if (fallbackRoot !== undefined) return { root: fallbackRoot, source: 'default' }
  throw new MemoryError('INVALID_PROJECT', '无法确定项目目录：请在某个项目的会话中打开记忆面板')
}

/**
 * 只要项目根（写入/读取路由使用）。
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {{ sessionId?: unknown, cwd?: unknown }} input 请求参数。
 * @returns {string}
 */
export function projectRootOf(ctx, input) {
  return resolveProjectRoot(ctx, input).root
}

/**
 * 把错误映射成 JSON 响应。
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {import('node:http').ServerResponse} res 响应。
 * @param {unknown} error 抛出的错误。
 */
function handleRouteError(ctx, res, error) {
  if (error instanceof MemoryError) {
    const status = STATUS_BY_CODE[error.code] ?? 500
    const body = { error: error.message, code: error.code }
    if (typeof error.version === 'string') body.version = error.version
    if (typeof error.bytes === 'number') body.bytes = error.bytes
    sendJson(res, status, body)
    return
  }
  ctx.logger.warn(`dsh-lan-memory: 路由处理失败：${error instanceof Error ? error.stack ?? error.message : String(error)}`)
  sendJson(res, 500, { error: '记忆操作失败', code: 'INTERNAL' })
}

/**
 * 把一个处理函数包成安全的路由 handler。
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {(req: import('node:http').IncomingMessage, res: import('node:http').ServerResponse) => Promise<void>} handler 处理函数。
 * @returns {(req: unknown, res: unknown) => void}
 */
function routeHandler(ctx, handler) {
  return (rawReq, rawRes) => {
    const req = /** @type {import('node:http').IncomingMessage} */ (rawReq)
    const res = /** @type {import('node:http').ServerResponse} */ (rawRes)
    if (!guarded(ctx, req, res)) return
    Promise.resolve()
      .then(() => handler(req, res))
      .catch((error) => {
        handleRouteError(ctx, res, error)
      })
  }
}

/**
 * 注册四条记忆路由。
 * @param {Record<string, any>} ctx 已注入 webServer 的插件上下文。
 * @param {ReturnType<typeof import('./config.js').resolveConfig>} config 插件配置。
 * @returns {() => void} 注销全部路由。
 */
export function registerMemoryRoutes(ctx, config) {
  const webServer = ctx.get('webServer')
  if (webServer === undefined || webServer === null || typeof webServer.register !== 'function') {
    ctx.logger.warn('dsh-lan-memory: 没有 webServer 服务，记忆面板路由未注册')
    return () => {}
  }
  const bodyLimit = Math.min(MAX_BODY_BYTES, Math.max(MIN_BODY_BYTES, config.maxFileBytes * 3))
  const disposers = []

  const register = (path, handler) => {
    disposers.push(webServer.register({ kind: 'exact', path: `${ROUTE_PREFIX}/${path}`, handler: routeHandler(ctx, handler) }))
  }

  register('state', async (req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      sendText(res, 405, 'method not allowed')
      return
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const resolved = resolveProjectRoot(ctx, {
      sessionId: url.searchParams.get('sessionId') ?? undefined,
      cwd: url.searchParams.get('cwd') ?? undefined,
    })
    const state = await readMemoryState(resolved.root, { maxFiles: config.maxFiles })
    sendJson(res, 200, {
      ...state,
      resolvedFrom: resolved.source,
      limits: { maxFileBytes: config.maxFileBytes, maxFiles: config.maxFiles },
    })
  })

  register('file', async (req, res) => {
    if (req.method !== 'GET') {
      sendText(res, 405, 'method not allowed')
      return
    }
    const url = new URL(req.url ?? '/', 'http://127.0.0.1')
    const projectRoot = projectRootOf(ctx, {
      sessionId: url.searchParams.get('sessionId') ?? undefined,
      cwd: url.searchParams.get('cwd') ?? undefined,
    })
    const file = await readMemory(projectRoot, url.searchParams.get('name') ?? undefined, {
      maxBytes: config.maxFileBytes,
    })
    sendJson(res, 200, {
      name: file.name,
      content: file.content,
      bytes: file.bytes,
      mtimeMs: file.mtimeMs,
      version: file.version,
    })
  })

  register('save', async (req, res) => {
    if (req.method !== 'POST') {
      sendText(res, 405, 'method not allowed')
      return
    }
    const body = await readJson(req, bodyLimit)
    const projectRoot = projectRootOf(ctx, body)
    const mode = body.mode
    if (mode !== 'create' && mode !== 'replace' && mode !== 'overwrite') {
      throw new MemoryError('INVALID_MODE', 'mode 必须是 create、replace 或 overwrite')
    }
    if (typeof body.name !== 'string') throw new MemoryError('INVALID_NAME', '缺少 name')
    if (typeof body.content !== 'string') throw new MemoryError('INVALID_CONTENT', '缺少 content')
    const result = await writeMemory(projectRoot, {
      name: body.name,
      content: body.content,
      mode,
      version: typeof body.version === 'string' ? body.version : undefined,
      maxBytes: config.maxFileBytes,
    })
    sendJson(res, 200, { name: result.name, bytes: result.bytes, mtimeMs: result.mtimeMs, version: result.version, created: result.created })
  })

  register('delete', async (req, res) => {
    if (req.method !== 'POST') {
      sendText(res, 405, 'method not allowed')
      return
    }
    const body = await readJson(req, bodyLimit)
    const projectRoot = projectRootOf(ctx, body)
    if (typeof body.name !== 'string') throw new MemoryError('INVALID_NAME', '缺少 name')
    const result = await deleteMemory(projectRoot, body.name)
    sendJson(res, 200, { ok: true, name: result.name, path: join(projectRoot, ...MEMORY_DIR_LABEL.split('/'), result.name) })
  })

  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch (error) {
        ctx.logger.debug(`dsh-lan-memory: 注销路由失败：${error instanceof Error ? error.message : String(error)}`)
      }
    }
  }
}
