// Markdown 渲染层（React）。
// 说明：这里显式使用 React.createElement 而不是 JSX 语法，避免依赖宿主打包器的
// JSX runtime 配置（classic / automatic 两种 esbuild 配置下都能工作）。
// 安全约束：绝不使用 dangerouslySetInnerHTML，所有文本都走 React 文本节点。

import * as React from 'react'
import { parseMarkdown } from './markdown.js'

const h = React.createElement
const SAFE_HREF = /^https?:\/\//i

function isSafeHref(href) {
  if (typeof href !== 'string') return false
  return SAFE_HREF.test(href.trim())
}

function inlineString(value) {
  return typeof value === 'string' ? value : ''
}

function renderLink(node, key, onOpenLink) {
  const href = inlineString(node.href)
  const label = inlineString(node.text) || href
  if (!isSafeHref(href)) {
    // 非 http(s)：只输出纯文本，绝不把原始值放进 href 属性
    return h(React.Fragment, { key }, label, ` (${href})`)
  }
  const props = { key, href, target: '_blank', rel: 'noopener noreferrer' }
  if (typeof onOpenLink === 'function') {
    props.onClick = (event) => {
      if (event && typeof event.preventDefault === 'function') event.preventDefault()
      onOpenLink(href)
    }
  }
  return h('a', props, label)
}

export function renderInline(inline, onOpenLink) {
  if (!Array.isArray(inline)) return []
  const out = []
  for (let index = 0; index < inline.length; index += 1) {
    const node = inline[index]
    if (!node || typeof node !== 'object') continue
    const key = `i${index}`
    switch (node.type) {
      case 'text':
        out.push(node.text)
        break
      case 'code':
        out.push(h('code', { key, className: 'dshm-md-code-inline' }, node.text))
        break
      case 'strong':
        out.push(h('strong', { key }, renderInline(node.children, onOpenLink)))
        break
      case 'em':
        out.push(h('em', { key }, renderInline(node.children, onOpenLink)))
        break
      case 'del':
        out.push(h('del', { key }, renderInline(node.children, onOpenLink)))
        break
      case 'link':
        out.push(renderLink(node, key, onOpenLink))
        break
      default:
        break
    }
  }
  return out
}

function renderCodeBlock(block, key) {
  const lang = inlineString(block.lang)
  const text = inlineString(block.text)
  const code = h('code', { className: 'dshm-md-code', 'data-lang': lang === '' ? undefined : lang }, text)
  const pre = h('pre', { key: 'pre', className: 'dshm-md-pre' }, code)
  if (lang === '') return h('pre', { key, className: 'dshm-md-pre' }, code)
  return h(
    React.Fragment,
    { key },
    h('div', { className: 'dshm-md-lang' }, lang),
    pre
  )
}

function renderTable(block, key, onOpenLink) {
  const align = Array.isArray(block.align) ? block.align : []
  const head = Array.isArray(block.head) ? block.head : []
  const rows = Array.isArray(block.rows) ? block.rows : []
  const cellStyle = (index) => {
    const value = align[index]
    if (value === 'left' || value === 'center' || value === 'right') return { textAlign: value }
    return undefined
  }
  const headRow = h(
    'tr',
    { key: 'head-row' },
    head.map((cell, index) => h('th', { key: `h${index}`, style: cellStyle(index) }, renderInline(cell, onOpenLink)))
  )
  const bodyRows = rows.map((row, rowIndex) => {
    const cells = Array.isArray(row) ? row : []
    return h(
      'tr',
      { key: `r${rowIndex}` },
      cells.map((cell, cellIndex) => h('td', { key: `c${cellIndex}`, style: cellStyle(cellIndex) }, renderInline(cell, onOpenLink)))
    )
  })
  const table = h(
    'table',
    { className: 'dshm-md-table' },
    head.length > 0 ? h('thead', { key: 'thead' }, headRow) : null,
    h('tbody', { key: 'tbody' }, bodyRows)
  )
  return h('div', { key, className: 'dshm-md-table-wrap' }, table)
}

function renderTaskBox(checked) {
  return h('input', {
    key: 'task',
    type: 'checkbox',
    className: 'dshm-md-task',
    checked,
    readOnly: true,
    disabled: true
  })
}

function renderListItem(item, index, onOpenLink) {
  const key = `li${index}`
  const blocks = item && Array.isArray(item.blocks) ? item.blocks : []
  const checked = item ? item.checked : null
  if (checked !== true && checked !== false) {
    return h('li', { key, className: 'dshm-md-li' }, renderBlocks(blocks, onOpenLink))
  }
  const first = blocks[0]
  if (first && first.type === 'paragraph') {
    // 任务项：复选框放进第一段里，避免块级 <p> 把勾选框挤到单独一行
    return h(
      'li',
      { key, className: 'dshm-md-li' },
      h(
        'p',
        { key: 'p0', className: 'dshm-md-p' },
        renderTaskBox(checked),
        renderInline(first.inline, onOpenLink)
      ),
      renderBlocks(blocks.slice(1), onOpenLink)
    )
  }
  return h('li', { key, className: 'dshm-md-li' }, renderTaskBox(checked), renderBlocks(blocks, onOpenLink))
}

function renderList(block, key, onOpenLink) {
  const ordered = block.ordered === true
  const items = Array.isArray(block.items) ? block.items : []
  const props = { key, className: ordered ? 'dshm-md-ol' : 'dshm-md-ul' }
  if (ordered && typeof block.start === 'number' && block.start !== 1) props.start = block.start
  const children = items.map((item, index) => renderListItem(item, index, onOpenLink))
  return h(ordered ? 'ol' : 'ul', props, children)
}

function renderBlock(block, index, onOpenLink) {
  if (!block || typeof block !== 'object') return null
  const key = `b${index}`
  switch (block.type) {
    case 'heading': {
      const raw = typeof block.level === 'number' ? block.level : 1
      const level = Math.min(6, Math.max(1, raw))
      return h(`h${level}`, { key, className: `dshm-md-h dshm-md-h${level}` }, renderInline(block.inline, onOpenLink))
    }
    case 'paragraph':
      return h('p', { key, className: 'dshm-md-p' }, renderInline(block.inline, onOpenLink))
    case 'list':
      return renderList(block, key, onOpenLink)
    case 'blockquote':
      return h('blockquote', { key, className: 'dshm-md-quote' }, renderBlocks(block.blocks, onOpenLink))
    case 'code':
      return renderCodeBlock(block, key)
    case 'hr':
      return h('hr', { key, className: 'dshm-md-hr' })
    case 'table':
      return renderTable(block, key, onOpenLink)
    default:
      return null
  }
}

export function renderBlocks(blocks, onOpenLink) {
  if (!Array.isArray(blocks)) return []
  return blocks.map((block, index) => renderBlock(block, index, onOpenLink))
}

export function Markdown({ text, onOpenLink } = {}) {
  const source = typeof text === 'string' ? text : ''
  // 解析是纯函数，按 text 记忆化即可
  const blocks = React.useMemo(() => parseMarkdown(source), [source])
  return h('div', { className: 'dshm-md' }, renderBlocks(blocks, onOpenLink))
}

export default Markdown
