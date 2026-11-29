import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { registerMemoryRoutes, ROUTE_PREFIX } from '../src/routes.js'
import { memoryDirOf } from '../src/store.js'
import { callRoute, makeRequest, putMemoryFile, readMemoryFile, withTempProject } from './helpers.mjs'

/**
 * 建一个假 Host 上下文，收集注册的路由。
 * @param {{ projectRoot?: string, sessions?: Map<string, { cwd?: string }>, connection?: object, withWebServer?: boolean, defaultDirectory?: string, effectiveCwd?: string }} options
 */
function createHarness(options = {}) {
  const routes = []
  const warnings = []
  const sessions = {
    get(sessionId) {
      const found = options.sessions?.get(sessionId)
      return found === undefined ? undefined : { header: found }
    },
  }
  const workingDirectory = {
    defaultDirectory: options.defaultDirectory,
    get() {
      return options.effectiveCwd
    },
  }
  const webServer = {
    register(route) {
      routes.push(route)
      return () => {
        const index = routes.indexOf(route)
        if (index >= 0) routes.splice(index, 1)
      }
    },
  }
  const services = {
    webServer: options.withWebServer === false ? undefined : webServer,
    sessions,
    workingDirectory,
    connection: options.connection,
  }
  const ctx = {
    logger: {
      debug() {},
      warn(message) {
        warnings.push(String(message))
      },
    },
    get(name) {
      return services[name]
    },
  }
  return { ctx, routes, warnings, services }
}

/**
 * 注册路由并在结束后注销。
 */
async function withRoutes(options, run) {
  return withTempProject(async (projectRoot) => {
    const harness = createHarness({ projectRoot, defaultDirectory: projectRoot, ...options })
    const config = resolveConfig(options.config)
    const dispose = registerMemoryRoutes(harness.ctx, config)
    try {
      const route = (name) => harness.routes.find((item) => item.path === `${ROUTE_PREFIX}/${name}`)
      return await run({ projectRoot, harness, route, dispose })
    } finally {
      dispose()
    }
  })
}

const loopback = { host: '127.0.0.1:3859' }

test('注册四条精确路由，注销后清空', async () => {
  await withRoutes({}, async ({ harness }) => {
    assert.deepEqual(
      harness.routes.map((route) => route.path).sort(),
      ['/dsh-memory/delete', '/dsh-memory/file', '/dsh-memory/save', '/dsh-memory/state'],
    )
    assert.ok(harness.routes.every((route) => route.kind === 'exact'))
  })
  await withRoutes({}, async ({ dispose, harness }) => {
    dispose()
    assert.equal(harness.routes.length, 0)
  })
})

test('没有 webServer 时只告警、不抛错', () => {
  const harness = createHarness({ withWebServer: false })
  const dispose = registerMemoryRoutes(harness.ctx, resolveConfig({}))
  assert.equal(harness.routes.length, 0)
  assert.match(harness.warnings.join('\n'), /webServer/)
  dispose()
})

test('state：空项目与有文件的项目', async () => {
  await withRoutes({}, async ({ projectRoot, route }) => {
    const empty = await callRoute(route('state'), makeRequest({ url: `${ROUTE_PREFIX}/state`, headers: loopback }))
    assert.equal(empty.status, 200)
    assert.equal(empty.json.exists, false)
    assert.equal(empty.json.mainExists, false)
    assert.deepEqual(empty.json.files, [])
    assert.deepEqual(empty.json.limits, { maxFileBytes: 262144, maxFiles: 200 })
    assert.equal(empty.json.memoryDir, memoryDirOf(projectRoot))
    assert.equal(empty.json.resolvedFrom, 'default')

    await putMemoryFile(projectRoot, 'MEMORY.md', '# main')
    await putMemoryFile(projectRoot, 'alpha.md', 'a')
    const filled = await callRoute(route('state'), makeRequest({ url: `${ROUTE_PREFIX}/state`, headers: loopback }))
    assert.equal(filled.status, 200)
    assert.equal(filled.json.mainExists, true)
    assert.deepEqual(filled.json.files.map((file) => [file.name, file.main]), [['MEMORY.md', true], ['alpha.md', false]])
  })
})

test('state：sessionId 决定项目目录，cwd 次之', async () => {
  await withRoutes({ sessions: new Map() }, async ({ projectRoot, harness, route }) => {
    harness.services.sessions.get = (sessionId) => (sessionId === 's1' ? { header: { cwd: projectRoot } } : undefined)
    const bySession = await callRoute(route('state'), makeRequest({ url: `${ROUTE_PREFIX}/state?sessionId=s1`, headers: loopback }))
    assert.equal(bySession.status, 200)
    assert.equal(bySession.json.projectRoot, projectRoot)
    assert.equal(bySession.json.resolvedFrom, 'session')

    const byCwd = await callRoute(route('state'), makeRequest({ url: `${ROUTE_PREFIX}/state?cwd=${encodeURIComponent(projectRoot)}`, headers: loopback }))
    assert.equal(byCwd.status, 200)
    assert.equal(byCwd.json.projectRoot, projectRoot)
    assert.equal(byCwd.json.resolvedFrom, 'cwd')
  })
})

test('state：项目根取会话的有效工作目录，而不是 header.cwd', async () => {
  await withTempProject(async (root) => {
    const original = join(root, 'original-project')
    const effective = join(root, 'effective-project')
    await mkdir(original, { recursive: true })
    await mkdir(effective, { recursive: true })
    const harness = createHarness({
      defaultDirectory: root,
      sessions: new Map([['s1', { cwd: original }]]),
      effectiveCwd: effective,
    })
    const dispose = registerMemoryRoutes(harness.ctx, resolveConfig({}))
    try {
      const stateRoute = harness.routes.find((item) => item.path === `${ROUTE_PREFIX}/state`)
      const response = await callRoute(stateRoute, makeRequest({ url: `${ROUTE_PREFIX}/state?sessionId=s1`, headers: loopback }))
      assert.equal(response.status, 200)
      assert.equal(response.json.projectRoot, effective)
      assert.equal(response.json.resolvedFrom, 'session')
    } finally {
      dispose()
    }
  })
})

test('state：没有任何项目线索时 400', async () => {
  await withTempProject(async () => {
    const harness = createHarness({ defaultDirectory: undefined })
    const dispose = registerMemoryRoutes(harness.ctx, resolveConfig({}))
    try {
      const stateRoute = harness.routes.find((item) => item.path === `${ROUTE_PREFIX}/state`)
      const response = await callRoute(stateRoute, makeRequest({ url: `${ROUTE_PREFIX}/state`, headers: loopback }))
      assert.equal(response.status, 400)
      assert.equal(response.json.code, 'INVALID_PROJECT')
    } finally {
      dispose()
    }
  })
})

test('file：读取内容与版本；缺失 404；越界名 400', async () => {
  await withRoutes({}, async ({ projectRoot, route }) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', '# hello')
    const ok = await callRoute(route('file'), makeRequest({ url: `${ROUTE_PREFIX}/file?name=MEMORY.md`, headers: loopback }))
    assert.equal(ok.status, 200)
    assert.equal(ok.json.name, 'MEMORY.md')
    assert.equal(ok.json.content, '# hello')
    assert.match(ok.json.version, /^\d+:\d+$/)

    const missing = await callRoute(route('file'), makeRequest({ url: `${ROUTE_PREFIX}/file?name=none.md`, headers: loopback }))
    assert.equal(missing.status, 404)
    assert.equal(missing.json.code, 'NOT_FOUND')

    const traversal = await callRoute(route('file'), makeRequest({ url: `${ROUTE_PREFIX}/file?name=${encodeURIComponent('../secret.md')}`, headers: loopback }))
    assert.equal(traversal.status, 400)
    assert.equal(traversal.json.code, 'INVALID_NAME')
  })
})

test('save：create → EXISTS；replace 版本冲突 409 → 成功后写入', async () => {
  await withRoutes({}, async ({ projectRoot, route }) => {
    const create = await callRoute(route('save'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/save`,
      headers: loopback,
      body: JSON.stringify({ name: 'MEMORY.md', content: '# v1', mode: 'create' }),
    }))
    assert.equal(create.status, 200)
    assert.equal(create.json.created, true)
    assert.equal(await readMemoryFile(projectRoot, 'MEMORY.md'), '# v1')

    const again = await callRoute(route('save'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/save`,
      headers: loopback,
      body: JSON.stringify({ name: 'MEMORY.md', content: '# v2', mode: 'create' }),
    }))
    assert.equal(again.status, 409)
    assert.equal(again.json.code, 'EXISTS')

    const stale = await callRoute(route('save'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/save`,
      headers: loopback,
      body: JSON.stringify({ name: 'MEMORY.md', content: '# v2', mode: 'replace', version: '1:1' }),
    }))
    assert.equal(stale.status, 409)
    assert.equal(stale.json.code, 'STALE')
    assert.equal(typeof stale.json.version, 'string')

    const replace = await callRoute(route('save'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/save`,
      headers: loopback,
      body: JSON.stringify({ name: 'MEMORY.md', content: '# v2', mode: 'replace', version: create.json.version }),
    }))
    assert.equal(replace.status, 200)
    assert.equal(replace.json.created, false)
    assert.equal(await readMemoryFile(projectRoot, 'MEMORY.md'), '# v2')

    const overwrite = await callRoute(route('save'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/save`,
      headers: loopback,
      body: JSON.stringify({ name: 'MEMORY.md', content: '# v3', mode: 'overwrite' }),
    }))
    assert.equal(overwrite.status, 200)
    assert.equal(await readMemoryFile(projectRoot, 'MEMORY.md'), '# v3')
  })
})

test('save：参数与请求体校验', async () => {
  await withRoutes({}, async ({ route }) => {
    const cases = [
      [{ content: 'x', mode: 'create' }, 400, 'INVALID_NAME'],
      [{ name: 'a.md', content: 'x' }, 400, 'INVALID_MODE'],
      [{ name: 'a.md', mode: 'create' }, 400, 'INVALID_CONTENT'],
      [{ name: '../a.md', content: 'x', mode: 'create' }, 400, 'INVALID_NAME'],
    ]
    for (const [body, status, code] of cases) {
      const response = await callRoute(route('save'), makeRequest({
        method: 'POST',
        url: `${ROUTE_PREFIX}/save`,
        headers: loopback,
        body: JSON.stringify(body),
      }))
      assert.equal(response.status, status, JSON.stringify(body))
      assert.equal(response.json.code, code, JSON.stringify(body))
    }

    const badJson = await callRoute(route('save'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/save`,
      headers: loopback,
      body: '{not json',
    }))
    assert.equal(badJson.status, 400)
    assert.equal(badJson.json.code, 'BAD_JSON')
  })
})

test('save：请求体超过上限时 413', async () => {
  await withRoutes({}, async ({ route }) => {
    const huge = JSON.stringify({ name: 'big.md', content: 'x'.repeat(1024 * 1024 + 64), mode: 'create' })
    const response = await callRoute(route('save'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/save`,
      headers: loopback,
      body: huge,
    }))
    assert.equal(response.status, 413)
    assert.equal(response.json.code, 'BODY_TOO_LARGE')
  })
})

test('delete：删分层；主层 400；缺失 404', async () => {
  await withRoutes({}, async ({ projectRoot, route }) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', 'x')
    await putMemoryFile(projectRoot, 'a.md', 'x')
    const ok = await callRoute(route('delete'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/delete`,
      headers: loopback,
      body: JSON.stringify({ name: 'a.md' }),
    }))
    assert.equal(ok.status, 200)
    assert.equal(ok.json.ok, true)

    const main = await callRoute(route('delete'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/delete`,
      headers: loopback,
      body: JSON.stringify({ name: 'MEMORY.md' }),
    }))
    assert.equal(main.status, 400)
    assert.equal(main.json.code, 'MAIN_FILE_PROTECTED')

    const missing = await callRoute(route('delete'), makeRequest({
      method: 'POST',
      url: `${ROUTE_PREFIX}/delete`,
      headers: loopback,
      body: JSON.stringify({ name: 'gone.md' }),
    }))
    assert.equal(missing.status, 404)
    assert.equal(missing.json.code, 'NOT_FOUND')
  })
})

test('方法限制：GET 路由拒绝 POST，POST 路由拒绝 GET', async () => {
  await withRoutes({}, async ({ route }) => {
    const state = await callRoute(route('state'), makeRequest({ method: 'POST', url: `${ROUTE_PREFIX}/state`, headers: loopback }))
    assert.equal(state.status, 405)
    const save = await callRoute(route('save'), makeRequest({ method: 'GET', url: `${ROUTE_PREFIX}/save`, headers: loopback }))
    assert.equal(save.status, 405)
    const del = await callRoute(route('delete'), makeRequest({ method: 'GET', url: `${ROUTE_PREFIX}/delete`, headers: loopback }))
    assert.equal(del.status, 405)
  })
})

test('认证：非回环 Host / 跨源 Origin 一律 403', async () => {
  await withRoutes({}, async ({ route }) => {
    const badHost = await callRoute(route('state'), makeRequest({ url: `${ROUTE_PREFIX}/state`, headers: { host: 'evil.example.com' } }))
    assert.equal(badHost.status, 403)
    const badOrigin = await callRoute(route('state'), makeRequest({
      url: `${ROUTE_PREFIX}/state`,
      headers: { host: '127.0.0.1:3859', origin: 'http://evil.example.com' },
    }))
    assert.equal(badOrigin.status, 403)
    const sameOrigin = await callRoute(route('state'), makeRequest({
      url: `${ROUTE_PREFIX}/state`,
      headers: { host: '127.0.0.1:3859', origin: 'http://127.0.0.1:3859' },
    }))
    assert.equal(sameOrigin.status, 200)
  })
})

test('认证：connection.requestRejection 返回 401 时透传', async () => {
  await withRoutes({ connection: { requestRejection: () => 401 } }, async ({ route }) => {
    const response = await callRoute(route('state'), makeRequest({ url: `${ROUTE_PREFIX}/state`, headers: loopback }))
    assert.equal(response.status, 401)
  })
})

test('认证：connection 抛错时按 403 处理并告警', async () => {
  await withRoutes({ connection: { requestRejection: () => { throw new Error('boom') } } }, async ({ harness, route }) => {
    const response = await callRoute(route('state'), makeRequest({ url: `${ROUTE_PREFIX}/state`, headers: loopback }))
    assert.equal(response.status, 403)
    assert.match(harness.warnings.join('\n'), /认证检查失败/)
  })
})
