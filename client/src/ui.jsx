/** 面板样式与原创 SVG 图标；颜色一律走宿主主题 token（--dsw-alias-*）。 */
import * as React from 'react'

/**
 * 插件自有样式：三栏工作台（文件索引 / 文档 / 文件信息栏）。
 * 颜色只用 --dsw-alias-*，阴影用中性 rgba；窄窗口下收起信息栏与文件索引。
 */
export const CSS = `
.dshm-panel{position:relative;display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.dshm-toolbar{display:flex;align-items:center;gap:10px;flex:0 0 44px;height:44px;padding:0 10px 0 14px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshm-brand{display:inline-flex;align-items:center;gap:7px;font-size:13px;font-weight:600;letter-spacing:.01em;white-space:nowrap}
.dshm-brand svg{color:var(--dsw-alias-brand-primary)}
.dshm-crumb{display:flex;align-items:center;gap:6px;min-width:0;font-size:11px;color:var(--dsw-alias-label-secondary);opacity:.85}
.dshm-crumb__sep{flex:none;width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-border-l2)}
.dshm-crumb__path{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:10.5px}
.dshm-chip{display:none;align-items:center;gap:6px;max-width:200px;height:26px;padding:0 8px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font:inherit;font-size:11.5px;cursor:pointer}
.dshm-chip>span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-chip svg{flex:none;color:var(--dsw-alias-label-secondary)}
.dshm-toolbar__actions{display:flex;align-items:center;gap:4px;margin-left:auto}
.dshm-iconbtn{display:inline-flex;align-items:center;justify-content:center;width:26px;height:26px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);cursor:pointer}
.dshm-iconbtn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dshm-iconbtn:disabled{opacity:.5;cursor:default}
.dshm-iconbtn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-main{display:grid;grid-template-columns:224px minmax(0,1fr) 236px;flex:1 1 auto;min-height:0}
.dshm-panel .dshm-main.dshm-main--bare{grid-template-columns:minmax(0,1fr)}
.dshm-side{display:flex;flex-direction:column;min-width:0;background:var(--dsw-alias-bg-layer-1);border-right:1px solid var(--dsw-alias-border-l1)}
.dshm-search{position:relative;margin:10px 8px 2px}
.dshm-search svg{position:absolute;left:8px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-secondary);pointer-events:none}
.dshm-search input{width:100%;height:26px;padding:0 8px 0 24px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:11.5px;outline:none;box-sizing:border-box}
.dshm-search input::placeholder{color:var(--dsw-alias-label-secondary);opacity:.8}
.dshm-search input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-scroll{flex:1 1 auto;min-height:0;overflow:auto;padding:4px 6px 8px}
.dshm-group{display:flex;align-items:center;justify-content:space-between;padding:12px 8px 4px;font-size:10.5px;letter-spacing:.03em;color:var(--dsw-alias-label-secondary);opacity:.85}
.dshm-count{font-variant-numeric:tabular-nums;font-size:10px;opacity:.8}
.dshm-row{display:flex;align-items:center;gap:7px;width:100%;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.dshm-row svg{flex:none;color:var(--dsw-alias-label-secondary)}
.dshm-row:hover{background:var(--dsw-alias-bg-layer-2)}
.dshm-row[aria-current="true"]{background:var(--dsw-alias-bg-layer-2);box-shadow:inset 2px 0 0 var(--dsw-alias-brand-primary);font-weight:500}
.dshm-row[aria-current="true"] svg{color:var(--dsw-alias-brand-primary)}
.dshm-row:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dshm-row__name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-dot{flex:none;width:5px;height:5px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.dshm-side-foot{flex:none;padding:6px 10px 10px;border-top:1px solid var(--dsw-alias-border-l1)}
.dshm-new{display:flex;align-items:center;gap:6px;width:100%;height:28px;padding:0 8px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer}
.dshm-new:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary)}
.dshm-new:disabled{opacity:.5;cursor:default}
.dshm-new:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dshm-newrow-wrap{display:flex;flex-direction:column;gap:4px}
.dshm-newrow{display:flex;align-items:center;gap:4px}
.dshm-newrow input{flex:1 1 auto;min-width:0;height:26px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:11.5px;outline:none;box-sizing:border-box}
.dshm-newrow input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-newrow__hint{font-size:10.5px;line-height:1.4;color:var(--dsw-alias-state-error-primary)}
.dshm-doc{display:flex;flex-direction:column;min-width:0;min-height:0}
.dshm-head{display:flex;align-items:center;gap:8px;flex:0 0 46px;height:46px;padding:0 24px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshm-name{max-width:40%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13.5px;font-weight:600;letter-spacing:.01em}
.dshm-meta{display:flex;align-items:center;gap:6px;min-width:0;font-size:10.5px;white-space:nowrap;color:var(--dsw-alias-label-secondary);opacity:.9;font-variant-numeric:tabular-nums}
.dshm-meta__sep{flex:none;width:3px;height:3px;border-radius:50%;background:var(--dsw-alias-border-l2)}
.dshm-meta__saved{color:var(--dsw-alias-state-success-primary);opacity:1}
.dshm-head-actions{display:flex;align-items:center;gap:6px;margin-left:auto}
.dshm-seg{display:inline-flex;gap:1px;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-layer-2)}
.dshm-seg button{height:22px;padding:0 9px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;cursor:pointer}
.dshm-seg button[aria-pressed="true"]{background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font-weight:500;box-shadow:0 1px 2px rgba(0,0,0,.12)}
.dshm-seg button:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:26px;padding:0 10px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11.5px;white-space:nowrap;cursor:pointer}
.dshm-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dshm-btn:disabled{opacity:.5;cursor:default}
.dshm-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-btn--accent{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.dshm-btn--accent:hover{background:transparent;color:var(--dsw-alias-brand-primary)}
.dshm-btn--danger{color:var(--dsw-alias-state-error-primary)}
.dshm-btn--ghost{border-color:transparent}
.dshm-head-delete{display:none}
.dshm-alert{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:7px 24px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:11.5px}
.dshm-alert--warn{color:var(--dsw-alias-state-warn-primary)}
.dshm-alert--error{color:var(--dsw-alias-state-error-primary)}
.dshm-alert__title{font-weight:500}
.dshm-alert .dshm-btn{height:24px;font-size:11px}
.dshm-body{flex:1 1 auto;min-height:0;overflow:auto;padding:24px 24px 34px;-webkit-mask-image:linear-gradient(to bottom,#000 94%,transparent)}
.dshm-md{max-width:760px;font-size:13px;line-height:1.75;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dshm-md-h{margin:22px 0 8px;font-weight:600;line-height:1.4}
.dshm-md-h1{margin:0 0 3px;font-size:19px;letter-spacing:-.01em}
.dshm-md-h2{font-size:13.5px}
.dshm-md-h3{font-size:13px}
.dshm-md-h4,.dshm-md-h5,.dshm-md-h6{font-size:12.5px}
.dshm-md-p{margin:.5em 0}
.dshm-md-ul,.dshm-md-ol{margin:0;padding-left:17px}
.dshm-md-li{margin:5px 0}
.dshm-md-li::marker{color:var(--dsw-alias-border-l2)}
.dshm-md-quote{margin:.7em 0;padding:.1em 0 .1em 12px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.dshm-md-pre{position:relative;margin:.7em 0;padding:12px 14px;border-radius:8px;background:var(--dsw-alias-bg-layer-2);overflow:auto}
.dshm-md-code{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11.5px;line-height:1.6;white-space:pre}
.dshm-md-lang{position:absolute;top:5px;right:10px;font-size:10px;color:var(--dsw-alias-label-secondary);text-transform:lowercase}
.dshm-md-code-inline{padding:1px 4px;border-radius:3px;background:var(--dsw-alias-bg-layer-2);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:11px;white-space:pre-wrap;overflow-wrap:anywhere}
.dshm-md-table-wrap{margin:.7em 0;overflow-x:auto}
.dshm-md-table{border-collapse:collapse;font-size:12px}
.dshm-md-table th,.dshm-md-table td{padding:5px 10px;border:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top}
.dshm-md-table th{background:var(--dsw-alias-bg-layer-2);font-weight:600}
.dshm-md-hr{margin:1.1em 0;border:0;border-top:1px solid var(--dsw-alias-border-l1)}
.dshm-md-task{margin:0 6px 0 0;vertical-align:-1px;accent-color:var(--dsw-alias-brand-primary)}
.dshm-md a{color:var(--dsw-alias-brand-primary);text-decoration:none}
.dshm-md a:hover{text-decoration:underline}
.dshm-editor{display:flex;flex:1 1 auto;min-height:0;padding:16px 24px 10px}
.dshm-editor textarea{flex:1 1 auto;width:100%;min-height:0;padding:14px 16px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.7;outline:none;resize:none;box-sizing:border-box}
.dshm-editor textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-edit-hint{padding:0 24px 12px;font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.85}
.dshm-rail{display:flex;flex-direction:column;min-width:0;overflow:auto;background:var(--dsw-alias-bg-layer-1);border-left:1px solid var(--dsw-alias-border-l1)}
.dshm-rail-block{padding:14px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshm-rail-label{display:flex;align-items:center;justify-content:space-between;margin-bottom:9px;font-size:10.5px;letter-spacing:.04em;color:var(--dsw-alias-label-secondary);opacity:.85}
.dshm-facts{margin:0;display:flex;flex-direction:column;gap:8px}
.dshm-facts>div{display:flex;align-items:baseline;gap:8px}
.dshm-facts dt{flex:none;width:44px;font-size:10.5px;color:var(--dsw-alias-label-secondary);opacity:.8}
.dshm-facts dd{margin:0 0 0 auto;min-width:0;font-size:11px;text-align:right;font-variant-numeric:tabular-nums}
.dshm-facts .dshm-fact-path{flex-direction:column;align-items:flex-start;gap:3px}
.dshm-facts .dshm-fact-path dd{margin-left:0;text-align:left;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:9.8px;line-height:1.55;word-break:break-all;color:var(--dsw-alias-label-secondary)}
.dshm-mini{display:flex;align-items:center;gap:6px;width:100%;padding:5px 6px;border:0;border-radius:5px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;text-align:left;cursor:pointer}
.dshm-mini svg{flex:none;color:var(--dsw-alias-label-secondary)}
.dshm-mini:hover{background:var(--dsw-alias-bg-layer-2)}
.dshm-mini:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dshm-mini--new{color:var(--dsw-alias-label-secondary)}
.dshm-mini--new:hover{color:var(--dsw-alias-brand-primary)}
.dshm-mini__size{margin-left:auto;font-size:10px;color:var(--dsw-alias-label-secondary);opacity:.8}
.dshm-hint{display:flex;gap:7px;font-size:10.3px;line-height:1.65;color:var(--dsw-alias-label-secondary);opacity:.9}
.dshm-hint svg{flex:none;margin-top:1px}
.dshm-rail-foot{margin-top:auto;padding:12px 16px 14px;border-top:1px solid var(--dsw-alias-border-l1)}
.dshm-danger{width:100%;height:28px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:transparent;color:var(--dsw-alias-state-error-primary);font:inherit;font-size:11px;cursor:pointer}
.dshm-danger:hover{background:var(--dsw-alias-bg-layer-2)}
.dshm-danger:disabled{opacity:.5;cursor:default}
.dshm-danger:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-foot-note{margin-top:7px;font-size:10px;text-align:center;color:var(--dsw-alias-label-secondary);opacity:.8}
.dshm-empty{display:flex;flex:1 1 auto;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:28px;text-align:center;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dshm-empty__title{font-size:13.5px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dshm-empty__hint{max-width:380px;line-height:1.7}
.dshm-scrim{display:none}
/* 面板自身宽度驱动的响应式（ResizeObserver 打 class，避免窗口宽度与面板宽度不一致） */
.dshm-panel--compact .dshm-rail{display:none}
.dshm-panel--compact .dshm-main{grid-template-columns:224px minmax(0,1fr)}
.dshm-panel--compact .dshm-head-delete{display:inline-flex}
.dshm-panel--narrow .dshm-main{grid-template-columns:minmax(0,1fr)}
.dshm-panel--narrow .dshm-side{position:absolute;top:44px;bottom:0;left:0;z-index:30;width:280px;transform:translateX(-100%);transition:transform .16s ease;box-shadow:0 8px 24px rgba(0,0,0,.18)}
.dshm-panel--narrow .dshm-side--open{transform:none}
.dshm-panel--narrow .dshm-crumb{display:none}
.dshm-panel--narrow .dshm-chip{display:inline-flex}
.dshm-panel--narrow .dshm-head{flex-wrap:wrap;height:auto;min-height:46px;padding:6px 16px;row-gap:6px}
.dshm-panel--narrow .dshm-name{max-width:60%}
.dshm-panel--narrow .dshm-head-actions{margin-left:0;width:100%;justify-content:flex-end}
.dshm-panel--narrow .dshm-body{padding:20px 16px 30px}
.dshm-panel--narrow .dshm-editor{padding:12px 16px 8px}
.dshm-panel--narrow .dshm-edit-hint{padding:0 16px 12px}
.dshm-panel--narrow .dshm-alert{padding:7px 16px}
.dshm-panel--narrow .dshm-scrim{display:block;position:absolute;top:44px;right:0;bottom:0;left:0;z-index:25;background:rgba(0,0,0,.18)}
`

/** 注入一次样式；重复挂载只会多一个同内容 style 元素。 */
export function Styles() {
  return React.createElement('style', { 'data-dsh-lan-memory': 'styles' }, CSS)
}

/**
 * 通用描边图标容器。
 * @param {{ size?: number, children?: any, [key: string]: any }} props
 */
function Glyph({ size = 16, children, ...rest }) {
  return React.createElement('svg', {
    width: size,
    height: size,
    viewBox: '0 0 16 16',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 1.5,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    ...rest,
  }, children)
}

/** 记忆（叠层文档）图标：左侧栏入口、工具栏与面板标题共用。 */
export function MemoryIcon({ size = 16 }) {
  return React.createElement(Glyph, { size },
    React.createElement('path', { d: 'M5.2 3.4h4.6l2.2 2.2v6.2a1.3 1.3 0 0 1-1.3 1.3H5.2a1.3 1.3 0 0 1-1.3-1.3V4.7a1.3 1.3 0 0 1 1.3-1.3z' }),
    React.createElement('path', { d: 'M9.4 3.4v2.2h2.2' }),
    React.createElement('path', { d: 'M6.2 8h3.6M6.2 10h2.6' }))
}

/** 单个记忆文件图标。 */
export function DocIcon({ size = 13 }) {
  return React.createElement(Glyph, { size },
    React.createElement('path', { d: 'M5.2 3.4h4.6l2.2 2.2v6.2a1.3 1.3 0 0 1-1.3 1.3H5.2a1.3 1.3 0 0 1-1.3-1.3V4.7a1.3 1.3 0 0 1 1.3-1.3z' }),
    React.createElement('path', { d: 'M9.4 3.4v2.2h2.2' }))
}

/** 刷新图标。 */
export function RefreshIcon({ size = 15 }) {
  return React.createElement(Glyph, { size },
    React.createElement('path', { d: 'M13 8a5 5 0 1 1-1.6-3.7' }),
    React.createElement('path', { d: 'M13.2 2.4v2.9h-2.9' }))
}

/** 新建图标。 */
export function PlusIcon({ size = 14 }) {
  return React.createElement(Glyph, { size }, React.createElement('path', { d: 'M8 3.2v9.6M3.2 8h9.6' }))
}

/** 删除图标。 */
export function TrashIcon({ size = 14 }) {
  return React.createElement(Glyph, { size },
    React.createElement('path', { d: 'M3.4 4.6h9.2' }),
    React.createElement('path', { d: 'M6.4 4.6V3.4h3.2v1.2' }),
    React.createElement('path', { d: 'M4.9 4.6l.6 7.9h5l.6-7.9' }))
}

/** 搜索图标。 */
export function SearchIcon({ size = 13 }) {
  return React.createElement(Glyph, { size },
    React.createElement('circle', { cx: 7, cy: 7, r: 3.6 }),
    React.createElement('path', { d: 'M9.7 9.7 13 13' }))
}

/** 下拉箭头（窄窗口文件选择器）。 */
export function ChevronDownIcon({ size = 13 }) {
  return React.createElement(Glyph, { size }, React.createElement('path', { d: 'M4.6 6.4 8 9.8l3.4-3.4' }))
}

/** 锁（记忆不进入 Git 的提示）。 */
export function LockIcon({ size = 11 }) {
  return React.createElement(Glyph, { size },
    React.createElement('rect', { x: 3.6, y: 7, width: 8.8, height: 6.2, rx: 1.4 }),
    React.createElement('path', { d: 'M5.8 7V5.2a2.2 2.2 0 0 1 4.4 0V7' }))
}
