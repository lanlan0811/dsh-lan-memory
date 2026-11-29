import assert from 'node:assert/strict'
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { clearMemorySectionCache, memorySectionFor } from '../src/prompt.js'
import { memoryDirOf } from '../src/store.js'
import { putMemoryFile, withTempProject } from './helpers.mjs'

const config = resolveConfig({})

test('没有记忆目录时段为空串', async () => {
  await withTempProject(async (projectRoot) => {
    assert.equal(memorySectionFor(projectRoot, config), '')
  })
})

test('主层与分层共同生成段文本', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', '# 硬规则\n- 交付零漏洞\n')
    await putMemoryFile(projectRoot, 'feedback_analysis.md', '细节')
    const text = memorySectionFor(projectRoot, config)
    assert.match(text, /Project memory \(\.dsh\/memory\)/)
    assert.match(text, /交付零漏洞/)
    assert.match(text, /- feedback_analysis\.md \(6 B\)/)
  })
})

test('关闭注入或上限为 0 时返回空串', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', 'x')
    assert.equal(memorySectionFor(projectRoot, resolveConfig({ injectMainMemory: false })), '')
    assert.equal(memorySectionFor(projectRoot, resolveConfig({ injectMaxBytes: 0 })), '')
  })
})

test('超过 injectMaxBytes 时截断并标记', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', 'x'.repeat(5000))
    const text = memorySectionFor(projectRoot, resolveConfig({ injectMaxBytes: 100 }))
    assert.match(text, /truncated: 4\.8 KB omitted from MEMORY\.md/)
    assert.doesNotMatch(text, /x{200}/)
  })
})

test('内容变化后缓存失效', async () => {
  clearMemorySectionCache()
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', 'first')
    const first = memorySectionFor(projectRoot, config)
    assert.match(first, /first/)
    assert.equal(memorySectionFor(projectRoot, config), first)
    await writeFile(join(memoryDirOf(projectRoot), 'MEMORY.md'), 'second-version', 'utf8')
    const second = memorySectionFor(projectRoot, config)
    assert.match(second, /second-version/)
    assert.notEqual(second, first)
  })
})

test('新增分层文件后缓存失效', async () => {
  clearMemorySectionCache()
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'MEMORY.md', 'main')
    const before = memorySectionFor(projectRoot, config)
    assert.doesNotMatch(before, /later\.md/)
    await putMemoryFile(projectRoot, 'later.md', 'later')
    const after = memorySectionFor(projectRoot, config)
    assert.match(after, /- later\.md/)
  })
})

test('非法的分层文件名不会进入清单', async () => {
  await withTempProject(async (projectRoot) => {
    await putMemoryFile(projectRoot, 'ok.md', 'ok')
    await putMemoryFile(projectRoot, 'with space.md', 'no')
    await putMemoryFile(projectRoot, 'note.txt', 'no')
    const text = memorySectionFor(projectRoot, config)
    assert.match(text, /- ok\.md/)
    assert.doesNotMatch(text, /with space\.md/)
    assert.doesNotMatch(text, /note\.txt/)
  })
})
