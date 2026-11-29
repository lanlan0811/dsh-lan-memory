// Markdown 解析器单元测试：只依赖纯解析器，不依赖 React。
import test from 'node:test'
import assert from 'node:assert/strict'
import { parseMarkdown } from '../client/src/markdown.js'

function textOf(inline) {
  if (!Array.isArray(inline)) return ''
  let out = ''
  for (const node of inline) {
    if (!node || typeof node !== 'object') continue
    if (node.type === 'text' || node.type === 'code' || node.type === 'link') out += node.text
    else if (Array.isArray(node.children)) out += textOf(node.children)
  }
  return out
}

function blockText(block) {
  if (!block || typeof block !== 'object') return ''
  if (block.type === 'paragraph' || block.type === 'heading') return textOf(block.inline)
  if (block.type === 'code') return block.text
  return ''
}

test('空串与全空白输入返回 []', () => {
  assert.deepEqual(parseMarkdown(''), [])
  assert.deepEqual(parseMarkdown('   \n\n \t \n'), [])
  assert.deepEqual(parseMarkdown('\r\n'), [])
})

test('标题层级 1..6、行内内容与收尾 #', () => {
  for (let level = 1; level <= 6; level += 1) {
    const blocks = parseMarkdown(`${'#'.repeat(level)} Title ${level}`)
    assert.equal(blocks.length, 1)
    assert.equal(blocks[0].type, 'heading')
    assert.equal(blocks[0].level, level)
    assert.deepEqual(blocks[0].inline, [{ type: 'text', text: `Title ${level}` }])
  }
  const closing = parseMarkdown('## Foo ##')
  assert.equal(closing[0].type, 'heading')
  assert.equal(blockText(closing[0]), 'Foo')
  // 7 个 # 不是标题
  assert.equal(parseMarkdown('####### x')[0].type, 'paragraph')
  // # 后没有空格不是标题
  assert.equal(parseMarkdown('#Hash')[0].type, 'paragraph')
})

test('段落软换行合并为一个空格文本节点', () => {
  const blocks = parseMarkdown('a\nb\nc')
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].type, 'paragraph')
  assert.deepEqual(blocks[0].inline, [
    { type: 'text', text: 'a' },
    { type: 'text', text: ' ' },
    { type: 'text', text: 'b' },
    { type: 'text', text: ' ' },
    { type: 'text', text: 'c' }
  ])
})

test('段落遇到块级语法即结束', () => {
  const blocks = parseMarkdown('para\n# heading')
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0].type, 'paragraph')
  assert.equal(blocks[1].type, 'heading')
  const withList = parseMarkdown('para\n- item')
  assert.equal(withList.length, 2)
  assert.equal(withList[1].type, 'list')
})

test('嵌套无序列表（2 空格缩进）', () => {
  const blocks = parseMarkdown('- a\n  - b\n    - c\n')
  assert.equal(blocks.length, 1)
  const list = blocks[0]
  assert.equal(list.type, 'list')
  assert.equal(list.ordered, false)
  assert.equal(list.start, null)
  assert.equal(list.items.length, 1)

  const itemBlocks = list.items[0].blocks
  assert.equal(itemBlocks[0].type, 'paragraph')
  assert.equal(blockText(itemBlocks[0]), 'a')
  assert.equal(itemBlocks[1].type, 'list')
  assert.equal(blockText(itemBlocks[1].items[0].blocks[0]), 'b')
  const deepest = itemBlocks[1].items[0].blocks[1]
  assert.equal(deepest.type, 'list')
  assert.equal(blockText(deepest.items[0].blocks[0]), 'c')
})

test('嵌套无序列表（4 空格缩进）与同级多项', () => {
  const blocks = parseMarkdown('- a\n    - b\n    - c\n- d\n')
  const list = blocks[0]
  assert.equal(list.type, 'list')
  assert.equal(list.items.length, 2)
  assert.equal(blockText(list.items[0].blocks[0]), 'a')
  const nested = list.items[0].blocks[1]
  assert.equal(nested.type, 'list')
  assert.equal(nested.items.length, 2)
  assert.equal(blockText(nested.items[0].blocks[0]), 'b')
  assert.equal(blockText(nested.items[1].blocks[0]), 'c')
  assert.equal(blockText(list.items[1].blocks[0]), 'd')
})

test('有序列表 start 与列表嵌套', () => {
  const blocks = parseMarkdown('3. three\n4. four\n')
  const list = blocks[0]
  assert.equal(list.type, 'list')
  assert.equal(list.ordered, true)
  assert.equal(list.start, 3)
  assert.equal(list.items.length, 2)
  assert.equal(blockText(list.items[0].blocks[0]), 'three')
  assert.equal(blockText(list.items[1].blocks[0]), 'four')

  const mixed = parseMarkdown('- a\n  1. b\n  2. c\n')
  const outer = mixed[0]
  assert.equal(outer.type, 'list')
  assert.equal(outer.ordered, false)
  const inner = outer.items[0].blocks[1]
  assert.equal(inner.type, 'list')
  assert.equal(inner.ordered, true)
  assert.equal(inner.start, 1)
  assert.equal(inner.items.length, 2)
  assert.equal(blockText(inner.items[0].blocks[0]), 'b')
})

test('列表项内部的代码块与引用', () => {
  const blocks = parseMarkdown('- item\n  ```js\n  const x = 1\n  ```\n')
  const item = blocks[0].items[0]
  assert.equal(item.blocks[0].type, 'paragraph')
  const code = item.blocks[1]
  assert.equal(code.type, 'code')
  assert.equal(code.lang, 'js')
  assert.equal(code.text, 'const x = 1')

  const quoted = parseMarkdown('- item\n  > note\n')
  const quote = quoted[0].items[0].blocks[1]
  assert.equal(quote.type, 'blockquote')
  assert.equal(blockText(quote.blocks[0]), 'note')
})

test('任务列表三种状态', () => {
  const blocks = parseMarkdown('- [ ] todo\n- [x] done\n- [X] upper\n- plain\n')
  const items = blocks[0].items
  assert.equal(items.length, 4)
  assert.equal(items[0].checked, false)
  assert.equal(items[1].checked, true)
  assert.equal(items[2].checked, true)
  assert.equal(items[3].checked, null)
  assert.equal(blockText(items[0].blocks[0]), 'todo')
  assert.equal(blockText(items[1].blocks[0]), 'done')

  // 只有复选框没有正文
  const empty = parseMarkdown('- [ ]\n- [x]\n')
  assert.equal(empty[0].items[0].checked, false)
  assert.equal(empty[0].items[0].blocks.length, 0)
  assert.equal(empty[0].items[1].checked, true)
})

test('围栏代码块：语言、内容、未闭合、~~~ 与四反引号', () => {
  const js = parseMarkdown('```js\nconst x = 1\n```')
  assert.equal(js.length, 1)
  assert.deepEqual(js[0], { type: 'code', lang: 'js', text: 'const x = 1' })

  const tilde = parseMarkdown('~~~python\nprint(1)\n~~~')
  assert.deepEqual(tilde[0], { type: 'code', lang: 'python', text: 'print(1)' })

  const unclosed = parseMarkdown('```js\nconst a = 1\nstill code')
  assert.equal(unclosed[0].type, 'code')
  assert.equal(unclosed[0].lang, 'js')
  assert.equal(unclosed[0].text, 'const a = 1\nstill code')

  const nested = parseMarkdown('````md\n```js\nx\n```\n````')
  assert.deepEqual(nested[0], { type: 'code', lang: 'md', text: '```js\nx\n```' })

  const empty = parseMarkdown('```\n```')
  assert.deepEqual(empty[0], { type: 'code', lang: '', text: '' })

  const indented = parseMarkdown('```\n  two spaces\n\ttab\n```')
  // 行首 tab 会被展开成 4 空格（缩进归一化，见已知边界）；行内 tab 原样保留
  assert.equal(indented[0].text, '  two spaces\n    tab')
  const innerTab = parseMarkdown('```\na\tb\n```')
  assert.equal(innerTab[0].text, 'a\tb')
})

test('引用（含嵌套引用与内部块级结构）', () => {
  const blocks = parseMarkdown('> a\n> > b\n')
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].type, 'blockquote')
  assert.equal(blockText(blocks[0].blocks[0]), 'a')
  const inner = blocks[0].blocks[1]
  assert.equal(inner.type, 'blockquote')
  assert.equal(blockText(inner.blocks[0]), 'b')

  const rich = parseMarkdown('> # title\n> - item\n')
  assert.equal(rich[0].blocks[0].type, 'heading')
  assert.equal(rich[0].blocks[1].type, 'list')
})

test('管道表格：对齐、无首尾竖线与行内解析', () => {
  const blocks = parseMarkdown('| Name | Age | Note |\n|:---|:---:|---:|\n| a | **20** | ok |\n')
  const table = blocks[0]
  assert.equal(table.type, 'table')
  assert.deepEqual(table.align, ['left', 'center', 'right'])
  assert.equal(table.head.length, 3)
  assert.deepEqual(table.head[0], [{ type: 'text', text: 'Name' }])
  assert.equal(table.rows.length, 1)
  assert.equal(table.rows[0].length, 3)
  assert.equal(table.rows[0][1][0].type, 'strong')

  const bare = parseMarkdown('a | b\n--- | ---\n1 | 2\n')
  assert.equal(bare[0].type, 'table')
  assert.deepEqual(bare[0].align, [null, null])
  assert.equal(bare[0].rows.length, 1)
})

test('表格行不齐不抛错：补齐与截断到表头列数', () => {
  const blocks = parseMarkdown('| a | b | c |\n|---|---|---|\n| 1 |\n| 1 | 2 | 3 | 4 |\n')
  const table = blocks[0]
  assert.equal(table.type, 'table')
  assert.equal(table.rows.length, 2)
  assert.equal(table.rows[0].length, 3)
  assert.equal(table.rows[0][1].length, 0)
  assert.equal(table.rows[1].length, 3)
  assert.deepEqual(table.rows[1][2], [{ type: 'text', text: '3' }])
})

test('分隔线 --- / *** / ___ 与 - - -', () => {
  const blocks = parseMarkdown('---\n\n***\n\n___\n\n- - -\n\n *** ')
  assert.equal(blocks.length, 5)
  for (const block of blocks) assert.deepEqual(block, { type: 'hr' })
  // 只有两个短横线不是分隔线
  assert.equal(parseMarkdown('--')[0].type, 'paragraph')
})

test('行内 strong / em / del / code', () => {
  const blocks = parseMarkdown('**b** *i* ~~d~~ `c`')
  assert.deepEqual(blocks[0].inline, [
    { type: 'strong', children: [{ type: 'text', text: 'b' }] },
    { type: 'text', text: ' ' },
    { type: 'em', children: [{ type: 'text', text: 'i' }] },
    { type: 'text', text: ' ' },
    { type: 'del', children: [{ type: 'text', text: 'd' }] },
    { type: 'text', text: ' ' },
    { type: 'code', text: 'c' }
  ])

  const nested = parseMarkdown('**bold *em* inside**')
  assert.equal(nested[0].inline[0].type, 'strong')
  const kinds = nested[0].inline[0].children.map((node) => node.type)
  assert.deepEqual(kinds, ['text', 'em', 'text'])

  const ticks = parseMarkdown('``a`b``')
  assert.deepEqual(ticks[0].inline, [{ type: 'code', text: 'a`b' }])

  // 未闭合定界符保持字面文本
  assert.deepEqual(parseMarkdown('**x')[0].inline, [{ type: 'text', text: '**x' }])
  assert.deepEqual(parseMarkdown('a *b')[0].inline, [{ type: 'text', text: 'a *b' }])
})

test('链接：href 原样保留', () => {
  const blocks = parseMarkdown('[x](https://e.com/a) and [y](./local.md)')
  assert.deepEqual(blocks[0].inline, [
    { type: 'link', href: 'https://e.com/a', text: 'x' },
    { type: 'text', text: ' and ' },
    { type: 'link', href: './local.md', text: 'y' }
  ])
  // 非 http(s) 协议同样原样保留，安全判断留给渲染层
  const unsafe = parseMarkdown('[z](javascript:alert(1))')
  assert.equal(unsafe[0].inline[0].href, 'javascript:alert(1)')
  // 带 title 的链接只取 href
  const titled = parseMarkdown('[t](https://e.com/t "标题")')
  assert.equal(titled[0].inline[0].href, 'https://e.com/t')
})

test('反斜杠转义按字面输出', () => {
  const blocks = parseMarkdown('\\*a\\* \\`b\\` \\[c\\] \\\\')
  assert.deepEqual(blocks[0].inline, [{ type: 'text', text: '*a* `b` [c] \\' }])
})

test('原始 HTML 当纯文本', () => {
  const blocks = parseMarkdown('<div class="x">hi</div>')
  assert.equal(blocks[0].type, 'paragraph')
  assert.deepEqual(blocks[0].inline, [{ type: 'text', text: '<div class="x">hi</div>' }])
  const inlineHtml = parseMarkdown('a <b>bold</b> c')
  assert.equal(textOf(inlineHtml[0].inline), 'a <b>bold</b> c')
})

test('图片语法不特殊处理，按普通文本输出', () => {
  const blocks = parseMarkdown('![alt](x.png)')
  assert.equal(blocks[0].type, 'paragraph')
  assert.equal(blocks[0].inline.length, 1)
  assert.equal(blocks[0].inline[0].type, 'text')
  assert.equal(blocks[0].inline[0].text, '![alt](x.png)')
})

test('CRLF 换行与 CR 归一化', () => {
  const blocks = parseMarkdown('# H\r\n\r\n- a\r\n- b\r\n')
  assert.equal(blocks.length, 2)
  assert.equal(blocks[0].type, 'heading')
  assert.equal(blocks[1].type, 'list')
  assert.equal(blocks[1].items.length, 2)
  assert.deepEqual(parseMarkdown('a\r\nb')[0].inline, [
    { type: 'text', text: 'a' },
    { type: 'text', text: ' ' },
    { type: 'text', text: 'b' }
  ])
})

test('超长行不抛错', () => {
  const long = 'word '.repeat(20000)
  const blocks = parseMarkdown(long)
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].type, 'paragraph')
  assert.equal(textOf(blocks[0].inline), long.trim())
})

test('异常/病态输入一律不抛错', () => {
  const samples = [
    '```js\nunclosed fence',
    '~~~\r\nunclosed tilde',
    '[not a link]',
    '[[[[[[',
    '](/)',
    '"'.repeat(2000),
    '*'.repeat(5000),
    '['.repeat(5000),
    '`'.repeat(5000),
    '|'.repeat(5000),
    '| a |\n|---|',
    '\u0000\u0001\u001f',
    '> '.repeat(400) + 'x',
    '- '.repeat(400) + 'x',
    Array.from({ length: 200 }, (_, i) => `${'  '.repeat(i)}- item ${i}`).join('\n'),
    '   ' + '\t'.repeat(50) + 'tab',
    null,
    undefined,
    42
  ]
  for (const sample of samples) {
    assert.doesNotThrow(() => parseMarkdown(sample))
    assert.ok(Array.isArray(parseMarkdown(sample)))
  }
})

test('解析器是纯函数：重复解析结果一致且不共享可变状态', () => {
  const source = '# T\n\n- a\n  - b\n\n| x | y |\n|---|---|\n| 1 | 2 |\n'
  const first = parseMarkdown(source)
  parseMarkdown('other **doc** \n\n- unrelated')
  const second = parseMarkdown(source)
  assert.deepEqual(first, second)
  assert.notEqual(first, second)
  // 修改返回值不会影响下一次解析
  first[0].level = 6
  assert.equal(parseMarkdown(source)[0].level, 1)
})
