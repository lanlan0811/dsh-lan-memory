/**
 * Host 入口：DSH bundle 的 `apply(ctx, config)`。
 *
 * 职责：
 *  - 自校验 config（非法值抛出，Plugins 页显示激活失败）；
 *  - 注册 4 个 `memory_*` 工具（执行层见 `tools.js`）；
 *  - 在 `agent/created` 时给该 Agent 注册 `project-memory` 动态 prompt 段（`prompt.js`）；
 *  - 等 `webServer` 就绪后注册 4 条 owner-only 路由（`routes.js`，面板的数据源）；
 *  - 生命周期：所有资源都由 ctx.effect 持有，卸载时按注册逆序释放。
 *
 * 运行期不 import 任何 `@deepseek-ai/*`，宿主服务全部经 ctx.get() 可选获取。
 */
import { resolveConfig } from './config.js'
import { memorySectionFor } from './prompt.js'
import { registerMemoryRoutes } from './routes.js'
import { registerMemoryTools } from './tools.js'

/** Host 侧硬依赖：工具注册与工作目录解析。 */
export const inject = ['tools', 'workingDirectory']

/** 注入段的名称与位置（0 之后、PLAN_POLICY 500 之前，紧跟人格设定）。 */
const PROMPT_SECTION_NAME = 'project-memory'
const PROMPT_SECTION_ORDER = 450

/**
 * 插件主体。
 * @param {Record<string, any>} ctx Cordis Host 上下文。
 * @param {unknown} config Loader 行的 config。
 */
export function apply(ctx, config) {
  const resolved = resolveConfig(config)

  ctx.effect(() => {
    /** @type {Array<() => void>} */
    const disposers = []
    const track = (disposer) => {
      if (typeof disposer === 'function') disposers.push(disposer)
    }
    const cleanup = () => {
      for (const dispose of disposers.reverse()) {
        try {
          dispose()
        } catch (error) {
          ctx.logger.debug(`dsh-lan-memory: 释放资源失败：${error instanceof Error ? error.message : String(error)}`)
        }
      }
    }

    try {
      if (resolved.registerTools) track(registerMemoryTools(ctx, resolved))
      track(registerMemoryPromptSection(ctx, resolved))
      // webServer 可能比本插件晚就绪；等它就绪后再注册路由（工具与注入不受影响）。
      track(ctx.inject(['webServer'], (scope) => {
        track(registerMemoryRoutes(scope, resolved))
        return () => {}
      }))
    } catch (error) {
      cleanup()
      throw error
    }
    return cleanup
  }, 'dsh-lan-memory: tools + prompt + routes')
}

/**
 * 从事件实参里找出 `{ agent }` 载荷（兼容单参/多参派发）。
 * @param {unknown[]} args 监听器收到的实参。
 * @returns {Record<string, any> | undefined}
 */
function payloadAgent(args) {
  for (const arg of args) {
    if (arg === null || typeof arg !== 'object') continue
    const agent = /** @type {Record<string, any>} */ (arg).agent
    if (agent !== null && typeof agent === 'object') return agent
  }
  return undefined
}

/**
 * 为一个 Agent 生成主层记忆段；任何失败都只降级为空段。
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {Record<string, any>} agent 宿主 Agent。
 * @param {ReturnType<typeof import('./config.js').resolveConfig>} config 插件配置。
 * @returns {string}
 */
function memorySectionText(ctx, agent, config) {
  try {
    const workingDirectory = ctx.workingDirectory
    let projectRoot
    try {
      projectRoot = typeof workingDirectory?.get === 'function' ? workingDirectory.get(agent.session) : undefined
    } catch {
      projectRoot = undefined
    }
    if (typeof projectRoot !== 'string' || projectRoot.length === 0) projectRoot = workingDirectory?.defaultDirectory
    if (typeof projectRoot !== 'string' || projectRoot.length === 0) return ''
    return memorySectionFor(projectRoot, config)
  } catch (error) {
    ctx.logger.warn(`dsh-lan-memory: 生成主层记忆段失败：${error instanceof Error ? error.message : String(error)}`)
    return ''
  }
}

/**
 * 注册 `agent/created` 监听，在 Agent 作用域挂上动态 prompt 段。
 * 段本身由 agent.ctx 持有（Agent 销毁即释放），插件卸载时再统一清理一次。
 * @param {Record<string, any>} ctx 插件上下文。
 * @param {ReturnType<typeof import('./config.js').resolveConfig>} config 插件配置。
 * @returns {() => void} 注销监听与所有已注册的段。
 */
export function registerMemoryPromptSection(ctx, config) {
  if (!config.injectMainMemory || config.injectMaxBytes <= 0) return () => {}
  /** @type {Map<object, () => void>} */
  const tracked = new Map()

  const listener = (...args) => {
    try {
      const agent = payloadAgent(args)
      if (agent === undefined) return
      const agentCtx = agent.ctx
      const prompt = agentCtx?.systemPrompt
      if (agentCtx === undefined || agentCtx === null || prompt === undefined || typeof prompt.section !== 'function') return
      if (tracked.has(agent)) return
      const sectionDisposer = agentCtx.effect(
        () => prompt.section({
          name: PROMPT_SECTION_NAME,
          order: PROMPT_SECTION_ORDER,
          text: () => memorySectionText(ctx, agent, config),
        }),
        'dsh-lan-memory: 主层记忆段',
      )
      tracked.set(agent, () => {
        try {
          sectionDisposer()
        } catch {
          /* 已随 Agent 作用域释放 */
        }
        tracked.delete(agent)
      })
      // Agent 销毁时从追踪表移除（段本身由 agentCtx 释放）。
      agentCtx.effect(() => () => {
        tracked.delete(agent)
      }, 'dsh-lan-memory: 主层记忆段追踪')
    } catch (error) {
      ctx.logger.warn(`dsh-lan-memory: 注册主层记忆段失败：${error instanceof Error ? error.message : String(error)}`)
    }
  }

  const off = ctx.on('agent/created', listener)
  return () => {
    if (typeof off === 'function') {
      try {
        off()
      } catch {
        /* 忽略 */
      }
    }
    for (const dispose of [...tracked.values()]) {
      try {
        dispose()
      } catch {
        /* 忽略 */
      }
    }
    tracked.clear()
  }
}
