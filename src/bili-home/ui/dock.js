// Floating entry on the home page: toggles HX 推荐 and shows today's usage as a ring

import { settings } from '../core/store.js'
import { h } from './dom.js'

export function createDock(root, { onToggle }) {
  const arc = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  const ring = h('span', { class: 'ring', 'aria-hidden': 'true' })
  ring.innerHTML =
    '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="9" fill="none" stroke="var(--border)" stroke-width="3"/></svg>'
  for (const [k, v] of Object.entries({
    cx: 12,
    cy: 12,
    r: 9,
    fill: 'none',
    'stroke-width': 3,
    'stroke-linecap': 'round',
    transform: 'rotate(-90 12 12)',
  }))
    arc.setAttribute(k, v)
  arc.setAttribute('stroke', 'var(--hx-bili-accent)')
  arc.setAttribute('stroke-dasharray', `0 ${2 * Math.PI * 9}`)
  ring.querySelector('svg').append(arc)
  const label = h('span', {}, 'HX 推荐')
  const button = h('button', { class: 'btn dock-main', onclick: onToggle, 'aria-label': '展开或收起 HX 推荐' }, ring, label)
  const dock = h('div', { class: 'dock' }, button)
  root.append(dock)

  return {
    update(verdict, summary) {
      const cfg = settings().guard
      const frac = cfg.enabled && cfg.dailyMin ? Math.min(1, summary.totalSec / (cfg.dailyMin * 60)) : 0
      const len = 2 * Math.PI * 9
      arc.setAttribute('stroke-dasharray', `${frac * len} ${len}`)
      arc.setAttribute('stroke', verdict.state === 'warn' ? 'var(--warning)' : 'var(--hx-bili-accent)')
      button.title = `今天已用 ${Math.round(summary.totalSec / 60)} 分钟`
    },
    setVisible(v) {
      dock.hidden = !v
    },
  }
}
