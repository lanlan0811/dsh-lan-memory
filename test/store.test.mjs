import assert from 'node:assert/strict'
import { lstat, readFile, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import {
  deleteMemory,
  isMainName,
  isValidMemoryName,
  MAIN_FILE,
  memoryDirOf,
  MemoryError,
  normalizeName,
  readMemory,
  readMemoryState,
  versionOf,
  writeMemory,
} from '../src/store.js'
import { putMemoryFile, readMemoryFile, withTempProject } from './helpers.mjs'

test('normalizeName：默认主层 + 主层大小写归一', () => {
  assert.equal(normalizeName(undefined), MAIN_FILE)
  assert.equal(normalizeName(''), MAIN_FILE)
  assert.equal(normalizeName('MEMORY.md'), MAIN_FILE)
  assert.equal(normalizeName('memory.md'), MAIN_FILE)
  assert.equal(normalizeName('Memory.MD'), MAIN_FILE)
  assert.equal(normalizeName(' feedback_analysis.md '), 'feedback_analysis.md')
})

test('normalizeName：分层文件名校验', () => {
  for (const name of ['a.md', 'feedback_analysis.md', 'project-dev-rules.md', '中文记忆.md', 'a_b-c.d.md']) {
    assert.equal(normalizeName(name), name)
  }
  for (const name of ['../x.md', 'a/b.md', 'a\\b.md', 'x.txt', '.hidden.md', 'a b.md', '-'.repeat(200) + '.md', 'x.md\u0000']) {
    assert.throws(() => normalizeName(name), MemoryError, `应拒绝 ${JSON.stringify(name)}`)
  }
  assert.throws(() => normalizeName(42), /必须是字符串/)
})

test('isMainName / isValidMemoryName', () => {
  assert.equal(isMainName('MEMORY.md'), true)
  assert.equal(isMainName('memory.MD'), true)
  assert.equal(isMainName('a.md'), false)
  assert.equal(isValidMemoryName('a.md'), true)
  assert.equal(isValidMemoryName('MEMORY.md'), false)
  assert.equal(isValidMemoryName('../a.md'), false)
})

test('空项目：目录不存在时返回 exists=false', async () => {
  await withTempProject(async (projectRoot) => {
    const state = await readMemoryState(projectRoot)
    assert.equal(state.exists, false)
    assert.equal(state.mainExists, false)
    assert.deepEqual(state.files, [])
    assert.equal(state.memoryDir, memoryDirOf(projectRoot))
  })
})

test('不存在的项目根报 INVALID_PROJECT', async () => {
  await assert.rejects(() => readMemoryState(join(process.cwd(), 'no-such-project-dir')), /项目目录不存在/)
  await assert.rejects(() => readMemoryState('relative/path'), /绝对路径/)
})

test('create → read → replace → overwrite 全流程', async () => {
  await withTempProject(async (projectRoot) => {
    const created = await writeMemory(projectRoot, { name: MAIN_FILE, content: '# 主层\n', mode: 'create' })
    assert.equal(created.created, true)
    assert.equal(created.name, MAIN_FILE)
    assert.equal(await readMemoryFile(projectRoot, MAIN_FILE), '# 主层\n')

    const read = await readMemory(projectRoot)
    assert.equal(read.content, '# 主层\n')
    assert.equal(read.version, created.version)

    await assert.rejects(
      () => writeMemory(projectRoot, { name: MAIN_FILE, content: 'x', mode: 'create' }),
      /已存在/,
    )

    const updated = await writeMemory(projectRoot, { name: MAIN_FILE, content: '# 主层 v2', mode: 'replace', version: read.version })
    assert.equal(updated.created, false)
    assert.equal(await readMemoryFile(projectRoot, MAIN_FILE), '# 主层 v2')

    await assert.rejects(
      () => writeMemory(projectRoot, { name: MAIN_FILE, content: 'stale', mode: 'replace', version: read.version }),
      (error) => error instanceof MemoryError && error.code === 'STALE' && typeof error.version === 'string',
    )

    const forced = await writeMemory(projectRoot, { name: MAIN_FILE, content: 'forced', mode: 'overwrite' })
    assert.equal(await readMemoryFile(projectRoot, MAIN_FILE), 'forced')
    assert.equal(forced.bytes, Buffer.byteLength('forced'))
  })
})

test('replace 目标不存在时报 NOT_FOUND', async () => {
  await withTempProject(async (projectRoot) => {
    await assert.rejects(
      () => writeMemory(projectRoot, { name: 'missing.md', content: 'x', mode: 'replace', version: '1:1' }),
      /不存在/,
    )
  })
})

test('upsert：缺失时创建、存在时整文件覆盖', async () => {
  await withTempProject(async (projectRoot) => {
    const created = await writeMemory(projectRoot, { name: 'upsert.md', content: 'v1', mode: 'upsert' })
    assert.equal(created.created, true)
    const updated = await writeMemory(projectRoot, { name: 'upsert.md', content: 'v2', mode: 'upsert' })
    assert.equal(updated.created, false)
    assert.equal(await readMemoryFile(projectRoot, 'upsert.md'), 'v2')
  })
})

test('append 追加时自动补空行', async () => {
  await withTempProject(async (projectRoot) => {
    await writeMemory(projectRoot, { name: 'log.md', content: '第一条', mode: 'create' })
    await writeMemory(projectRoot, { name: 'log.md', content: '第二条', mode: 'append' })
    assert.equal(await readMemoryFile(projectRoot, 'log.md'), '第一条\n\n第二条')
    await writeMemory(projectRoot, { name: 'log.md', content: '第三条', mode: 'append' })
    assert.equal(await readMemoryFile(projectRoot, 'log.md'), '第一条\n\n第二条\n\n第三条')
  })
})

test('写入与读取都受字节上限约束', async () => {
  await withTempProject(async (projectRoot) => {
    await assert.rejects(
      () => writeMemory(projectRoot, { name: 'big.md', content: 'x'.repeat(100), mode: 'create', maxBytes: 10 }),
      (error) => error instanceof MemoryError && error.code === 'TOO_LARGE',
    )
    await putMemoryFile(projectRoot, 'big.md', 'x'.repeat(100))
    await assert.rejects(
      () => readMemory(projectRoot, 'big.md', { maxBytes: 10 }),
      (error) => error instanceof MemoryError && error.code === 'TOO_LARGE' && error.bytes === 100,
    )
  })
})

test('内容含 NUL 被拒绝', async () => {
  await withTempProject(async (projectRoot) => {
    await assert.rejects(
      () => writeMemory(projectRoot, { name: 'a.md', content: 'a\u0000b', mode: 'create' }),
      /NUL/,
    )
  })
})

test('删除分层记忆；主层受保护', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'a.md', 'x')
    const result = await deleteMemory(projectRoot, 'a.md')
    assert.deepEqual(result, { name: 'a.md', deleted: true })
    await assert.rejects(() => lstat(join(memoryDirOf(projectRoot), 'a.md')), /ENOENT/)
    await putMemoryFile(projectRoot, MAIN_FILE, 'x')
    await assert.rejects(() => deleteMemory(projectRoot, MAIN_FILE), /不能删除/)
    await assert.rejects(() => deleteMemory(projectRoot, 'missing.md'), /不存在/)
  })
})

test('列表：主层优先、按名排序、跳过非法名与目录', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, MAIN_FILE, '# 主层')
    await putMemoryFile(projectRoot, 'zeta.md', 'z')
    await putMemoryFile(projectRoot, 'alpha.md', 'a')
    await putMemoryFile(projectRoot, 'notes.txt', 'skip')
    await putMemoryFile(projectRoot, 'with space.md', 'skip')
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(memoryDirOf(projectRoot), 'folder.md'), { recursive: true })

    const state = await readMemoryState(projectRoot)
    assert.equal(state.exists, true)
    assert.equal(state.mainExists, true)
    assert.deepEqual(
      state.files.map((file) => [file.name, file.main]),
      [[MAIN_FILE, true], ['alpha.md', false], ['zeta.md', false]],
    )
    assert.ok(state.files.every((file) => typeof file.bytes === 'number' && typeof file.mtimeMs === 'number'))
  })
})

test('列表超过 maxFiles 时截断并标记', async () => {
  await withTempProject(async (projectRoot) => {
    for (const name of ['a.md', 'b.md', 'c.md']) await putMemoryFile(projectRoot, name, name)
    const state = await readMemoryState(projectRoot, { maxFiles: 2 })
    assert.equal(state.files.length, 2)
    assert.equal(state.truncated, true)
  })
})

test('写入时自动创建 .gitignore，记忆不进入版本库', async () => {
  await withTempProject(async (projectRoot) => {
    await writeMemory(projectRoot, { name: MAIN_FILE, content: '# 主层', mode: 'upsert' })
    const ignore = await readMemoryFile(projectRoot, '.gitignore')
    const lines = ignore.split(/\r?\n/).map((line) => line.trim())
    assert.ok(lines.includes('*'), '应包含 * 规则')
    assert.ok(lines.includes('!.gitignore'), '应保留 .gitignore 本身')
    assert.match(ignore, /dsh-lan-memory/)
    // 忽略文件本身不出现在面板列表里
    const state = await readMemoryState(projectRoot)
    assert.deepEqual(state.files.map((file) => file.name), [MAIN_FILE])
  })
})

test('已存在的记忆目录在读取状态时补齐 .gitignore', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', '# 旧记忆')
    const state = await readMemoryState(projectRoot)
    assert.equal(state.exists, true)
    const ignore = await readMemoryFile(projectRoot, '.gitignore')
    assert.ok(ignore.split(/\r?\n/).map((line) => line.trim()).includes('*'))
  })
})

test('已有 .gitignore 时追加规则、保留原内容且幂等', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', '# 主层')
    await putMemoryFile(projectRoot, '.gitignore', '*.tmp')
    await readMemoryState(projectRoot)
    const first = await readMemoryFile(projectRoot, '.gitignore')
    assert.ok(first.startsWith('*.tmp'))
    assert.ok(first.split(/\r?\n/).map((line) => line.trim()).includes('!.gitignore'))
    await readMemoryState(projectRoot)
    assert.equal(await readMemoryFile(projectRoot, '.gitignore'), first)
  })
})

test('已有通配忽略规则时不重复追加', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', '# 主层')
    await putMemoryFile(projectRoot, '.gitignore', '*\n!.gitignore\n')
    await readMemoryState(projectRoot)
    assert.equal(await readMemoryFile(projectRoot, '.gitignore'), '*\n!.gitignore\n')
    await writeMemory(projectRoot, { name: 'a.md', content: 'x', mode: 'create' })
    assert.equal(await readMemoryFile(projectRoot, '.gitignore'), '*\n!.gitignore\n')
  })
})

test('.gitignore 是符号链接时不去写入', async (t) => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', '# x')
    const outside = join(projectRoot, 'outside-ignore')
    await writeFile(outside, 'outside\n', 'utf8')
    try {
      await symlink(outside, join(memoryDirOf(projectRoot), '.gitignore'), 'file')
    } catch (error) {
      if (error && (error.code === 'EPERM' || error.code === 'EACCES')) {
        t.skip('Windows 未开启创建符号链接的权限')
        return
      }
      throw error
    }
    await readMemoryState(projectRoot)
    assert.equal(await readFile(outside, 'utf8'), 'outside\n')
  })
})

test('符号链接被拒绝（无权限时跳过）', async (t) => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'real.md', 'real')
    const target = join(memoryDirOf(projectRoot), 'real.md')
    const linkPath = join(memoryDirOf(projectRoot), 'link.md')
    try {
      await symlink(target, linkPath, 'file')
    } catch (error) {
      if (error && (error.code === 'EPERM' || error.code === 'EACCES')) {
        t.skip('Windows 未开启创建符号链接的权限')
        return
      }
      throw error
    }
    await assert.rejects(() => readMemory(projectRoot, 'link.md'), /符号链接/)
    await assert.rejects(() => deleteMemory(projectRoot, 'link.md'), /符号链接/)
    const state = await readMemoryState(projectRoot)
    assert.deepEqual(state.files.map((file) => file.name), ['real.md'])
  })
})

test('versionOf 由 mtime 与大小组成', () => {
  assert.equal(versionOf({ mtimeMs: 1700000000123.7, size: 42 }), '1700000000124:42')
})

test('非法 mode 被拒绝', async () => {
  await withTempProject(async (projectRoot) => {
    await assert.rejects(
      () => writeMemory(projectRoot, { name: 'a.md', content: 'x', mode: 'bogus' }),
      /未知的写入模式/,
    )
  })
})

test('直接写坏目录（记忆目录是普通文件）时列表视为不存在，写入报错', async () => {
  await withTempProject(async (projectRoot) => {
    const { mkdir } = await import('node:fs/promises')
    await mkdir(join(projectRoot, '.dsh'), { recursive: true })
    await writeFile(join(projectRoot, '.dsh', 'memory'), 'not a dir')
    const state = await readMemoryState(projectRoot)
    assert.equal(state.exists, false)
    await assert.rejects(() => writeMemory(projectRoot, { name: 'a.md', content: 'x', mode: 'create' }), /写入记忆文件失败|ENOTDIR|EEXIST|ENOENT/)
  })
})
