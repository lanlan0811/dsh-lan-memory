/**
 * 客户端侧的草稿镜像：面板切换（槽位卸载/重挂）时保留未保存的编辑。
 *
 * 键 = `${projectRoot}\u0000${name}`；实体 = `{ content, baseContent, version }`。
 * 只有面板自己读写，用 useSyncExternalStore 订阅一个递增版本号即可。
 */

/** @type {Map<string, { content: string, baseContent: string, version: string }>} */
const drafts = new Map()

/** @type {Set<() => void>} */
const listeners = new Set()

let revision = 0

/**
 * 草稿键。
 * @param {string | null | undefined} projectRoot 项目根。
 * @param {string} name 文件名。
 * @returns {string}
 */
export function draftKey(projectRoot, name) {
  return `${projectRoot ?? ''}\u0000${name}`
}

/**
 * 读取一个草稿。
 * @param {string} key 草稿键。
 * @returns {{ content: string, baseContent: string, version: string } | undefined}
 */
export function getDraft(key) {
  return drafts.get(key)
}

/**
 * 写入（或删除）一个草稿并通知订阅者。
 * @param {string} key 草稿键。
 * @param {{ content: string, baseContent: string, version: string } | null} draft 草稿；null 表示清除。
 */
export function setDraft(key, draft) {
  if (draft === null) {
    if (!drafts.delete(key)) return
  } else {
    drafts.set(key, draft)
  }
  revision += 1
  for (const listener of listeners) listener()
}

/**
 * 清掉某个项目的全部草稿（项目切换时不需要，这里留给测试/极端场景）。
 * @param {string} projectRoot 项目根。
 */
export function clearProjectDrafts(projectRoot) {
  const prefix = `${projectRoot}\u0000`
  let changed = false
  for (const key of [...drafts.keys()]) {
    if (key.startsWith(prefix)) {
      drafts.delete(key)
      changed = true
    }
  }
  if (changed) {
    revision += 1
    for (const listener of listeners) listener()
  }
}

/**
 * 订阅草稿变化。
 * @param {() => void} listener 监听器。
 * @returns {() => void}
 */
export function subscribeDrafts(listener) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

/**
 * 当前草稿版本号（useSyncExternalStore 的快照）。
 * @returns {number}
 */
export function draftsRevision() {
  return revision
}
