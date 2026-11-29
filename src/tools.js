/**
 * Agent 侧工具：memory_list / memory_read / memory_write / memory_delete。
 *
 * 工具定义手写（`parameters` 是完整 JSON Schema，`output.render` 生成模型可见文本），
 * 不 import 任何 `@deepseek-ai/*`；执行层复用 `store.js`，与面板共用命名与上限语义。
 */
import { join } from 'node:path'
import { deleteMemory, isMainName, MAIN_FILE, MEMORY_DIR_LABEL, memoryDirOf, readMemory, readMemoryState, writeMemory } from './store.js'
import { formatBytes } from './render.js'

/**
 * 构造“工具调用 → 项目根目录”解析器。
 * 有 Agent 时以会话工作目录为准；没有 Agent（脚本/测试直调）时退回部署默认目录。
 * @param {{ workingDirectory?: { defaultDirectory?: string, ensure?: (agent: unknown, signal?: AbortSignal) => Promise<string> } }} ctx
 * @returns {(exec: { agent?: { id?: string }, signal?: AbortSignal }) => Promise<string>}
 */
export function createCwdResolver(ctx) {
  const workingDirectory = ctx.workingDirectory
  return async function cwdFor(exec) {
    const agent = exec === undefined || exec === null ? undefined : exec.agent
    if (agent !== undefined && workingDirectory !== undefined && typeof workingDirectory.ensure === 'function') {
      try {
        return await workingDirectory.ensure(agent, exec.signal)
      } catch (error) {
        throw new Error(`dsh-lan-memory: 无法解析当前会话的工作目录：${error instanceof Error ? error.message : String(error)}`)
      }
    }
    const fallback = workingDirectory === undefined ? undefined : workingDirectory.defaultDirectory
    if (typeof fallback === 'string' && fallback.length > 0) return fallback
    throw new Error('dsh-lan-memory: 无法确定项目目录；请在某个项目的会话中调用记忆工具')
  }
}

/**
 * 把内部错误包装成工具失败（保留 code，方便模型识别）。
 * @param {unknown} error 原始错误。
 * @returns {Error}
 */
function toToolFailure(error) {
  if (error !== null && typeof error === 'object' && 'code' in error && typeof error.code === 'string') {
    return new Error(`dsh-lan-memory: ${error.code}: ${error instanceof Error ? error.message : String(error)}`)
  }
  return error instanceof Error ? error : new Error(String(error))
}

/**
 * 归一化工具入参（框架已按 schema 校验，这里只做防御性检查）。
 * @param {unknown} raw 原始入参。
 * @returns {Record<string, unknown>}
 */
function argumentObject(raw) {
  if (raw === null || raw === undefined) return {}
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new Error('dsh-lan-memory: 工具参数必须是对象')
  return /** @type {Record<string, unknown>} */ (raw)
}

/**
 * 构造全部记忆工具定义。
 * @param {ReturnType<typeof import('./config.js').resolveConfig>} config 插件配置。
 * @param {(exec: { agent?: { id?: string }, signal?: AbortSignal }) => Promise<string>} cwdFor 目录解析器。
 * @returns {Array<Record<string, unknown>>}
 */
export function buildMemoryTools(config, cwdFor) {
  const maxBytes = config.maxFileBytes
  return [
    {
      name: 'memory_list',
      description:
        `List the project's long-term memory files stored in ${MEMORY_DIR_LABEL}/. `
        + 'MEMORY.md is the main layer (always-applicable rules); other *.md files are layered memory (topic detail).',
      parameters: { type: 'object', additionalProperties: false, properties: {} },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            projectRoot: { type: 'string' },
            files: {
              type: 'array',
              items: {
                type: 'object',
                additionalProperties: false,
                properties: {
                  name: { type: 'string' },
                  bytes: { type: 'number' },
                  main: { type: 'boolean' },
                },
                required: ['name', 'bytes', 'main'],
              },
            },
          },
          required: ['projectRoot', 'files'],
        },
        render(_args, value) {
          const root = value.projectRoot
          const files = value.files
          const head = memoryDirOf(root)
          if (files.length === 0) return [{ type: 'text', text: `${head}\nNo memory files yet.` }]
          const lines = [head]
          for (const file of files) {
            lines.push(`- ${file.name} (${formatBytes(file.bytes)})${file.main ? ' [main]' : ''}`)
          }
          return [{ type: 'text', text: lines.join('\n') }]
        },
      },
      isConcurrencySafe: () => true,
      async execute(rawArgs, exec) {
        const cwd = await cwdFor(exec)
        try {
          const state = await readMemoryState(cwd, { maxFiles: config.maxFiles })
          return { projectRoot: state.projectRoot, files: state.files.map((file) => ({ name: file.name, bytes: file.bytes, main: file.main })) }
        } catch (error) {
          throw toToolFailure(error)
        }
      },
    },
    {
      name: 'memory_read',
      description:
        `Read one project memory file from ${MEMORY_DIR_LABEL}/. Defaults to MEMORY.md (the main layer). `
        + 'Read a layered file by name when its topic is relevant to the current task.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: {
            type: 'string',
            description: `Memory file name ending in .md. Omit it to read ${MAIN_FILE}.`,
          },
        },
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            path: { type: 'string' },
            content: { type: 'string' },
            bytes: { type: 'number' },
          },
          required: ['name', 'path', 'content', 'bytes'],
        },
        render(_args, value) {
          return [{ type: 'text', text: `${value.path} (${formatBytes(value.bytes)})\n\n${value.content}` }]
        },
      },
      isConcurrencySafe: () => true,
      async execute(rawArgs, exec) {
        const args = argumentObject(rawArgs)
        if (args.name !== undefined && typeof args.name !== 'string') {
          throw new Error('dsh-lan-memory: name 必须是字符串')
        }
        const cwd = await cwdFor(exec)
        try {
          const file = await readMemory(cwd, args.name, { maxBytes })
          return { name: file.name, path: file.path, content: file.content, bytes: file.bytes }
        } catch (error) {
          throw toToolFailure(error)
        }
      },
    },
    {
      name: 'memory_write',
      description:
        `Create or update a project memory file in ${MEMORY_DIR_LABEL}/. Use ${MAIN_FILE} for durable rules that must always apply; `
        + 'use a separate layered file for longer topic detail. mode="replace" (default) replaces the whole file and creates it when absent; '
        + 'mode="append" adds to the end. Keep entries short, durable, and free of secrets.',
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: {
            type: 'string',
            description: `Memory file name ending in .md. Omit it to write ${MAIN_FILE}.`,
          },
          content: { type: 'string', description: 'Full new content (mode=replace) or the text to append (mode=append).' },
          mode: { type: 'string', enum: ['replace', 'append'], description: 'Write mode. Defaults to replace.' },
        },
        required: ['content'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            path: { type: 'string' },
            bytes: { type: 'number' },
            created: { type: 'boolean' },
          },
          required: ['name', 'path', 'bytes', 'created'],
        },
        render(_args, value) {
          const verb = value.created ? 'Created' : 'Updated'
          return [{ type: 'text', text: `${verb} ${value.path} (${formatBytes(value.bytes)})` }]
        },
      },
      isConcurrencySafe: () => false,
      async execute(rawArgs, exec) {
        const args = argumentObject(rawArgs)
        if (typeof args.content !== 'string') throw new Error('dsh-lan-memory: content 必须是字符串')
        if (args.name !== undefined && typeof args.name !== 'string') throw new Error('dsh-lan-memory: name 必须是字符串')
        const mode = args.mode === undefined ? 'replace' : args.mode
        if (mode !== 'replace' && mode !== 'append') throw new Error('dsh-lan-memory: mode 只能是 replace 或 append')
        const cwd = await cwdFor(exec)
        try {
          const result = await writeMemory(cwd, {
            name: args.name,
            content: args.content,
            // 工具语义：整文件写入（缺失即创建）；append 追加。
            mode: mode === 'append' ? 'append' : 'upsert',
            maxBytes,
          })
          return { name: result.name, path: result.path, bytes: result.bytes, created: result.created }
        } catch (error) {
          throw toToolFailure(error)
        }
      },
    },
    {
      name: 'memory_delete',
      description:
        `Delete one layered project memory file from ${MEMORY_DIR_LABEL}/. `
        + `The main layer ${MAIN_FILE} cannot be deleted; clear its content with memory_write instead.`,
      parameters: {
        type: 'object',
        additionalProperties: false,
        properties: {
          name: { type: 'string', description: 'Layered memory file name ending in .md.' },
        },
        required: ['name'],
      },
      output: {
        schema: {
          type: 'object',
          additionalProperties: false,
          properties: {
            name: { type: 'string' },
            path: { type: 'string' },
          },
          required: ['name', 'path'],
        },
        render(_args, value) {
          return [{ type: 'text', text: `Deleted ${value.path}` }]
        },
      },
      isConcurrencySafe: () => false,
      async execute(rawArgs, exec) {
        const args = argumentObject(rawArgs)
        if (typeof args.name !== 'string') throw new Error('dsh-lan-memory: name 必须是字符串')
        if (isMainName(args.name)) throw new Error(`dsh-lan-memory: 主层记忆 ${MAIN_FILE} 不能删除`)
        const cwd = await cwdFor(exec)
        try {
          const result = await deleteMemory(cwd, args.name)
          return { name: result.name, path: join(memoryDirOf(cwd), result.name) }
        } catch (error) {
          throw toToolFailure(error)
        }
      },
    },
  ]
}

/**
 * 注册全部记忆工具。
 * @param {{ tools: { register: (definition: unknown) => () => void } }} ctx 插件上下文。
 * @param {ReturnType<typeof import('./config.js').resolveConfig>} config 插件配置。
 * @returns {() => void} 注销全部工具。
 */
export function registerMemoryTools(ctx, config) {
  const cwdFor = createCwdResolver(ctx)
  const disposers = []
  for (const definition of buildMemoryTools(config, cwdFor)) {
    disposers.push(ctx.tools.register(definition))
  }
  return () => {
    for (const dispose of disposers.reverse()) {
      try {
        dispose()
      } catch {
        /* 注销失败不阻断其余清理 */
      }
    }
  }
}
