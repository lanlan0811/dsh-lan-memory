// 纯 Markdown 解析器：CommonMark 常用子集，source(string) -> Block[]
// 不依赖 React / DOM / Node API；纯函数、无 I/O、无全局可变状态。
// 不解析原始 HTML（<div> 等一律按纯文本输出）。

const PUNCTUATION = new Set('!"#$%&\'()*+,-./:;<=>?@[\\]^_`{|}~')

const RE_ATX_HEADING = /^ {0,3}(#{1,6})(?:[ \t]+(.*?))?[ \t]*$/
const RE_FENCE_OPEN = /^ {0,3}(`{3,}|~{3,})(.*)$/
const RE_FENCE_CLOSE = /^ {0,3}(`{3,}|~{3,})[ \t]*$/
const RE_HR = /^ {0,3}([-*_])(?:[ \t]*\1){2,}[ \t]*$/
const RE_QUOTE = /^ {0,3}>/
const RE_LIST_ITEM = /^([ \t]*)([-+*]|\d{1,9}[.)])(?:([ \t]+)(.*))?$/
const RE_TASK = /^\[([ xX])\](?:[ \t]+|$)/
const RE_ALIGN_CELL = /^:?-+:?$/

// ---------- 通用小工具 ----------

function leadingSpaces(line) {
  let n = 0
  while (n < line.length && line[n] === ' ') n += 1
  return n
}

function isBlank(line) {
  return typeof line !== 'string' || line.trim() === ''
}

function stripIndent(line, count) {
  let i = 0
  while (i < count && line[i] === ' ') i += 1
  return line.slice(i)
}

// 行首 tab 展开成 4 空格制表位；行内 tab 原样保留（代码块内容不受影响）
function expandLeadingTabs(line) {
  if (typeof line !== 'string' || line.indexOf('\t') === -1) {
    return typeof line === 'string' ? line : ''
  }
  let out = ''
  let col = 0
  let i = 0
  while (i < line.length && (line[i] === ' ' || line[i] === '\t')) {
    if (line[i] === '\t') {
      const width = 4 - (col % 4)
      out += '    '.slice(0, width)
      col += width
    } else {
      out += ' '
      col += 1
    }
    i += 1
  }
  return out + line.slice(i)
}

function normalizeLines(source) {
  const text = source.replace(/\r\n?/g, '\n')
  const raw = text.split('\n')
  const lines = new Array(raw.length)
  for (let i = 0; i < raw.length; i += 1) lines[i] = expandLeadingTabs(raw[i])
  return lines
}

function isEscaped(source, index) {
  let count = 0
  let i = index - 1
  while (i >= 0 && source[i] === '\\') {
    count += 1
    i -= 1
  }
  return count % 2 === 1
}

function unescapeMarkdown(text) {
  return text.replace(/\\([!"#$%&'()*+,\-./:;<=>?@[\\\]^_`{|}~])/g, '$1')
}

// ---------- 块级识别 ----------

function matchFenceOpen(line) {
  const m = RE_FENCE_OPEN.exec(line)
  if (!m) return null
  return { char: m[1][0], length: m[1].length, info: m[2] || '' }
}

function matchHeading(line) {
  const m = RE_ATX_HEADING.exec(line)
  if (!m) return null
  // 去掉收尾的 #（要求 # 前有空白）
  const content = (m[2] || '').replace(/[ \t]+#+[ \t]*$/, '').trim()
  return { level: m[1].length, content }
}

function matchListItem(line) {
  const m = RE_LIST_ITEM.exec(line)
  if (!m) return null
  const indent = m[1].length
  if (indent > 3) return null
  const marker = m[2]
  const first = marker.charCodeAt(0)
  const ordered = first >= 48 && first <= 57
  const spacesAfter = m[3] === undefined ? 0 : m[3].length
  const gap = spacesAfter > 4 ? 1 : Math.max(1, spacesAfter)
  return {
    ordered,
    number: ordered ? parseInt(marker, 10) : null,
    indent,
    contentIndent: indent + marker.length + gap,
    // 容错对齐：嵌套内容按「标记行缩进 + 2」切，2/3/4 空格缩进都能嵌套
    sliceIndent: indent + 2,
    content: m[4] === undefined ? '' : m[4]
  }
}

function isBlockquoteLine(line) {
  return RE_QUOTE.test(line)
}

function stripQuoteMarker(line) {
  return line.replace(/^ {0,3}>[ \t]?/, '')
}

function splitRow(line) {
  const text = line.trim()
  const cells = []
  let start = 0
  let end = text.length
  if (text[0] === '|') start = 1
  if (end > start && text[end - 1] === '|' && !isEscaped(text, end - 1)) end -= 1
  let current = ''
  for (let i = start; i < end; i += 1) {
    const ch = text[i]
    if (ch === '\\' && text[i + 1] === '|') {
      current += '|'
      i += 1
      continue
    }
    if (ch === '|') {
      cells.push(current.trim())
      current = ''
      continue
    }
    current += ch
  }
  cells.push(current.trim())
  return cells
}

function parseAlignCell(cell) {
  const text = (cell || '').trim()
  if (!text) return null
  const left = text[0] === ':'
  const right = text[text.length - 1] === ':'
  if (left && right) return 'center'
  if (left) return 'left'
  if (right) return 'right'
  return null
}

function looksLikeTable(lines, index) {
  const header = lines[index]
  const delim = lines[index + 1]
  if (typeof header !== 'string' || typeof delim !== 'string') return false
  if (header.indexOf('|') === -1) return false
  const headerCells = splitRow(header)
  const delimCells = splitRow(delim)
  if (headerCells.length === 0 || delimCells.length !== headerCells.length) return false
  for (const cell of delimCells) {
    if (!RE_ALIGN_CELL.test(cell)) return false
  }
  return true
}

function startsBlock(lines, index) {
  const line = lines[index]
  if (isBlank(line)) return true
  if (matchFenceOpen(line)) return true
  if (matchHeading(line)) return true
  if (RE_HR.test(line)) return true
  if (isBlockquoteLine(line)) return true
  if (looksLikeTable(lines, index)) return true
  if (matchListItem(line)) return true
  return false
}

// ---------- 块级解析 ----------

function parseCodeBlock(lines, start, open) {
  const indent = leadingSpaces(lines[start])
  const body = []
  let i = start + 1
  while (i < lines.length) {
    const close = RE_FENCE_CLOSE.exec(lines[i])
    if (close && close[1][0] === open.char && close[1].length >= open.length) {
      i += 1
      break
    }
    body.push(stripIndent(lines[i], indent))
    i += 1
  }
  const info = open.info.trim()
  const lang = info === '' ? '' : info.split(/[ \t]+/)[0]
  return { block: { type: 'code', lang, text: body.join('\n') }, next: i }
}

function parseBlockquote(lines, start) {
  const inner = []
  let i = start
  let sawContent = false
  while (i < lines.length) {
    const line = lines[i]
    if (isBlockquoteLine(line)) {
      inner.push(stripQuoteMarker(line))
      sawContent = true
      i += 1
      continue
    }
    // 惰性续行：紧跟引用段落的普通文本行仍属于引用（CommonMark 行为）
    if (sawContent && !isBlank(line) && !startsBlock(lines, i) && !isBlank(inner[inner.length - 1])) {
      inner.push(line.trim())
      i += 1
      continue
    }
    break
  }
  return { block: { type: 'blockquote', blocks: parseBlocks(inner) }, next: i }
}

function parseTable(lines, start) {
  const headerCells = splitRow(lines[start])
  const delimCells = splitRow(lines[start + 1])
  const align = headerCells.map((_, index) => parseAlignCell(delimCells[index]))
  const head = headerCells.map((cell) => parseInline(cell))
  const rows = []
  let i = start + 2
  while (i < lines.length) {
    const line = lines[i]
    if (isBlank(line) || line.indexOf('|') === -1) break
    const cells = splitRow(line)
    const row = []
    for (let c = 0; c < align.length; c += 1) row.push(parseInline(cells[c] === undefined ? '' : cells[c]))
    rows.push(row)
    i += 1
  }
  return { block: { type: 'table', align, head, rows }, next: i }
}

function parseList(lines, start) {
  const first = matchListItem(lines[start])
  const items = []
  let i = start
  while (i < lines.length) {
    const marker = matchListItem(lines[i])
    if (!marker || marker.ordered !== first.ordered) break
    const itemLines = [marker.content]
    let j = i + 1
    let sawBlank = false
    while (j < lines.length) {
      const line = lines[j]
      if (isBlank(line)) {
        itemLines.push('')
        sawBlank = true
        j += 1
        continue
      }
      if (leadingSpaces(line) >= marker.sliceIndent) {
        itemLines.push(stripIndent(line, marker.sliceIndent))
        sawBlank = false
        j += 1
        continue
      }
      // 惰性续行：缩进不足但也不是新块的普通文本，接到本项段落
      if (!sawBlank && !startsBlock(lines, j)) {
        itemLines.push(line.trim())
        j += 1
        continue
      }
      break
    }
    while (itemLines.length > 0 && isBlank(itemLines[itemLines.length - 1])) itemLines.pop()
    let checked = null
    const task = RE_TASK.exec(itemLines.length > 0 ? itemLines[0] : '')
    if (task) {
      checked = task[1] !== ' '
      itemLines[0] = itemLines[0].slice(task[0].length)
    }
    items.push({ checked, blocks: parseBlocks(itemLines) })
    i = j
  }
  return {
    block: {
      type: 'list',
      ordered: first.ordered,
      start: first.ordered ? first.number : null,
      items
    },
    next: i
  }
}

function parseParagraph(lines, start) {
  const parts = []
  let i = start
  while (i < lines.length && !isBlank(lines[i])) {
    if (i > start && startsBlock(lines, i)) break
    parts.push(lines[i].trim())
    i += 1
  }
  return { block: { type: 'paragraph', inline: parseInline(parts.join('\n')) }, next: i }
}

function parseBlocks(lines) {
  const blocks = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (isBlank(line)) {
      i += 1
      continue
    }
    const fence = matchFenceOpen(line)
    if (fence) {
      const result = parseCodeBlock(lines, i, fence)
      blocks.push(result.block)
      i = result.next
      continue
    }
    const heading = matchHeading(line)
    if (heading) {
      blocks.push({ type: 'heading', level: heading.level, inline: parseInline(heading.content) })
      i += 1
      continue
    }
    if (RE_HR.test(line)) {
      blocks.push({ type: 'hr' })
      i += 1
      continue
    }
    if (isBlockquoteLine(line)) {
      const result = parseBlockquote(lines, i)
      blocks.push(result.block)
      i = result.next
      continue
    }
    if (looksLikeTable(lines, i)) {
      const result = parseTable(lines, i)
      blocks.push(result.block)
      i = result.next
      continue
    }
    if (matchListItem(line)) {
      const result = parseList(lines, i)
      blocks.push(result.block)
      i = result.next
      continue
    }
    const result = parseParagraph(lines, i)
    blocks.push(result.block)
    i = result.next > i ? result.next : i + 1
  }
  return blocks
}

// ---------- 行内解析 ----------

// 扫描预算：保证病态行（大量未闭合定界符）不会退化成二次方耗时。
// 预算只存在于单次 parseInline 的闭包上下文里，没有模块级可变状态。
function spendScan(context, amount) {
  if (!context) return true
  context.budget -= amount
  return context.budget > 0
}

function readCodeSpan(source, start, context) {
  let ticks = 0
  while (source[start + ticks] === '`') ticks += 1
  let i = start + ticks
  while (i < source.length) {
    const found = source.indexOf('`', i)
    if (found === -1) return null
    let run = 0
    while (source[found + run] === '`') run += 1
    if (!spendScan(context, found - i + run)) return null
    if (run === ticks) {
      let text = source.slice(start + ticks, found).replace(/\n/g, ' ')
      if (text.length >= 2 && text[0] === ' ' && text[text.length - 1] === ' ' && /[^ ]/.test(text)) {
        text = text.slice(1, -1)
      }
      return { text, next: found + ticks }
    }
    i = found + run
  }
  return null
}

function findClosing(source, from, delim, context) {
  let i = from
  while (i < source.length) {
    if (!spendScan(context, 1)) return -1
    const ch = source[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === '`') {
      const span = readCodeSpan(source, i, context)
      i = span ? span.next : i + 1
      continue
    }
    if (source.startsWith(delim, i)) {
      if (delim.length > 1) return i
      if (source[i - 1] !== delim && source[i + 1] !== delim) return i
      i += 1
      continue
    }
    i += 1
  }
  return -1
}

function findBracketClose(source, start, context) {
  let depth = 0
  let i = start
  while (i < source.length) {
    if (!spendScan(context, 1)) return -1
    const ch = source[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === '`') {
      const span = readCodeSpan(source, i, context)
      i = span ? span.next : i + 1
      continue
    }
    if (ch === '[') {
      depth += 1
    } else if (ch === ']') {
      depth -= 1
      if (depth === 0) return i
    }
    i += 1
  }
  return -1
}

function findParenClose(source, start, context) {
  let depth = 0
  let i = start
  while (i < source.length) {
    if (!spendScan(context, 1)) return -1
    const ch = source[i]
    if (ch === '\\') {
      i += 2
      continue
    }
    if (ch === '(') {
      depth += 1
    } else if (ch === ')') {
      depth -= 1
      if (depth === 0) return i
    }
    i += 1
  }
  return -1
}

function inlineToPlain(nodes) {
  let out = ''
  if (!Array.isArray(nodes)) return out
  for (const node of nodes) {
    if (!node || typeof node !== 'object') continue
    if (node.type === 'text' || node.type === 'code' || node.type === 'link') {
      if (typeof node.text === 'string') out += node.text
    } else if (Array.isArray(node.children)) {
      out += inlineToPlain(node.children)
    }
  }
  return out
}

function readLink(source, start, context) {
  const close = findBracketClose(source, start, context)
  if (close === -1 || source[close + 1] !== '(') return null
  const end = findParenClose(source, close + 1, context)
  if (end === -1) return null
  const label = source.slice(start + 1, close)
  let href = source.slice(close + 2, end).trim()
  const titled = /^(\S+)[ \t]+(?:"[^"]*"|'[^']*'|\([^)]*\))$/.exec(href)
  if (titled) href = titled[1]
  const text = inlineToPlain(parseInline(label, context))
  return {
    node: { type: 'link', href: unescapeMarkdown(href), text },
    next: end + 1
  }
}

// ![alt](x) 不做图片处理：整段按字面文本输出
function readImageLiteral(source, start, context) {
  const close = findBracketClose(source, start + 1, context)
  if (close === -1 || source[close + 1] !== '(') return null
  const end = findParenClose(source, close + 1, context)
  if (end === -1) return null
  return { text: source.slice(start, end + 1), next: end + 1 }
}

function parseInline(source, context) {
  const text = typeof source === 'string' ? source : ''
  const ctx = context || { budget: 10000 + text.length * 40 }
  const nodes = []
  let suppressMerge = false

  const addText = (value) => {
    if (value === '' || value === undefined || value === null) return
    const last = nodes[nodes.length - 1]
    if (!suppressMerge && last && last.type === 'text') {
      last.text += value
      return
    }
    nodes.push({ type: 'text', text: value })
    suppressMerge = false
  }

  const addNode = (node) => {
    nodes.push(node)
    suppressMerge = false
  }

  let i = 0
  while (i < text.length) {
    const ch = text[i]

    if (ch === '\\') {
      const next = text[i + 1]
      if (next !== undefined && PUNCTUATION.has(next)) {
        addText(next)
        i += 2
        continue
      }
      addText('\\')
      i += 1
      continue
    }

    if (ch === '\n') {
      // 软换行 -> 单个空格文本节点（不参与合并，保持独立节点）
      nodes.push({ type: 'text', text: ' ' })
      suppressMerge = true
      i += 1
      continue
    }

    if (ch === '`') {
      const span = readCodeSpan(text, i, ctx)
      if (span) {
        addNode({ type: 'code', text: span.text })
        i = span.next
        continue
      }
      let run = 0
      while (text[i + run] === '`') run += 1
      addText(text.slice(i, i + run))
      i += run
      continue
    }

    if (ch === '!' && text[i + 1] === '[') {
      const image = readImageLiteral(text, i, ctx)
      if (image) {
        addText(image.text)
        i = image.next
        continue
      }
      addText('!')
      i += 1
      continue
    }

    if (ch === '[') {
      const link = readLink(text, i, ctx)
      if (link) {
        addNode(link.node)
        i = link.next
        continue
      }
      addText('[')
      i += 1
      continue
    }

    if (ch === '~' && text[i + 1] === '~') {
      const close = findClosing(text, i + 2, '~~', ctx)
      if (close > i + 2) {
        addNode({ type: 'del', children: parseInline(text.slice(i + 2, close), ctx) })
        i = close + 2
        continue
      }
      addText('~~')
      i += 2
      continue
    }

    if (ch === '*' || ch === '_') {
      const pair = ch + ch
      if (text.startsWith(pair, i)) {
        const close = findClosing(text, i + 2, pair, ctx)
        if (close > i + 2) {
          addNode({ type: 'strong', children: parseInline(text.slice(i + 2, close), ctx) })
          i = close + 2
          continue
        }
      }
      const close = findClosing(text, i + 1, ch, ctx)
      if (close > i + 1) {
        addNode({ type: 'em', children: parseInline(text.slice(i + 1, close), ctx) })
        i = close + 1
        continue
      }
      addText(ch)
      i += 1
      continue
    }

    addText(ch)
    i += 1
  }

  return nodes
}

// ---------- 对外入口 ----------

function emptyParagraph(text) {
  return text ? [{ type: 'paragraph', inline: [{ type: 'text', text }] }] : []
}

export function parseMarkdown(source) {
  let text = ''
  try {
    text = source === null || source === undefined ? '' : String(source)
  } catch {
    text = ''
  }
  try {
    return parseBlocks(normalizeLines(text))
  } catch {
    // 兜底：任何意外输入都不抛错
    return emptyParagraph(text)
  }
}
