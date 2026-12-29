// Shadow-root host, element builder, icons and toast

import { TOKENS_CSS } from './tokens.js'
import { STYLES_CSS } from './styles.js'

export function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v)
    else if (k === 'class') el.className = v
    else if (k === 'html') el.innerHTML = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c))
  return el
}

const PATHS = {
  thumbDown: 'M10 15v4a3 3 0 0 0 3 3l4-9V2H5.7a2 2 0 0 0-2 1.7l-1.4 9A2 2 0 0 0 4.3 15zm7-13h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3',
  userX: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m8-3 5 5m0-5-5 5',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2',
  x: 'M18 6 6 18M6 6l12 12',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-1',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
}

export function icon(name) {
  const span = document.createElement('span')
  span.style.display = 'inline-flex'
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`
  return span
}

function isDark() {
  const cls = document.documentElement.classList
  if (cls.contains('dark') || cls.contains('bili_dark')) return true
  if (cls.contains('light')) return false
  return matchMedia('(prefers-color-scheme: dark)').matches
}

// A host with its own shadow root; adoptedStyleSheets are not subject to the page's style-src CSP
// parent null leaves the host detached for the caller to place
export function mountRoot(tag = 'hx-bili-home', parent = document.documentElement) {
  const host = document.createElement(tag)
  const root = host.attachShadow({ mode: 'open' })
  const css = TOKENS_CSS + STYLES_CSS
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [sheet]
  } catch {
    root.append(h('style', {}, css))
  }
  const syncTheme = () => {
    host.classList.toggle('hx-dark', isDark())
    const bar = document.querySelector('.bili-header__bar, #bewly-top-bar, .top-bar, #biliMainHeader')
    const top = bar ? Math.round(bar.getBoundingClientRect().bottom) : 0
    host.style.setProperty('--hx-bili-top', `${top > 0 && top < 200 ? top : 64}px`)
  }
  syncTheme()
  new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTheme)
  setTimeout(syncTheme, 1500)
  parent?.append(host)
  return root
}

export function toast(root, text, action) {
  root.querySelector('.toast')?.remove()
  const el = h('div', { class: 'toast', role: 'status' }, text)
  if (action) el.append(h('button', { class: 'btn ghost', onclick: () => (el.remove(), action.run()) }, action.label))
  root.append(el)
  setTimeout(() => el.remove(), action ? 6000 : 2800)
}
