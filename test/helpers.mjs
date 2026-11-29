/** 测试共用的小工具：临时项目目录与最小化的 http 桩。 */
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

/**
 * 建一个临时项目目录，执行回调后清理。
 * @template T
 * @param {(projectRoot: string) => Promise<T>} run 回调。
 * @returns {Promise<T>}
 */
export async function withTempProject(run) {
  const projectRoot = await mkdtemp(join(tmpdir(), 'dsh-memory-test-'))
  try {
    return await run(projectRoot)
  } finally {
    await rm(projectRoot, { recursive: true, force: true })
  }
}

/**
 * 记忆目录绝对路径。
 * @param {string} projectRoot 项目根。
 * @returns {string}
 */
export function memoryDirOf(projectRoot) {
  return join(projectRoot, '.dsh', 'memory')
}

/**
 * 直接落盘一个记忆文件（绕过 store，用于构造测试前置状态）。
 * @param {string} projectRoot 项目根。
 * @param {string} name 文件名。
 * @param {string} content 内容。
 * @returns {Promise<string>} 绝对路径。
 */
export async function putMemoryFile(projectRoot, name, content) {
  const dir = memoryDirOf(projectRoot)
  await mkdir(dir, { recursive: true })
  const path = join(dir, name)
  await writeFile(path, content, 'utf8')
  return path
}

/**
 * 读取磁盘上的记忆文件。
 * @param {string} projectRoot 项目根。
 * @param {string} name 文件名。
 * @returns {Promise<string>}
 */
export function readMemoryFile(projectRoot, name) {
  return readFile(join(memoryDirOf(projectRoot), name), 'utf8')
}

/**
 * 最小化的 IncomingMessage 桩。
 * @param {{ method?: string, url?: string, headers?: Record<string, string>, body?: string }} input
 * @returns {object}
 */
export function makeRequest(input = {}) {
  const listeners = new Map()
  const req = {
    method: input.method ?? 'GET',
    url: input.url ?? '/',
    headers: input.headers ?? { host: '127.0.0.1:3859' },
    setEncoding() {},
    on(event, listener) {
      const list = listeners.get(event) ?? []
      list.push(listener)
      listeners.set(event, list)
      return req
    },
  }
  setTimeout(() => {
    if (input.body !== undefined) {
      for (const listener of listeners.get('data') ?? []) listener(input.body)
    }
    for (const listener of listeners.get('end') ?? []) listener()
  }, 0)
  return req
}

/**
 * 最小化的 ServerResponse 桩。
 * @returns {object}
 */
export function makeResponse() {
  return {
    headersSent: false,
    statusCode: 0,
    headers: {},
    body: '',
    writeHead(status, headers) {
      this.statusCode = status
      this.headers = headers
      this.headersSent = true
    },
    end(body) {
      this.body = body ?? ''
    },
  }
}

/**
 * 调用一条已注册路由直到响应写完。
 * @param {{ handler: (req: unknown, res: unknown) => void }} route 路由。
 * @param {object} req 请求桩。
 * @returns {Promise<{ status: number, headers: Record<string, string>, text: string, json: any }>}
 */
export async function callRoute(route, req) {
  const res = makeResponse()
  route.handler(req, res)
  for (let attempt = 0; attempt < 200 && !res.headersSent; attempt += 1) {
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  let json
  try {
    json = res.body ? JSON.parse(res.body) : undefined
  } catch {
    json = undefined
  }
  return { status: res.statusCode, headers: res.headers, text: res.body, json }
}
