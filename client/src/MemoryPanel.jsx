/**
 * 主面板「记忆」：左侧文件列表（主层 / 分层）+ 右侧 Markdown 预览与编辑。
 *
 * 数据全部来自 Host 路由（`api.js`）；未保存的草稿放在 `store.js` 的模块级镜像里，
 * 切换面板（槽位卸载/重挂）后仍在。组件本身不写 DOM、不轮询，只在挂载、作用域
 * 变化、窗口重新可见、保存/删除后拉取数据。
 */
import * as React from 'react'
import { deleteFile, fetchFile, fetchState, MemoryApiError, saveFile } from './api.js'
import { Markdown } from './markdown.jsx'
import { draftKey, draftsRevision, getDraft, setDraft, subscribeDrafts } from './store.js'
import { DocIcon, MemoryIcon, PlusIcon, RefreshIcon, SearchIcon, Styles, TrashIcon } from './ui.jsx'

const h = React.createElement
const MAIN_FILE = 'MEMORY.md'
const EMPTY_SCOPE = Object.freeze({ sessionId: null, cwd: null })

/**
 * 当前主视图会话的工作目录作用域（主面板没有 Session 绑定，取被 mainView 保留的会话）。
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
 * 处理错误：项目无法确定时切到空态，其余写进状态栏。
 * @param {unknown} error 错误。
 * @param {(key: string) => string} t 翻译。
 * @returns {'no-project' | 'error'}
 */
function phaseOfError(error, t) {
  if (error instanceof MemoryApiError && error.code === 'INVALID_PROJECT') return 'no-project'
  return 'error'
}

/**
 * 一个文件行。
 * @param {{ name: string, active: boolean, dirty: boolean, onSelect: () => void, t: (key: string) => string }} props
 */
function FileRow({ name, active, dirty, onSelect, t }) {
  return h('button', {
    type: 'button',
    className: 'dshm-file',
    'aria-current': active ? 'true' : undefined,
    title: dirty ? `${name} · ${t('list.dirtyTitle')}` : name,
    onClick: onSelect,
  },
  h('span', { className: 'dshm-file__icon' }, h(DocIcon)),
  h('span', { className: 'dshm-file__name' }, name),
  dirty ? h('span', { className: 'dshm-file__dirty', 'aria-hidden': true }) : null)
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
      setPhase(phaseOfError(error, tRef.current))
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
    setNotice('')
    setErrorText('')
    setDeleteConfirm(false)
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
    // 手动刷新时连当前文档一起重取，才能看到外部改动；草稿保留，保存时会走版本冲突。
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
      // 保存期间用户切到了别的文件：只刷新列表，不把旧文件的内容/提示写到新文件上。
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

  /**
   * 从磁盘重新载入当前文件（放弃本地草稿）。
   */
  const reloadFromDisk = React.useCallback(async () => {
    const name = selectedRef.current
    if (name === null) return
    setDraft(draftKey(snapshotRef.current?.projectRoot, name), null)
    await openFile(name, { resetMode: false })
  }, [openFile])

  /**
   * 新建分层记忆：立即以模板落盘，成功后再打开。
   */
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
      await load({ preferName: name, silent: true })
    } catch (error) {
      setErrorText(errorTextOf(error, tRef.current))
    } finally {
      setBusy(false)
    }
  }, [load, newName])

  /**
   * 空态：创建主层 MEMORY.md（模板）。
   */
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

  /**
   * 删除当前分层记忆。
   */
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

  const sidebar = h('div', { className: 'dshm-side' },
    h('div', { className: 'dshm-search' },
      h('span', { className: 'dshm-search__icon' }, h(SearchIcon)),
      h('input', {
        type: 'search',
        value: filter,
        placeholder: t('list.filter'),
        'aria-label': t('list.filter'),
        onChange: (event) => setFilter(event.target.value),
      })),
    h('div', { className: 'dshm-list' },
      mainVisible
        ? h(React.Fragment, null,
            h('div', { className: 'dshm-group' }, t('list.mainGroup')),
            h(FileRow, {
              name: mainEntry.name,
              active: selected === mainEntry.name,
              dirty: getDraft(draftKey(projectRoot, mainEntry.name)) !== undefined,
              onSelect: () => { if (selectedRef.current !== mainEntry.name) void openFile(mainEntry.name) },
              t,
            }))
        : (snapshot !== null && snapshot.files.length > 0 && mainEntry === null && needle.length === 0
            ? h(React.Fragment, null,
                h('div', { className: 'dshm-group' }, t('list.mainGroup')),
                h('button', {
                  type: 'button',
                  className: 'dshm-btn',
                  disabled: busy || defaultProject,
                  onClick: () => void createMain(),
                }, h(PlusIcon), t('empty.create')))
            : null),
      layeredVisible.length > 0
        ? h(React.Fragment, null,
            h('div', { className: 'dshm-group' }, t('list.layeredGroup')),
            ...layeredVisible.map((entry) => h(FileRow, {
              key: entry.name,
              name: entry.name,
              active: selected === entry.name,
              dirty: getDraft(draftKey(projectRoot, entry.name)) !== undefined,
              onSelect: () => { if (selectedRef.current !== entry.name) void openFile(entry.name) },
              t,
            })))
        : null,
      snapshot !== null && snapshot.files.length === 0
        ? h('div', { className: 'dshm-group' }, t('list.empty'))
        : null,
      snapshot !== null && snapshot.files.length > 0 && !mainVisible && layeredVisible.length === 0
        ? h('div', { className: 'dshm-group' }, t('list.filterEmpty'))
        : null),
    h('div', { className: 'dshm-side__foot' },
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
                className: 'dshm-btn',
                disabled: busy,
                'aria-label': t('list.newCancel'),
                onClick: () => { setCreating(false); setNewName('') },
              }, '×')),
            newNameInfo.empty || newNameInfo.valid
              ? null
              : h('div', { className: 'dshm-newrow__hint' }, t('list.invalidName')))
        : h('button', {
            type: 'button',
            className: 'dshm-btn',
            disabled: snapshot === null || defaultProject,
            title: defaultProject ? t('noProject.defaultHint') : undefined,
            onClick: () => setCreating(true),
          }, h(PlusIcon), t('list.new'))))

  let contentBody
  if (phase === 'loading' && snapshot === null) {
    contentBody = h('div', { className: 'dshm-empty' }, t('loading'))
  } else if (phase === 'no-project') {
    contentBody = h('div', { className: 'dshm-empty' },
      h('div', { className: 'dshm-empty__title' }, t('noProject.title')),
      h('div', { className: 'dshm-empty__hint' }, t('noProject.hint')),
      h('button', { type: 'button', className: 'dshm-btn dshm-btn--accent', onClick: () => void load({ silent: true }) }, t('error.retry')))
  } else if (phase === 'error' && snapshot === null) {
    contentBody = h('div', { className: 'dshm-empty' },
      h('div', { className: 'dshm-empty__title' }, t('error.title')),
      h('div', { className: 'dshm-empty__hint' }, errorText),
      h('button', { type: 'button', className: 'dshm-btn dshm-btn--accent', onClick: () => void load() }, t('error.retry')))
  } else if (snapshot !== null && snapshot.files.length === 0) {
    contentBody = defaultProject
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
    contentBody = h('div', { className: 'dshm-empty' }, t('list.empty'))
  } else {
    const docHeader = h('div', { className: 'dshm-doc-head' },
      h('span', { className: 'dshm-doc-title' }, selected),
      file !== null ? h('span', { className: 'dshm-doc-meta' }, `${formatBytes(file.bytes)} · ${formatTime(file.mtimeMs)}`) : null,
      dirty ? h('span', { className: 'dshm-doc-meta' }, t('doc.dirty')) : null,
      h('div', { className: 'dshm-doc-actions' },
        h('div', { className: 'dshm-tabs' },
          h('button', {
            type: 'button',
            className: 'dshm-tab',
            'aria-pressed': mode === 'preview' ? 'true' : 'false',
            onClick: () => setMode('preview'),
          }, t('doc.preview')),
          h('button', {
            type: 'button',
            className: 'dshm-tab',
            'aria-pressed': mode === 'edit' ? 'true' : 'false',
            onClick: () => setMode('edit'),
          }, t('doc.edit'))),
        mode === 'edit' && dirty
          ? h('button', {
              type: 'button',
              className: 'dshm-btn',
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
          : (deleteConfirm
              ? h('span', { className: 'dshm-inline-confirm' },
                  h('span', { className: 'dshm-doc-meta' }, t('doc.deleteConfirm')),
                  h('button', {
                    type: 'button',
                    className: 'dshm-btn dshm-btn--danger',
                    disabled: busy,
                    onClick: () => void removeSelected(),
                  }, t('doc.delete')),
                  h('button', {
                    type: 'button',
                    className: 'dshm-btn',
                    onClick: () => setDeleteConfirm(false),
                  }, t('doc.deleteCancel')))
              : h('button', {
                  type: 'button',
                  className: 'dshm-btn',
                  title: t('doc.delete'),
                  'aria-label': t('doc.delete'),
                  disabled: busy || dirty,
                  onClick: () => setDeleteConfirm(true),
                }, h(TrashIcon)))))

    const bars = []
    if (conflict !== null) {
      bars.push(h('div', { className: 'dshm-conflict', key: 'conflict' },
        h('span', { className: 'dshm-conflict__title' }, t('conflict.title')),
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
      bars.push(h('div', { className: 'dshm-conflict', key: 'deleted' },
        h('span', { className: 'dshm-conflict__title' }, t('notice.notFound')),
        h('button', {
          type: 'button',
          className: 'dshm-btn dshm-btn--accent',
          disabled: saving,
          onClick: () => void save({ asNew: true }),
        }, t('notice.saveAsNew')),
        h('button', {
          type: 'button',
          className: 'dshm-btn',
          onClick: () => { setDeletedFile(false); void load({ silent: true }) },
        }, t('notice.discard'))))
    }

    const body = documentError
      ? h('div', { className: 'dshm-body' },
          h('div', { className: 'dshm-empty' },
            h('div', { className: 'dshm-empty__title' }, t('error.title')),
            h('div', { className: 'dshm-empty__hint' }, errorText),
            h('button', {
              type: 'button',
              className: 'dshm-btn dshm-btn--accent',
              onClick: () => void openFile(selected, { resetMode: false }),
            }, t('error.retry'))))
      : isLoadingDocument
        ? h('div', { className: 'dshm-body' }, h('div', { className: 'dshm-empty' }, t('loading')))
        : (mode === 'edit'
            ? h(React.Fragment, null,
                h('div', { className: 'dshm-editor' },
                  h('textarea', {
                    value: editorValue,
                    spellCheck: false,
                    'aria-label': selected,
                    placeholder: t('doc.editHint'),
                    onChange: (event) => updateDraft(event.target.value),
                    onKeyDown: onEditorKeyDown,
                  })),
                h('div', { className: 'dshm-editor__hint' }, t('doc.editHint')))
            : h('div', { className: 'dshm-body' }, h(Markdown, { text: editorValue })))

    contentBody = h(React.Fragment, null,
      docHeader,
      ...bars,
      body,
      h('div', { className: 'dshm-status' },
        errorText.length > 0 ? h('span', { className: 'dshm-status__error', title: errorText }, errorText) : null,
        notice.length > 0 ? h('span', null, notice) : null,
        dirty ? h('span', { className: 'dshm-status__dirty' }, t('doc.dirty')) : null,
        h('span', { style: { marginLeft: 'auto' } }, snapshot === null ? '' : snapshot.memoryDir)))
  }

  return h(React.Fragment, null,
    h(Styles),
    h('div', { className: 'dshm-panel', onKeyDown: onPanelKeyDown, tabIndex: -1 },
      h('div', { className: 'dshm-topbar' },
        h('span', { className: 'dshm-topbar__title' }, h(MemoryIcon, { size: 15 }), t('panel.title')),
        projectRoot === null ? null : h('span', { className: 'dshm-topbar__path', title: projectRoot }, projectRoot),
        defaultProject
          ? h('span', { className: 'dshm-doc-meta', title: t('noProject.defaultHint') }, t('noProject.defaultBadge'))
          : null,
        h('div', { className: 'dshm-topbar__actions' },
          h('button', {
            type: 'button',
            className: 'dshm-btn',
            title: t('doc.reload'),
            'aria-label': t('doc.reload'),
            disabled: phase === 'loading',
            onClick: () => void load({ silent: true, refreshDocument: true }),
          }, h(RefreshIcon)))),
      h('div', { className: 'dshm-main' }, sidebar, h('div', { className: 'dshm-content' }, contentBody))))
}
