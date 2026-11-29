import assert from 'node:assert/strict'
import test from 'node:test'
import { formatBytes, renderMemorySection, truncateUtf8 } from '../src/render.js'

test('formatBytes 覆盖 B/KB/MB 与非法值', () => {
  assert.equal(formatBytes(0), '0 B')
  assert.equal(formatBytes(999), '999 B')
  assert.equal(formatBytes(1024), '1.0 KB')
  assert.equal(formatBytes(1536), '1.5 KB')
  assert.equal(formatBytes(1024 * 40), '40 KB')
  assert.equal(formatBytes(1024 * 1024), '1.0 MB')
  assert.equal(formatBytes(-1), '0 B')
  assert.equal(formatBytes(Number.NaN), '0 B')
})

test('truncateUtf8 不切坏多字节字符', () => {
  assert.deepEqual(truncateUtf8('abc', 10), { text: 'abc', truncated: false, omittedBytes: 0 })
  const cut = truncateUtf8('你好世界', 4)
  assert.equal(cut.text, '你')
  assert.equal(cut.truncated, true)
  assert.equal(cut.omittedBytes, 9)
  assert.deepEqual(truncateUtf8('', 10), { text: '', truncated: false, omittedBytes: 0 })
  assert.deepEqual(truncateUtf8('abc', 0), { text: '', truncated: true, omittedBytes: 3 })
})

test('无记忆时段文本为空串', () => {
  assert.equal(renderMemorySection({}), '')
  assert.equal(renderMemorySection({ main: null, files: [] }), '')
})

test('只有主层时包含标题、正文与使用说明', () => {
  const text = renderMemorySection({ main: { content: '# 规则\n\n- 不要写 TODO' } })
  assert.match(text, /^# Project memory \(\.dsh\/memory\)/)
  assert.match(text, /MEMORY\.md/)
  assert.match(text, /不要写 TODO/)
  assert.match(text, /Follow them unless the current request explicitly says otherwise/)
  assert.doesNotMatch(text, /Layered memory/)
})

test('只有分层记忆时提示主层缺失并列出文件', () => {
  const text = renderMemorySection({ files: [{ name: 'a.md', bytes: 2048 }] })
  assert.match(text, /MEMORY\.md is not present yet/)
  assert.match(text, /Layered memory/)
  assert.match(text, /- a\.md \(2\.0 KB\)/)
})

test('主层被截断时给出省略提示', () => {
  const text = renderMemorySection({
    main: { content: 'x'.repeat(100), truncated: true, omittedBytes: 4096 },
    files: [{ name: 'b.md', bytes: 12 }],
  })
  assert.match(text, /\[truncated: 4\.0 KB omitted from MEMORY\.md\]/)
  assert.match(text, /- b\.md \(12 B\)/)
})

test('分层清单被截断时给出附加提示', () => {
  const text = renderMemorySection({ files: [{ name: 'a.md', bytes: 1 }], layeredTruncated: true })
  assert.match(text, /… more files not listed/)
})

test('压缩多余空行且不以空行结尾', () => {
  const text = renderMemorySection({ main: { content: 'a\n\n\n\nb' } })
  assert.doesNotMatch(text, /\n{3,}/)
  assert.equal(text, text.trimEnd())
})
