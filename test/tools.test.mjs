import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveConfig } from '../src/config.js'
import { registerMemoryTools } from '../src/tools.js'
import { putMemoryFile, readMemoryFile, withTempProject } from './helpers.mjs'

/**
 * 建一个假工具上下文，收集注册的定义。
 * @param {string} projectRoot 项目根。
 * @param {{ ensureError?: string, defaultDirectory?: string }} [options]
 */
function createToolHarness(projectRoot, options = {}) {
  const definitions = new Map()
  const ctx = {
    logger: { debug() {}, warn() {} },
    tools: {
      register(definition) {
        definitions.set(definition.name, definition)
        return () => {
          definitions.delete(definition.name)
        }
      },
    },
    workingDirectory: {
      defaultDirectory: options.defaultDirectory ?? projectRoot,
      async ensure() {
        if (options.ensureError !== undefined) throw new Error(options.ensureError)
        return projectRoot
      },
    },
  }
  const dispose = registerMemoryTools(ctx, resolveConfig({}))
  return { ctx, definitions, dispose }
}

const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal }

test('注册 4 个工具，注销后清空', async () => {
  await withTempProject(async (projectRoot) => {
    const harness = createToolHarness(projectRoot)
    assert.deepEqual([...harness.definitions.keys()].sort(), ['memory_delete', 'memory_list', 'memory_read', 'memory_write'])
    for (const definition of harness.definitions.values()) {
      assert.equal(typeof definition.description, 'string')
      assert.equal(definition.parameters.type, 'object')
      assert.equal(typeof definition.execute, 'function')
      assert.equal(typeof definition.output.render, 'function')
    }
    harness.dispose()
    assert.equal(harness.definitions.size, 0)
  })
})

test('memory_list：空目录返回空清单', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    const value = await definitions.get('memory_list').execute({}, exec)
    assert.equal(value.projectRoot, projectRoot)
    assert.deepEqual(value.files, [])
    const content = definitions.get('memory_list').output.render({}, value)
    assert.equal(content[0].type, 'text')
    assert.match(content[0].text, /No memory files yet/)
  })
})

test('memory_write → memory_read 往返一致', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    const write = definitions.get('memory_write')
    const read = definitions.get('memory_read')

    const created = await write.execute({ content: '# 主层\n\n- 硬规则：不写 TODO\n' }, exec)
    assert.equal(created.created, true)
    assert.equal(created.name, 'MEMORY.md')
    assert.equal(await readMemoryFile(projectRoot, 'MEMORY.md'), '# 主层\n\n- 硬规则：不写 TODO\n')
    assert.match(write.output.render({}, created)[0].text, /^Created /)

    const value = await read.execute({}, exec)
    assert.equal(value.name, 'MEMORY.md')
    assert.equal(value.content, '# 主层\n\n- 硬规则：不写 TODO\n')
    assert.match(read.output.render({}, value)[0].text, /硬规则/)
  })
})

test('memory_write：append 与分层文件', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    const write = definitions.get('memory_write')
    const list = definitions.get('memory_list')

    await write.execute({ name: 'feedback_analysis.md', content: '第一条', mode: 'append' }, exec)
    await write.execute({ name: 'feedback_analysis.md', content: '第二条', mode: 'append' }, exec)
    assert.equal(await readMemoryFile(projectRoot, 'feedback_analysis.md'), '第一条\n\n第二条')

    const value = await list.execute({}, exec)
    assert.deepEqual(value.files.map((file) => file.name), ['feedback_analysis.md'])
    assert.match(list.output.render({}, value)[0].text, /feedback_analysis\.md/)
  })
})

test('memory_read：缺失文件给出 NOT_FOUND', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    await assert.rejects(() => definitions.get('memory_read').execute({ name: 'none.md' }, exec), /NOT_FOUND/)
  })
})

test('memory_delete：分层可删，主层受保护', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    const del = definitions.get('memory_delete')
    await putMemoryFile(projectRoot, 'MEMORY.md', 'main')
    await putMemoryFile(projectRoot, 'gone.md', 'x')
    const value = await del.execute({ name: 'gone.md' }, exec)
    assert.match(value.path, /gone\.md$/)
    assert.match(del.output.render({}, value)[0].text, /^Deleted /)
    await assert.rejects(() => del.execute({ name: 'MEMORY.md' }, exec), /不能删除/)
  })
})

test('非法参数被拒绝', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    await assert.rejects(() => definitions.get('memory_write').execute({ content: 'x', name: '../a.md' }, exec), /INVALID_NAME/)
    await assert.rejects(() => definitions.get('memory_write').execute({}, exec), /content 必须是字符串/)
    await assert.rejects(() => definitions.get('memory_write').execute({ content: 'x', mode: 'appendAll' }, exec), /mode 只能是/)
    await assert.rejects(() => definitions.get('memory_read').execute({ name: 42 }, exec), /name 必须是字符串/)
    await assert.rejects(() => definitions.get('memory_delete').execute({}, exec), /name 必须是字符串/)
  })
})

test('没有 Agent 时退回默认工作目录', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    const value = await definitions.get('memory_list').execute({}, {})
    assert.equal(value.projectRoot, projectRoot)
  })
})

test('工作目录解析失败时抛出可读错误', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot, { ensureError: '目录已删除', defaultDirectory: '' })
    await assert.rejects(() => definitions.get('memory_list').execute({}, exec), /无法解析当前会话的工作目录/)
    const fallbackHarness = createToolHarness(projectRoot, { defaultDirectory: '' })
    await assert.rejects(() => fallbackHarness.definitions.get('memory_list').execute({}, {}), /无法确定项目目录/)
  })
})

test('写/删不安全并发，读/列安全', async () => {
  await withTempProject(async (projectRoot) => {
    const { definitions } = createToolHarness(projectRoot)
    assert.equal(definitions.get('memory_read').isConcurrencySafe(), true)
    assert.equal(definitions.get('memory_list').isConcurrencySafe(), true)
    assert.equal(definitions.get('memory_write').isConcurrencySafe(), false)
    assert.equal(definitions.get('memory_delete').isConcurrencySafe(), false)
  })
})
