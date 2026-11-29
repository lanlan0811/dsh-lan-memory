import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import vm from 'node:vm'

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

test('manifest：bundle 与 client 声明完整，资源齐全', () => {
  assert.equal(pkg.name, 'dsh-lan-memory')
  assert.equal(pkg.type, 'module')
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml')
  assert.deepEqual(pkg.dsh.client, { platform: 'web', immediately: true, inject: [] })
  assert.equal(pkg.exports['.'], './src/index.js')
  assert.equal(pkg.exports['./client'], './dist/client.js')
  assert.equal(pkg.exports['./icon'], './icon.svg')
  for (const path of ['cordis.patch.yml', 'dist/client.js', 'icon.svg', 'src/index.js', 'README.md']) {
    assert.equal(existsSync(resolve(root, path)), true, `缺少 ${path}`)
  }
  for (const locale of ['locale/zh.json', 'locale/en.json']) {
    const meta = JSON.parse(readFileSync(resolve(root, locale), 'utf8')).meta
    assert.equal(typeof meta.title, 'string')
    assert.ok(meta.title.length > 0)
    assert.equal(typeof meta.description, 'string')
    assert.ok(meta.description.length > 20)
  }
})

test('client bundle：工厂 id 等于包名、语法可编译、无宿主包引用', () => {
  const source = readFileSync(resolve(root, 'dist/client.js'), 'utf8')
  const banner = /^window\.__ModuleLoader__\.load\(\{id:"([^"]+)",factory\(require\)\{/.exec(source)
  assert.notEqual(banner, null, '产物缺少 __ModuleLoader__ 工厂外壳')
  assert.equal(banner[1], pkg.name, '工厂 id 必须等于 npm 包名')
  new vm.Script(source, { filename: 'dist/client.js' })
  assert.doesNotMatch(source, /@deepseek-ai\//)
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/)
  assert.match(source, /require\("react"\)/, 'react 必须是宿主提供的外部依赖')
})

test('client 入口注册主面板与左侧栏，未引入宿主 Client 包', () => {
  const source = readFileSync(resolve(root, 'client/src/index.jsx'), 'utf8')
  assert.match(source, /export function apply/)
  assert.match(source, /export const inject = \['slots', 'locale', 'layout'\]/)
  assert.match(source, /'sidebar\.panellist'/)
  assert.match(source, /name: 'main'/)
  assert.equal((source.match(/@deepseek-ai\//g) ?? []).length, 0)
})

test('cordis.patch.yml 只插入一行且用包名引用', () => {
  const patch = readFileSync(resolve(root, 'cordis.patch.yml'), 'utf8')
  assert.match(patch, /id: dsh-memory/)
  assert.match(patch, new RegExp(`name: ${pkg.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`))
  assert.equal((patch.match(/- insert:/g) ?? []).length, 1)
})

test('发布包里没有 source map，dist 只有 client.js', () => {
  const walk = (dir) => {
    const out = []
    for (const entry of readdirSync(resolve(root, dir), { withFileTypes: true })) {
      const relativePath = `${dir}/${entry.name}`
      if (entry.isDirectory()) out.push(...walk(relativePath))
      else out.push(relativePath)
    }
    return out
  }
  const shipped = [
    ...walk('src'),
    ...walk('dist'),
    ...walk('locale'),
  ]
  assert.deepEqual(shipped.filter((file) => /\.map$/i.test(file)), [], 'source map 不能出现在发布目录')
  assert.deepEqual(readdirSync(resolve(root, 'dist')), ['client.js'], 'dist 只应有 client.js')
  assert.match(readFileSync(resolve(root, 'scripts/build-client.mjs'), 'utf8'), /sourcemap:\s*false/)
  assert.ok(!pkg.files.some((entry) => /^(test|scripts|release|\.github)/.test(entry)))
})

test('Host 模块可加载且导出契约完整', async () => {
  for (const name of ['config', 'store', 'render', 'prompt', 'tools', 'routes', 'index']) {
    const module = await import(`../src/${name}.js`)
    assert.equal(typeof module, 'object', `${name}.js 无法加载`)
  }
  const index = await import('../src/index.js')
  assert.equal(typeof index.apply, 'function')
  assert.deepEqual(index.inject, ['tools', 'workingDirectory'])
  const routes = await import('../src/routes.js')
  assert.equal(routes.ROUTE_PREFIX, '/dsh-memory')
  const store = await import('../src/store.js')
  assert.equal(store.MAIN_FILE, 'MEMORY.md')
})
