/**
 * 主面板「记忆」：三栏工作台（文件索引 / 文档 / 文件信息）。
 *
 * 数据全部来自 Host 路由（`api.js`）；未保存的草稿放在 `store.js` 的模块级镜像里，
 * 切换面板（槽位卸载/重挂）后仍在。组件本身不写 DOM、不轮询，只在挂载、作用域
 * 变化、窗口重新可见、保存/删除后拉取数据。
 *
 * 布局对应画布选定稿「记忆 · 工作台」：窄窗口收起右侧信息栏（≤1020px）与文件索引
 * （≤700px，索引变成可滑出的浮层，由工具栏文件选择器打开）。
 */
import * as React from 'react'
import { deleteFile, fetchFile, fetchState, MemoryApiError, saveFile } from './api.js'
import { Markdown } from './markdown.jsx'
import { draftKey, draftsRevision, getDraft, setDraft, subscribeDrafts } from './store.js'
import {
  ChevronDownIcon,
  DocIcon,
  LockIcon,
  MemoryIcon,
  PlusIcon,
  RefreshIcon,
  SearchIcon,
  Styles,
  TrashIcon,
} from './ui.jsx'

const h = React.createElement
const MAIN_FILE = 'MEMORY.md'
const SAVED_NOTICE_MS = 2500

/**
 * 当前主视图会话的目录作用域（主面板没有 Session 绑定，取被 mainView 保留的会话）。
 * @param {((selector: (state: any) => any) => any) | undefined} useSessions 宿主选择器 hook。
 * @returns {{ sessionId: string | null, cwd: string | null }}
 */
function useScope(useSessions) {
  const pick = (read) => {
    if (typeof useSessions !== 'function') return null
    try {
      return useSessions((state) => {
        const values = Object.values(state?.byId ?? {})
        const retained = values.find((entry) => (entry?.retainedBy?.mainView ?? 0) > 0)
        return read(retained) ?? null
      }) ?? null
    } catch {
      return null
    }
  }
  const sessionId = pick((retained) => retained?.id)
  const cwd = pick((retained) => retained?.cwd)
  return React.useMemo(() => ({ sessionId, cwd }), [sessionId, cwd])
}

/**
 * 人类可读的字节数。
 * @param {number} bytes 字节数。
 * @returns {string}
 */
function formatBytes(bytes) {
  if (typeof bytes !== 'number' || !Number.isFinite(bytes) || bytes < 0) return '0 B'
  if (bytes < 1024) return `${Math.round(bytes)} B`
  if (bytes < 1024 * 1024) {
    const value = bytes / 1024
    return `${value < 10 ? value.toFixed(1) : Math.round(value)} KB`
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

/**
 * 本地化的时间（只到分钟）。
 * @param {number} mtimeMs 毫秒时间戳。
 * @returns {string}
 */
function formatTime(mtimeMs) {
  if (typeof mtimeMs !== 'number' || !Number.isFinite(mtimeMs)) return ''
  try {
    return new Date(mtimeMs).toLocaleString(undefined, { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
  } catch {
    return ''
  }
}

/**
 * 拼出展示用的绝对路径（沿用目录自身的分隔符）。
 * @param {string | null | undefined} dir 目录。
 * @param {string | null} name 文件名。
 * @returns {string}
 */
function joinDisplayPath(dir, name) {
  if (typeof dir !== 'string' || dir.length === 0) return name ?? ''
  const separator = dir.includes('\\') ? '\\' : '/'
  return `${dir.replace(/[\\/]+$/, '')}${separator}${name ?? ''}`
}

/**
 * 把错误转成一行可读文案。
 * @param {unknown} error 抛出的错误。
 * @param {(key: string) => string} t 翻译。
 * @returns {string}
 */
function errorTextOf(error, t) {
  if (error instanceof MemoryApiError) {
    if (error.code === 'TOO_LARGE') return t('doc.unreadable')
    return error.message || `HTTP ${error.status ?? ''}`
  }
  if (error instanceof Error) return error.message
  return String(error)
}

const LAYERED_NAME_PATTERN = /^[\p{L}\p{N}_-][\p{L}\p{N}._-]{0,63}\.md$/u

/**
 * 前端预校验新建分层文件名（与服务端 store.js 的规则保持一致）。
 * @param {string} raw 输入框内容。
 * @returns {{ name: string, valid: boolean, empty: boolean }}
 */
function normalizeNewName(raw) {
  const trimmed = typeof raw === 'string' ? raw.trim() : ''
  if (trimmed.length === 0) return { name: '', valid: false, empty: true }
  const name = trimmed.toLowerCase().endsWith('.md') ? trimmed : `${trimmed}.md`
  const valid = !/^memory\.md$/i.test(name) && LAYERED_NAME_PATTERN.test(name)
  return { name, valid, empty: false }
}

/**
 * 文件索引里的一行。
 * @param {{ name: string, active: boolean, dirty: boolean, onSelect: () => void, t: (key: string) => string }} props
 */
function FileRow({ name, active, dirty, onSelect, t }) {
  return h('button', {
    type: 'button',
    className: 'dshm-row',
    'aria-current': active ? 'true' : undefined,
    title: dirty ? `${name} · ${t('list.dirtyTitle')}` : name,
    onClick: onSelect,
  },
  h(DocIcon, { size: 13 }),
  h('span', { className: 'dshm-row__name' }, name),
  dirty ? h('span', { className: 'dshm-dot', 'aria-hidden': true }) : null)
}

/**
 * 主面板组件。
 * @param {{ ctx: any, t: (key: string) => string, useSessions?: any }} props
 */
export function MemoryPanel({ ctx, t, useSessions }) {
  const scope = useScope(useSessions)
  const [phase, setPhase] = React.useState('loading')
  const [snapshot, setSnapshot] = React.useState(null)
  const [selected, setSelected] = React.useState(null)
  const [file, setFile] = React.useState(null)
  const [mode, setMode] = React.useState('preview')
  const [errorText, setErrorText] = React.useState('')
  const [notice, setNotice] = React.useState('')
  const [conflict, setConflict] = React.useState(null)
  const [deletedFile, setDeletedFile] = React.useState(false)
  const [saving, setSaving] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [filter, setFilter] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const [newName, setNewName] = React.useState('')
  const [deleteConfirm, setDeleteConfirm] = React.useState(false)
  const [listOpen, setListOpen] = React.useState(false)
  const [panelWidth, setPanelWidth] = React.useState(Number.POSITIVE_INFINITY)
  const panelRef = React.useRef(null)

  // 按面板实际宽度（而不是窗口宽度）决定收起信息栏 / 文件索引。
  React.useEffect(() => {
    const element = panelRef.current
    if (element === null || typeof ResizeObserver !== 'function') return undefined
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) setPanelWidth(entry.contentRect.width)
    })
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  const compact = panelWidth <= 1020
  const narrow = panelWidth <= 700

  React.useEffect(() => {
    if (!narrow) setListOpen(false)
  }, [narrow])

  const draftRevision = React.useSyncExternalStore(subscribeDrafts, draftsRevision, draftsRevision)

  const scopeRef = React.useRef(scope)
  scopeRef.current = scope
  const selectedRef = React.useRef(selected)
  selectedRef.current = selected
  const fileRef = React.useRef(file)
  fileRef.current = file
  const snapshotRef = React.useRef(snapshot)
  snapshotRef.current = snapshot
  const tRef = React.useRef(t)
  tRef.current = t
  const stateRequest = React.useRef(0)
  const fileRequest = React.useRef(0)

  const projectRoot = snapshot === null ? null : snapshot.projectRoot
  const defaultProject = snapshot !== null && snapshot.resolvedFrom === 'default'
  const newNameInfo = React.useMemo(() => normalizeNewName(newName), [newName])
  const draft = React.useMemo(
    () => (selected === null ? undefined : getDraft(draftKey(projectRoot, selected))),
    [projectRoot, selected, draftRevision],
  )
  const editorValue = draft === undefined ? (file === null ? '' : file.content) : draft.content
  const dirty = draft !== undefined

  React.useEffect(() => {
    if (notice.length === 0) return undefined
    const timer = window.setTimeout(() => setNotice(''), SAVED_NOTICE_MS)
    return () => window.clearTimeout(timer)
  }, [notice])

  /**
   * 只刷新文件列表，不动当前选中。
   * @param {{ silent?: boolean }} [options]
   */
  const refreshState = React.useCallback(async (options = {}) => {
    const requestId = ++stateRequest.current
    if (options.silent !== true) setPhase('loading')
    try {
      const payload = await fetchState(scopeRef.current)
      if (requestId !== stateRequest.current) return null
      snapshotRef.current = payload
      setSnapshot(payload)
      setPhase('ready')
      return payload
    } catch (error) {
      if (requestId !== stateRequest.current) return null
      setSnapshot(null)
      setPhase(error instanceof MemoryApiError && error.code === 'INVALID_PROJECT' ? 'no-project' : 'error')
      setErrorText(errorTextOf(error, tRef.current))
      return null
    }
  }, [])

  /**
   * 打开一个文件；`options.resetMode` 为 false 时保留预览/编辑状态。
   * @param {string} name 文件名。
   * @param {{ resetMode?: boolean }} [options]
   */
  const openFile = React.useCallback(async (name, options = {}) => {
    const requestId = ++fileRequest.current
    selectedRef.current = name
    setSelected(name)
    if (options.resetMode !== false) setMode('preview')
    setConflict(null)
    setDeletedFile(false)
    setDeleteConfirm(false)
    setNotice('')
    setErrorText('')
    fileRef.current = null
    setFile(null)
    try {
      const payload = await fetchFile(scopeRef.current, name)
      if (requestId !== fileRequest.current) return
      fileRef.current = payload
      setFile(payload)
    } catch (error) {
      if (requestId !== fileRequest.current) return
      if (error instanceof MemoryApiError && error.code === 'NOT_FOUND') {
        setDeletedFile(true)
        return
      }
      setErrorText(errorTextOf(error, tRef.current))
    }
  }, [])

  /**
   * 拉列表并校正选中项。
   * @param {{ preferName?: string, silent?: boolean, refreshDocument?: boolean }} [options]
   */
  const load = React.useCallback(async (options = {}) => {
    const payload = await refreshState({ silent: options.silent })
    if (payload === null) {
      setSelected(null)
      setFile(null)
      return
    }
    const names = payload.files.map((entry) => entry.name)
    const preferred = options.preferName
    const current = selectedRef.current
    let next = null
    if (typeof preferred === 'string' && names.includes(preferred)) next = preferred
    else if (typeof current === 'string' && names.includes(current)) next = current
    else next = payload.files.find((entry) => entry.main)?.name ?? names[0] ?? null
    if (next === null) {
      selectedRef.current = null
      setSelected(null)
      fileRef.current = null
      setFile(null)
      setMode('preview')
      return
    }
    if (options.refreshDocument === true || next !== current || fileRef.current === null) {
      await openFile(next, { resetMode: next !== current })
    }
  }, [openFile, refreshState])

  React.useEffect(() => {
    void load()
  }, [load, scope.sessionId, scope.cwd])

  React.useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load({ silent: true })
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [load])

  /**
   * 更新当前文件的草稿（等于已保存内容时清除草稿）。
   * @param {string} content 新内容。
   */
  const updateDraft = (content) => {
    const name = selectedRef.current
    if (name === null) return
    const currentFile = fileRef.current
    const key = draftKey(snapshotRef.current?.projectRoot, name)
    const base = currentFile === null ? '' : currentFile.content
    if (content === base) setDraft(key, null)
    else setDraft(key, { content, baseContent: base, version: currentFile === null ? '' : currentFile.version })
  }

  /**
   * 保存当前文件。
   * @param {{ force?: boolean, asNew?: boolean }} [options]
   */
  const save = React.useCallback(async (options = {}) => {
    const name = selectedRef.current
    if (name === null) return
    const currentFile = fileRef.current
    const key = draftKey(snapshotRef.current?.projectRoot, name)
    const currentDraft = getDraft(key)
    const content = currentDraft === undefined ? (currentFile === null ? '' : currentFile.content) : currentDraft.content
    setSaving(true)
    setErrorText('')
    setNotice('')
    try {
      const payload = await saveFile(scopeRef.current, options.asNew === true
        ? { name, content, mode: 'create' }
        : {
            name,
            content,
            mode: options.force === true ? 'overwrite' : 'replace',
            ...(currentDraft !== undefined && currentDraft.version !== ''
              ? { version: currentDraft.version }
              : (currentFile === null ? {} : { version: currentFile.version })),
          })
      setDraft(key, null)
      if (selectedRef.current !== name) {
        await refreshState({ silent: true })
        return
      }
      const nextFile = { name: payload.name, content, version: payload.version, bytes: payload.bytes, mtimeMs: payload.mtimeMs }
      fileRef.current = nextFile
      setFile(nextFile)
      setConflict(null)
      setDeletedFile(false)
      setNotice(tRef.current('doc.saved'))
      await refreshState({ silent: true })
    } catch (error) {
      if (selectedRef.current !== name) {
        await refreshState({ silent: true })
        return
      }
      if (error instanceof MemoryApiError && error.code === 'STALE') {
        setConflict({ version: error.version ?? '' })
        return
      }
      if (error instanceof MemoryApiError && error.code === 'NOT_FOUND') {
        setDeletedFile(true)
        return
      }
      setErrorText(errorTextOf(error, tRef.current))
    } finally {
      setSaving(false)
    }
  }, [refreshState])

  /** 从磁盘重新载入当前文件（放弃本地草稿）。 */
  const reloadFromDisk = React.useCallback(async () => {
    const name = selectedRef.current
    if (name === null) return
    setDraft(draftKey(snapshotRef.current?.projectRoot, name), null)
    await openFile(name, { resetMode: false })
  }, [openFile])

  /** 新建分层记忆：立即以模板落盘，成功后再打开。 */
  const createLayered = React.useCallback(async () => {
    const info = normalizeNewName(newName)
    if (!info.valid) {
      setErrorText(tRef.current('list.invalidName'))
      return
    }
    if (snapshotRef.current?.resolvedFrom === 'default') {
      setErrorText(tRef.current('noProject.defaultHint'))
      return
    }
    const name = info.name
    setBusy(true)
    setErrorText('')
    try {
      await saveFile(scopeRef.current, { name, content: `# ${name.replace(/\.md$/i, '')}\n\n`, mode: 'create' })
      setCreating(false)
      setNewName('')
      setListOpen(false)
      await load({ preferName: name, silent: true })
    } catch (error) {
      setErrorText(errorTextOf(error, tRef.current))
    } finally {
      setBusy(false)
    }
  }, [load, newName])

  /** 空态：创建主层 MEMORY.md（模板）。 */
  const createMain = React.useCallback(async () => {
    if (snapshotRef.current?.resolvedFrom === 'default') {
      setErrorText(tRef.current('noProject.defaultHint'))
      return
    }
    setBusy(true)
    setErrorText('')
    try {
      await saveFile(scopeRef.current, { name: MAIN_FILE, content: tRef.current('template.main'), mode: 'create' })
      await load({ preferName: MAIN_FILE })
    } catch (error) {
      if (error instanceof MemoryApiError && error.code === 'EXISTS') await load({ preferName: MAIN_FILE })
      else setErrorText(errorTextOf(error, tRef.current))
    } finally {
      setBusy(false)
    }
  }, [load])

  /** 删除当前分层记忆。 */
  const removeSelected = React.useCallback(async () => {
    const name = selectedRef.current
    if (name === null) return
    setBusy(true)
    setErrorText('')
    try {
      await deleteFile(scopeRef.current, name)
      setDraft(draftKey(snapshotRef.current?.projectRoot, name), null)
      setDeleteConfirm(false)
      selectedRef.current = null
      setSelected(null)
      fileRef.current = null
      setFile(null)
      setNotice('')
      await load({ silent: true })
    } catch (error) {
      setDeleteConfirm(false)
      setErrorText(errorTextOf(error, tRef.current))
    } finally {
      setBusy(false)
    }
  }, [load])

  const onPanelKeyDown = (event) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      if (mode === 'edit') void save()
    }
  }

  const onEditorKeyDown = (event) => {
    if (event.key === 'Tab' && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault()
      const textarea = event.currentTarget
      const { selectionStart, selectionEnd, value } = textarea
      const next = `${value.slice(0, selectionStart)}  ${value.slice(selectionEnd)}`
      updateDraft(next)
      const position = selectionStart + 2
      window.requestAnimationFrame(() => {
        textarea.selectionStart = position
        textarea.selectionEnd = position
      })
      return
    }
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      void save()
    }
  }

  const files = snapshot === null ? [] : snapshot.files
  const mainEntry = files.find((entry) => entry.main) ?? null
  const layered = files.filter((entry) => !entry.main)
  const needle = filter.trim().toLowerCase()
  const mainVisible = mainEntry !== null && (needle.length === 0 || mainEntry.name.toLowerCase().includes(needle))
  const layeredVisible = needle.length === 0 ? layered : layered.filter((entry) => entry.name.toLowerCase().includes(needle))
  const isLoadingDocument = selected !== null && file === null && !deletedFile && errorText.length === 0
  const documentError = selected !== null && file === null && !deletedFile && errorText.length > 0
  const deleteBlocked = selected === null || selected === MAIN_FILE || busy || dirty
  const selectedPath = file === null
    ? joinDisplayPath(snapshot?.memoryDir, selected)
    : joinDisplayPath(snapshot?.memoryDir, selected)

  const closeList = () => setListOpen(false)

  const openFromList = (name) => {
    closeList()
    if (selectedRef.current !== name) void openFile(name)
  }

  const sidebar = h(React.Fragment, null,
    listOpen ? h('div', { className: 'dshm-scrim', onClick: closeList, 'aria-hidden': true }) : null,
    h('aside', { className: `dshm-side${listOpen ? ' dshm-side--open' : ''}`, 'aria-label': t('panel.title') },
      h('div', { className: 'dshm-search' },
        h(SearchIcon, { size: 12 }),
        h('input', {
          type: 'search',
          value: filter,
          placeholder: t('list.filter'),
          'aria-label': t('list.filter'),
          onChange: (event) => setFilter(event.target.value),
        })),
      h('div', { className: 'dshm-scroll' },
        mainVisible
          ? h(React.Fragment, null,
              h('div', { className: 'dshm-group' }, h('span', null, t('list.mainGroup')), h('span', { className: 'dshm-count' }, String(mainEntry === null ? 0 : 1))),
              h(FileRow, {
                name: mainEntry.name,
                active: selected === mainEntry.name,
                dirty: getDraft(draftKey(projectRoot, mainEntry.name)) !== undefined,
                onSelect: () => openFromList(mainEntry.name),
                t,
              }))
          : (snapshot !== null && files.length > 0 && mainEntry === null && needle.length === 0
              ? h(React.Fragment, null,
                  h('div', { className: 'dshm-group' }, h('span', null, t('list.mainGroup')), h('span', { className: 'dshm-count' }, '0')),
                  h('button', {
                    type: 'button',
                    className: 'dshm-new',
                    disabled: busy || defaultProject,
                    onClick: () => void createMain(),
                  }, h(PlusIcon, { size: 12 }), t('empty.create')))
              : null),
        layeredVisible.length > 0
          ? h(React.Fragment, null,
              h('div', { className: 'dshm-group' }, h('span', null, t('list.layeredGroup')), h('span', { className: 'dshm-count' }, String(layered.length))),
              ...layeredVisible.map((entry) => h(FileRow, {
                key: entry.name,
                name: entry.name,
                active: selected === entry.name,
                dirty: getDraft(draftKey(projectRoot, entry.name)) !== undefined,
                onSelect: () => openFromList(entry.name),
                t,
              })))
          : null,
        snapshot !== null && files.length === 0
          ? h('div', { className: 'dshm-group' }, t('list.empty'))
          : null,
        snapshot !== null && files.length > 0 && !mainVisible && layeredVisible.length === 0
          ? h('div', { className: 'dshm-group' }, t('list.filterEmpty'))
          : null),
      h('div', { className: 'dshm-side-foot' },
        creating
          ? h('div', { className: 'dshm-newrow-wrap' },
              h('div', { className: 'dshm-newrow' },
                h('input', {
                  autoFocus: true,
                  value: newName,
                  placeholder: t('list.newPlaceholder'),
                  'aria-label': t('list.newPlaceholder'),
                  disabled: busy,
                  title: newNameInfo.empty || newNameInfo.valid ? undefined : t('list.invalidName'),
                  onChange: (event) => setNewName(event.target.value),
                  onKeyDown: (event) => {
                    if (event.key === 'Enter') {
                      event.preventDefault()
                      void createLayered()
                    } else if (event.key === 'Escape') {
                      event.preventDefault()
                      setCreating(false)
                      setNewName('')
                    }
                  },
                }),
                h('button', {
                  type: 'button',
                  className: 'dshm-btn dshm-btn--accent',
                  disabled: busy || !newNameInfo.valid,
                  onClick: () => void createLayered(),
                }, t('list.newConfirm')),
                h('button', {
                  type: 'button',
                  className: 'dshm-btn dshm-btn--ghost',
                  disabled: busy,
                  'aria-label': t('list.newCancel'),
                  onClick: () => { setCreating(false); setNewName('') },
                }, '×')),
              newNameInfo.empty || newNameInfo.valid
                ? null
                : h('div', { className: 'dshm-newrow__hint' }, t('list.invalidName')))
          : h('button', {
              type: 'button',
              className: 'dshm-new',
              disabled: snapshot === null || defaultProject,
              title: defaultProject ? t('noProject.defaultHint') : undefined,
              onClick: () => setCreating(true),
            }, h(PlusIcon, { size: 12 }), t('list.new')))))

  let documentBody
  if (phase === 'loading' && snapshot === null) {
    documentBody = h('div', { className: 'dshm-empty' }, t('loading'))
  } else if (phase === 'no-project') {
    documentBody = h('div', { className: 'dshm-empty' },
      h('div', { className: 'dshm-empty__title' }, t('noProject.title')),
      h('div', { className: 'dshm-empty__hint' }, t('noProject.hint')),
      h('button', {
        type: 'button',
        className: 'dshm-btn dshm-btn--accent',
        onClick: () => void load({ silent: true }),
      }, t('error.retry')))
  } else if (phase === 'error' && snapshot === null) {
    documentBody = h('div', { className: 'dshm-empty' },
      h('div', { className: 'dshm-empty__title' }, t('error.title')),
      h('div', { className: 'dshm-empty__hint' }, errorText),
      h('button', { type: 'button', className: 'dshm-btn dshm-btn--accent', onClick: () => void load() }, t('error.retry')))
  } else if (snapshot !== null && snapshot.files.length === 0) {
    documentBody = defaultProject
      ? h('div', { className: 'dshm-empty' },
          h('div', { className: 'dshm-empty__title' }, t('noProject.defaultTitle')),
          h('div', { className: 'dshm-empty__hint' }, t('noProject.defaultHint')),
          h('button', {
            type: 'button',
            className: 'dshm-btn dshm-btn--accent',
            onClick: () => void load({ silent: true, refreshDocument: true }),
          }, t('error.retry')))
      : h('div', { className: 'dshm-empty' },
          h('div', { className: 'dshm-empty__title' }, t('empty.title')),
          h('div', { className: 'dshm-empty__hint' }, t('empty.hint')),
          h('button', {
            type: 'button',
            className: 'dshm-btn dshm-btn--accent',
            disabled: busy,
            onClick: () => void createMain(),
          }, t('empty.create')))
  } else if (selected === null) {
    documentBody = h('div', { className: 'dshm-empty' }, t('list.empty'))
  } else {
    const alerts = []
    if (deleteConfirm) {
      alerts.push(h('div', { className: 'dshm-alert dshm-alert--warn', key: 'delete' },
        h('span', { className: 'dshm-alert__title' }, t('doc.deleteConfirm')),
        h('button', {
          type: 'button',
          className: 'dshm-btn dshm-btn--danger',
          disabled: busy,
          onClick: () => void removeSelected(),
        }, t('doc.delete')),
        h('button', {
          type: 'button',
          className: 'dshm-btn dshm-btn--ghost',
          onClick: () => setDeleteConfirm(false),
        }, t('doc.deleteCancel'))))
    }
    if (conflict !== null) {
      alerts.push(h('div', { className: 'dshm-alert dshm-alert--warn', key: 'conflict' },
        h('span', { className: 'dshm-alert__title' }, t('conflict.title')),
        h('button', {
          type: 'button',
          className: 'dshm-btn dshm-btn--accent',
          onClick: () => void reloadFromDisk(),
        }, t('conflict.reload')),
        h('button', {
          type: 'button',
          className: 'dshm-btn dshm-btn--danger',
          disabled: saving,
          onClick: () => void save({ force: true }),
        }, t('conflict.overwrite'))))
    }
    if (deletedFile) {
      alerts.push(h('div', { className: 'dshm-alert dshm-alert--warn', key: 'deleted' },
        h('span', { className: 'dshm-alert__title' }, t('notice.notFound')),
        h('button', {
          type: 'button',
          className: 'dshm-btn dshm-btn--accent',
          disabled: saving,
          onClick: () => void save({ asNew: true }),
        }, t('notice.saveAsNew')),
        h('button', {
          type: 'button',
          className: 'dshm-btn dshm-btn--ghost',
          onClick: () => { setDeletedFile(false); void load({ silent: true }) },
        }, t('notice.discard'))))
    }
    if (errorText.length > 0 && !documentError) {
      alerts.push(h('div', { className: 'dshm-alert dshm-alert--error', key: 'error' },
        h('span', { className: 'dshm-alert__title' }, errorText)))
    }

    const head = h('div', { className: 'dshm-head' },
      h('span', { className: 'dshm-name', title: selected }, selected),
      file !== null
        ? h('span', { className: 'dshm-meta' },
            formatBytes(file.bytes),
            h('span', { className: 'dshm-meta__sep', 'aria-hidden': true }),
            formatTime(file.mtimeMs),
            dirty
              ? h(React.Fragment, null,
                  h('span', { className: 'dshm-meta__sep', 'aria-hidden': true }),
                  h('span', { className: 'dshm-dot', 'aria-hidden': true }),
                  t('doc.dirty'))
              : null,
            notice.length > 0
              ? h(React.Fragment, null,
                  h('span', { className: 'dshm-meta__sep', 'aria-hidden': true }),
                  h('span', { className: 'dshm-meta__saved' }, notice))
              : null)
        : null,
      h('div', { className: 'dshm-head-actions' },
        h('div', { className: 'dshm-seg', role: 'group', 'aria-label': t('panel.title') },
          h('button', {
            type: 'button',
            'aria-pressed': mode === 'preview' ? 'true' : 'false',
            onClick: () => setMode('preview'),
          }, t('doc.preview')),
          h('button', {
            type: 'button',
            'aria-pressed': mode === 'edit' ? 'true' : 'false',
            onClick: () => setMode('edit'),
          }, t('doc.edit'))),
        mode === 'edit' && dirty
          ? h('button', {
              type: 'button',
              className: 'dshm-btn dshm-btn--ghost',
              disabled: saving,
              onClick: () => setDraft(draftKey(projectRoot, selected), null),
            }, t('doc.discard'))
          : null,
        mode === 'edit'
          ? h('button', {
              type: 'button',
              className: 'dshm-btn dshm-btn--accent',
              disabled: saving || !dirty,
              onClick: () => void save(),
            }, saving ? t('doc.saving') : t('doc.save'))
          : null,
        selected === MAIN_FILE
          ? null
          : h(React.Fragment, null,
              h('button', {
                type: 'button',
                className: 'dshm-btn dshm-btn--ghost dshm-head-delete',
                title: t('doc.delete'),
                'aria-label': t('doc.delete'),
                disabled: deleteBlocked,
                onClick: () => setDeleteConfirm(true),
              }, h(TrashIcon, { size: 13 }), t('doc.delete')))))

    let body
    if (documentError) {
      body = h('div', { className: 'dshm-body' },
        h('div', { className: 'dshm-empty' },
          h('div', { className: 'dshm-empty__title' }, t('error.title')),
          h('div', { className: 'dshm-empty__hint' }, errorText),
          h('button', {
            type: 'button',
            className: 'dshm-btn dshm-btn--accent',
            onClick: () => void openFile(selected, { resetMode: false }),
          }, t('error.retry'))))
    } else if (isLoadingDocument) {
      body = h('div', { className: 'dshm-body' }, h('div', { className: 'dshm-empty' }, t('loading')))
    } else if (mode === 'edit') {
      body = h(React.Fragment, null,
        h('div', { className: 'dshm-editor' },
          h('textarea', {
            value: editorValue,
            spellCheck: false,
            'aria-label': selected,
            placeholder: t('doc.editHint'),
            onChange: (event) => updateDraft(event.target.value),
            onKeyDown: onEditorKeyDown,
          })),
        h('div', { className: 'dshm-edit-hint' }, t('doc.editHint')))
    } else {
      body = h('div', { className: 'dshm-body' }, h(Markdown, { text: editorValue }))
    }

    documentBody = h(React.Fragment, null, head, ...alerts, body)
  }

  const rail = h('aside', { className: 'dshm-rail', 'aria-label': t('rail.file') },
    h('div', { className: 'dshm-rail-block' },
      h('div', { className: 'dshm-rail-label' }, t('rail.file')),
      h('dl', { className: 'dshm-facts' },
        h('div', null, h('dt', null, t('rail.size')), h('dd', null, file === null ? '—' : formatBytes(file.bytes))),
        h('div', null, h('dt', null, t('rail.modified')), h('dd', null, file === null ? '—' : formatTime(file.mtimeMs))),
        h('div', { className: 'dshm-fact-path' },
          h('dt', null, t('rail.path')),
          h('dd', null, selected === null ? (snapshot?.memoryDir ?? '—') : selectedPath)))),
    h('div', { className: 'dshm-rail-block' },
      h('div', { className: 'dshm-rail-label' },
        h('span', null, t('rail.layers')),
        h('span', { className: 'dshm-count' }, String(layered.length))),
      layered.length === 0
        ? h('div', { className: 'dshm-hint' }, t('rail.noLayers'))
        : layered.map((entry) => h('button', {
            key: entry.name,
            type: 'button',
            className: 'dshm-mini',
            'aria-current': selected === entry.name ? 'true' : undefined,
            onClick: () => openFromList(entry.name),
          },
          h(DocIcon, { size: 12 }),
          entry.name,
          h('span', { className: 'dshm-mini__size' }, formatBytes(entry.bytes)))),
      h('button', {
        type: 'button',
        className: 'dshm-mini dshm-mini--new',
        disabled: snapshot === null || defaultProject,
        onClick: () => { setCreating(true); setListOpen(true) },
      }, h(PlusIcon, { size: 12 }), t('list.new'))),
    h('div', { className: 'dshm-rail-block' },
      h('div', { className: 'dshm-rail-label' }, t('rail.rules')),
      h('div', { className: 'dshm-hint' }, h(LockIcon, { size: 11 }), h('span', null, t('rail.gitHint')))),
    h('div', { className: 'dshm-rail-foot' },
      h('button', {
        type: 'button',
        className: 'dshm-danger',
        disabled: deleteBlocked,
        onClick: () => setDeleteConfirm(true),
      }, t('rail.delete')),
      h('div', { className: 'dshm-foot-note' },
        selected === MAIN_FILE
          ? t('rail.mainProtected')
          : (dirty ? t('rail.deleteHintDirty') : t('rail.deleteHint')))))

  return h(React.Fragment, null,
    h(Styles),
    h('div', {
      className: `dshm-panel${compact ? ' dshm-panel--compact' : ''}${narrow ? ' dshm-panel--narrow' : ''}`,
      onKeyDown: onPanelKeyDown,
      tabIndex: -1,
      ref: panelRef,
    },
      h('div', { className: 'dshm-toolbar' },
        h('span', { className: 'dshm-brand' }, h(MemoryIcon, { size: 15 }), t('panel.title')),
        projectRoot === null
          ? null
          : h('span', { className: 'dshm-crumb' },
              h('span', { className: 'dshm-crumb__sep', 'aria-hidden': true }),
              h('span', { className: 'dshm-crumb__path', title: projectRoot }, projectRoot)),
        h('button', {
          type: 'button',
          className: 'dshm-chip',
          'aria-expanded': listOpen ? 'true' : 'false',
          onClick: () => setListOpen((value) => !value),
        }, h(DocIcon, { size: 13 }), h('span', null, selected ?? t('panel.title')), dirty ? h('span', { className: 'dshm-dot', 'aria-hidden': true }) : null, h(ChevronDownIcon, { size: 13 })),
        h('span', { className: 'dshm-toolbar__actions' },
          h('button', {
            type: 'button',
            className: 'dshm-iconbtn',
            title: t('doc.reload'),
            'aria-label': t('doc.reload'),
            disabled: phase === 'loading',
            onClick: () => void load({ silent: true, refreshDocument: true }),
          }, h(RefreshIcon, { size: 15 })))),
      h('div', { className: `dshm-main${snapshot === null ? ' dshm-main--bare' : ''}` },
        snapshot === null ? null : sidebar,
        h('section', { className: 'dshm-doc' }, documentBody),
        snapshot === null ? null : rail)))
}
