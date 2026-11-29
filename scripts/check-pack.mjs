/**
 * 发布包静态检查（npm publish 前的闸门）。
 *
 * 规则：
 *  - **不得包含任何 source map（`*.map`）**、tarball、测试文件、开发/CI 目录；
 *  - 只允许 `README.md` 一个 Markdown（LICENSE 由 npm 自动附带）；
 *  - `files` 清单里的路径必须存在，必需文件必须能被发布。
 *
 * 真正的 npm 打包结果会在 CI / release workflow 里用 `npm pack --dry-run --json`
 * 再复核一次，本脚本负责在本地与 CI 里提前给出可读失败原因。
 */
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const entries = Array.isArray(pkg.files) ? pkg.files : []

/** 必须出现在包里的文件。 */
const REQUIRED = [
  'src/index.js',
  'dist/client.js',
  'cordis.patch.yml',
  'icon.svg',
  'locale/zh.json',
  'locale/en.json',
  'README.md',
]

/** 必须被排除的文件。 */
const FORBIDDEN = [
  { pattern: /\.map$/i, reason: 'source map 不能上传 npm' },
  { pattern: /\.tgz$/i, reason: '不要打包 tarball' },
  { pattern: /\.test\.mjs$/i, reason: '测试文件不随包发布' },
  { pattern: /^(test|scripts|release|\.github)\//, reason: '开发/CI/发布目录不随包发布' },
  { pattern: /(^|\/)\./, reason: '隐藏文件不随包发布' },
]

/**
 * 递归展开一个 files 条目。
 * @param {string} relativePath 相对包根的路径（POSIX 分隔）。
 * @param {Set<string>} collected 收集结果。
 */
function collect(relativePath, collected) {
  const absolute = join(root, relativePath)
  if (!existsSync(absolute)) {
    problems.push(`files 清单中的路径不存在：${relativePath}`)
    return
  }
  const stat = statSync(absolute)
  if (!stat.isDirectory()) {
    collected.add(relativePath)
    return
  }
  for (const name of readdirSync(absolute)) {
    collect(`${relativePath}/${name}`, collected)
  }
}

/** @type {string[]} */
const problems = []
const collected = new Set()
for (const entry of entries) collect(entry.replace(/^\.\//, '').replace(/\\/g, '/'), collected)

for (const path of collected) {
  for (const { pattern, reason } of FORBIDDEN) {
    if (pattern.test(path)) problems.push(`${reason}：${path}`)
  }
  if (/\.md$/i.test(path) && !/^(README|LICENSE)\.md$/i.test(path)) {
    problems.push(`只允许 README.md 随包发布：${path}`)
  }
}
for (const required of REQUIRED) {
  if (!collected.has(required)) problems.push(`必需文件缺失或不在 files 清单：${required}`)
}

if (problems.length > 0) {
  console.error('[check-pack] 发布包检查失败：')
  for (const problem of problems) console.error(`  ✖ ${problem}`)
  process.exit(1)
}

console.log(`[check-pack] OK：${collected.size} 个文件，0 个 source map`)
for (const path of [...collected].sort()) console.log(`  · ${path}`)
