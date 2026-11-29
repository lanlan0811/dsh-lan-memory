/** 面板样式与原创 SVG 图标；颜色一律走宿主主题 token（--dsw-alias-*）。 */
import * as React from 'react'

/** 插件自有样式；随组件挂载，卸载即移除。 */
export const CSS = `
.dshm-panel{display:flex;flex-direction:column;height:100%;min-height:0;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary)}
.dshm-topbar{display:flex;align-items:center;gap:10px;flex:0 0 40px;height:40px;padding:0 14px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-1)}
.dshm-topbar__title{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;white-space:nowrap}
.dshm-topbar__path{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshm-topbar__actions{display:flex;align-items:center;gap:4px;margin-left:auto}
.dshm-main{display:flex;flex:1 1 auto;min-height:0}
.dshm-side{display:flex;flex-direction:column;flex:0 0 240px;min-width:0;border-right:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-base)}
.dshm-search{position:relative;margin:8px 8px 2px}
.dshm-search input{width:100%;height:28px;padding:0 8px 0 28px;border:1px solid var(--dsw-alias-border-l1);border-radius:7px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;outline:none;box-sizing:border-box}
.dshm-search input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-search__icon{position:absolute;left:8px;top:50%;transform:translateY(-50%);color:var(--dsw-alias-label-secondary);pointer-events:none;display:inline-flex}
.dshm-list{flex:1 1 auto;min-height:0;overflow:auto;padding:6px 6px 12px}
.dshm-group{padding:10px 8px 4px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshm-file{display:flex;align-items:center;gap:6px;width:100%;padding:6px 8px;border:0;border-radius:7px;background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:left;cursor:pointer}
.dshm-file:hover{background:var(--dsw-alias-bg-layer-2)}
.dshm-file:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:-2px}
.dshm-file[aria-current="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-brand-primary);font-weight:500}
.dshm-file__icon{display:inline-flex;flex:none;color:var(--dsw-alias-label-secondary)}
.dshm-file[aria-current="true"] .dshm-file__icon{color:var(--dsw-alias-brand-primary)}
.dshm-file__name{flex:1 1 auto;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-file__dirty{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.dshm-side__foot{flex:0 0 auto;padding:6px 8px 10px;border-top:1px solid var(--dsw-alias-border-l1)}
.dshm-newrow{display:flex;gap:4px;align-items:center}
.dshm-newrow-wrap{display:flex;flex-direction:column;gap:4px}
.dshm-newrow__hint{font-size:11px;line-height:1.4;color:var(--dsw-alias-state-error-primary)}
.dshm-newrow input{flex:1 1 auto;min-width:0;height:26px;padding:0 7px;border:1px solid var(--dsw-alias-border-l1);border-radius:6px;background:var(--dsw-alias-bg-base);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;outline:none;box-sizing:border-box}
.dshm-newrow input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-content{display:flex;flex-direction:column;flex:1 1 auto;min-width:0;min-height:0}
.dshm-doc-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap;flex:0 0 auto;padding:10px 16px;border-bottom:1px solid var(--dsw-alias-border-l1)}
.dshm-doc-title{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-doc-meta{font-size:11px;color:var(--dsw-alias-label-secondary);white-space:nowrap}
.dshm-doc-actions{display:flex;align-items:center;gap:6px;margin-left:auto}
.dshm-tabs{display:inline-flex;gap:2px;padding:2px;border:1px solid var(--dsw-alias-border-l1);border-radius:8px}
.dshm-tab{height:24px;padding:0 10px;border:0;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer}
.dshm-tab:hover{color:var(--dsw-alias-label-primary)}
.dshm-tab[aria-pressed="true"]{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dshm-tab:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-btn{display:inline-flex;align-items:center;justify-content:center;gap:4px;height:26px;min-width:26px;padding:0 8px;border:1px solid transparent;border-radius:6px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.dshm-btn:hover{background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-primary)}
.dshm-btn:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-btn:disabled{opacity:.5;cursor:default}
.dshm-btn:disabled:hover{background:transparent;color:var(--dsw-alias-label-secondary)}
.dshm-btn--accent{color:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary)}
.dshm-btn--accent:hover{color:var(--dsw-alias-brand-primary)}
.dshm-btn--danger{color:var(--dsw-alias-state-error-primary)}
.dshm-body{flex:1 1 auto;min-height:0;overflow:auto;padding:18px 24px 40px}
.dshm-editor{display:flex;flex:1 1 auto;min-height:0;padding:12px 16px 16px}
.dshm-editor textarea{flex:1 1 auto;width:100%;min-height:0;resize:none;padding:12px 14px;border:1px solid var(--dsw-alias-border-l1);border-radius:10px;background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.6;outline:none;box-sizing:border-box}
.dshm-editor textarea:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:1px}
.dshm-editor__hint{padding:0 18px 12px;font-size:11px;color:var(--dsw-alias-label-secondary)}
.dshm-empty{display:flex;flex:1 1 auto;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:32px;text-align:center;color:var(--dsw-alias-label-secondary);font-size:12px}
.dshm-empty__title{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dshm-empty__hint{max-width:420px;line-height:1.7}
.dshm-status{display:flex;align-items:center;gap:8px;flex:0 0 auto;padding:7px 16px;border-top:1px solid var(--dsw-alias-border-l1);font-size:11px;color:var(--dsw-alias-label-secondary);min-height:18px}
.dshm-status__dirty{display:inline-flex;align-items:center;gap:5px;color:var(--dsw-alias-state-warn-primary)}
.dshm-status__dirty::before{content:"";width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-warn-primary)}
.dshm-status__error{color:var(--dsw-alias-state-error-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dshm-conflict{display:flex;align-items:center;gap:8px;flex-wrap:wrap;flex:0 0 auto;padding:8px 16px;border-bottom:1px solid var(--dsw-alias-border-l1);background:var(--dsw-alias-bg-layer-2);font-size:12px}
.dshm-conflict__title{font-weight:500}
.dshm-inline-confirm{display:inline-flex;align-items:center;gap:6px}
.dshm-md{font-size:13px;line-height:1.75;max-width:860px;color:var(--dsw-alias-label-primary);overflow-wrap:anywhere}
.dshm-md-h{margin:1.2em 0 .5em;font-weight:600;line-height:1.4}
.dshm-md-h1{font-size:1.55em}
.dshm-md-h2{font-size:1.35em}
.dshm-md-h3{font-size:1.18em}
.dshm-md-h4{font-size:1.06em}
.dshm-md-h5,.dshm-md-h6{font-size:1em}
.dshm-md-p{margin:.55em 0}
.dshm-md-ul,.dshm-md-ol{margin:.45em 0;padding-left:1.5em}
.dshm-md-li{margin:.2em 0}
.dshm-md-li>p{margin:.15em 0}
.dshm-md-quote{margin:.7em 0;padding:.1em 0 .1em 12px;border-left:3px solid var(--dsw-alias-border-l2);color:var(--dsw-alias-label-secondary)}
.dshm-md-pre{position:relative;margin:.7em 0;padding:12px 14px;border-radius:9px;background:var(--dsw-alias-bg-layer-2);overflow:auto}
.dshm-md-code{margin:0;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;line-height:1.6;white-space:pre}
.dshm-md-lang{position:absolute;top:5px;right:10px;font-size:10px;color:var(--dsw-alias-label-secondary);text-transform:lowercase}
.dshm-md-code-inline{padding:1px 5px;border-radius:4px;background:var(--dsw-alias-bg-layer-2);font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:.92em}
.dshm-md-table-wrap{margin:.7em 0;overflow-x:auto}
.dshm-md-table{border-collapse:collapse;font-size:12px}
.dshm-md-table th,.dshm-md-table td{padding:5px 10px;border:1px solid var(--dsw-alias-border-l1);text-align:left;vertical-align:top}
.dshm-md-table th{background:var(--dsw-alias-bg-layer-2);font-weight:600}
.dshm-md-hr{margin:1.1em 0;border:0;border-top:1px solid var(--dsw-alias-border-l1)}
.dshm-md-task{margin:0 6px 0 0;vertical-align:-1px;accent-color:var(--dsw-alias-brand-primary)}
.dshm-md a{color:var(--dsw-alias-brand-primary);text-decoration:none}
.dshm-md a:hover{text-decoration:underline}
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
    strokeWidth: 1.4,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    focusable: false,
    ...rest,
  }, children)
}

/** 记忆（叠层文档）图标：左侧栏入口与面板标题共用。 */
export function MemoryIcon({ size = 16 }) {
  return React.createElement(Glyph, { size },
    React.createElement('path', { d: 'M5.4 3.4h5.3l2.1 2.1v5.3a1.6 1.6 0 0 1-1.6 1.6H5.4a1.6 1.6 0 0 1-1.6-1.6V5a1.6 1.6 0 0 1 1.6-1.6z' }),
    React.createElement('path', { d: 'M10.7 3.4v2.1h2.1' }),
    React.createElement('path', { d: 'M6.4 8.1h4.2M6.4 10.2h2.8' }))
}

/** 单个记忆文件图标。 */
export function DocIcon({ size = 13 }) {
  return React.createElement(Glyph, { size },
    React.createElement('path', { d: 'M5.6 3.4h4.9l2 2v5.2a1.5 1.5 0 0 1-1.5 1.5H5.6a1.5 1.5 0 0 1-1.5-1.5V4.9a1.5 1.5 0 0 1 1.5-1.5z' }),
    React.createElement('path', { d: 'M10.5 3.4v2h2' }),
    React.createElement('path', { d: 'M6.5 8h3.9M6.5 10h2.6' }))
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
