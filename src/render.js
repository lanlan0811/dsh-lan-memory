/**
 * 把主层记忆与分层清单渲染成 system-prompt 段文本。
 *
 * 纯函数、无 I/O，便于单测；读取与缓存放在 `prompt.js`。
 */

const KB = 1024
const MB = KB * 1024

/**
 * 人类可读的字节数（B / KB / MB）。
 * @param {number} bytes 字节数。
 * @returns {string}
 */
export function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < KB) return `${Math.round(bytes)} B`
  if (bytes < MB) {
    const value = bytes / KB
    return `${value < 10 ? value.toFixed(1) : Math.round(value)} KB`
  }
  const value = bytes / MB
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} MB`
}

/**
 * 按 UTF-8 字节数截断文本，不会切坏多字节字符。
 * @param {string} text 原文。
 * @param {number} maxBytes 字节上限（<=0 表示全部截掉）。
 * @returns {{ text: string, truncated: boolean, omittedBytes: number }}
 */
export function truncateUtf8(text, maxBytes) {
  if (typeof text !== 'string' || text.length === 0) return { text: '', truncated: false, omittedBytes: 0 }
  const total = Buffer.byteLength(text, 'utf8')
  if (!Number.isFinite(maxBytes) || maxBytes <= 0) {
    return { text: '', truncated: total > 0, omittedBytes: total }
  }
  if (total <= maxBytes) return { text, truncated: false, omittedBytes: 0 }
  let used = 0
  let end = 0
  for (const char of text) {
    const size = Buffer.byteLength(char, 'utf8')
    if (used + size > maxBytes) break
    used += size
    end += char.length
  }
  return { text: text.slice(0, end), truncated: true, omittedBytes: total - used }
}

/**
 * 生成注入用的记忆段。
 * @param {{
 *   main?: { content: string, truncated?: boolean, omittedBytes?: number } | null,
 *   files?: Array<{ name: string, bytes: number }>,
 *   layeredTruncated?: boolean,
 * }} input 主层内容与分层清单（均不含 MEMORY.md）。
 * @returns {string} 无记忆时返回空串。
 */
export function renderMemorySection(input = {}) {
  const main = input.main ?? null
  const files = Array.isArray(input.files) ? input.files : []
  if (main === null && files.length === 0) return ''
  const lines = [
    '# Project memory (.dsh/memory)',
    '',
    'Long-lived project instructions maintained by the user. Follow them unless the current request explicitly says otherwise.',
    '',
  ]
  if (main !== null) {
    lines.push('## MEMORY.md', '', main.content.trimEnd(), '')
    if (main.truncated) {
      lines.push(`[truncated: ${formatBytes(main.omittedBytes ?? 0)} omitted from MEMORY.md]`, '')
    }
  } else {
    lines.push('(MEMORY.md is not present yet.)', '')
  }
  if (files.length > 0) {
    lines.push(
      '## Layered memory (.dsh/memory/*.md)',
      '',
      'Topic detail files. Read one with memory_read(name) when it is relevant; the rules above already apply.',
      '',
    )
    for (const file of files) lines.push(`- ${file.name} (${formatBytes(file.bytes)})`)
    if (input.layeredTruncated) lines.push('- … more files not listed')
    lines.push('')
  }
  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trimEnd()
}
