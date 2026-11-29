/**
 * Client 入口：把「记忆」面板与左侧栏图标注册进 DSH 的槽位系统。
 *
 * 工厂本身不产生副作用：所有注册都在 apply 内、由 ctx.effect 持有，
 * 插件卸载/槽位折叠时自动清理。
 * 左侧栏条目的 id 必须与 main 的 key 一致（侧栏据此选中面板）。
 */
import * as React from 'react'
import { en, zh } from './locales.js'
import { MemoryPanel } from './MemoryPanel.jsx'
import { MemoryIcon, Styles } from './ui.jsx'

export const inject = ['slots', 'locale', 'layout']

const NS = 'dsh-memory'
const PANEL_ID = 'dsh-memory'

/**
 * 左侧栏图标：只负责画图标，交互与选中态由侧栏提供。
 * @param {{ size?: number, active?: boolean }} props 宿主传入的图标属性。
 */
function PanelIcon({ size = 16, active = false }) {
  return React.createElement(React.Fragment, null,
    React.createElement(Styles),
    React.createElement('span', {
      style: {
        display: 'inline-flex',
        color: active ? 'var(--dsw-alias-brand-primary)' : 'currentColor',
      },
    }, React.createElement(MemoryIcon, { size })))
}

/**
 * 插件主体。
 * @param {any} ctx DSH 客户端根上下文。
 */
export function apply(ctx) {
  ctx.effect(() => {
    const disposeLocale = ctx.locale.register(NS, { zh, en })
    return () => disposeLocale()
  }, 'dsh-memory: 字典')

  const t = ctx.locale.bind(NS)

  // 左侧栏入口：id 与 main 的 key 一致。
  ctx.effect(() => ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({
    name: 'sidebar.panellist',
    id: PANEL_ID,
    order: 14,
    label: () => t('panel.icon'),
  }, (props) => React.createElement(PanelIcon, props))), 'dsh-memory: 左侧栏入口')

  // 主面板：文件列表 + Markdown 预览/编辑。
  ctx.effect(() => ctx.slots.inject('main', () => ctx.slots.register({
    name: 'main',
    key: PANEL_ID,
  }, (props) => React.createElement(MemoryPanel, { ...props, ctx, t }))), 'dsh-memory: 主面板')
}
