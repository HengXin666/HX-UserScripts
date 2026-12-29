// Entry: classify the page, then start the recorder, the guard and, on the home page, HX 推荐

import { classify } from './core/route.js'
import { settings } from './core/store.js'
import { startWatchRecorder, syncAccount } from './runtime/recorder.js'
import { mountRoot } from './ui/dom.js'
import { createDock } from './ui/dock.js'
import { createFeedView } from './ui/feed-view.js'
import { createGuard } from './ui/guard-view.js'
import { createSettingsView } from './ui/settings-view.js'

function main() {
  if (window.top !== window) return
  const root = mountRoot()
  startWatchRecorder()
  // The first batch waits briefly for the blacklist and history sync so it is filtered with them
  const synced = syncAccount().catch(() => {})
  const ready = Promise.race([synced, new Promise((r) => setTimeout(r, 2500))])

  let feed = null
  let dock = null
  let page = null
  const guard = createGuard(root, {
    isHome: () => page === 'home',
    onVerdict: (v, s) => {
      dock?.update(v, s)
      if (v.state === 'done') feed?.close()
    },
  })
  const settingsView = createSettingsView(root, { onFeedChange: () => feed?.refresh(), usageText: () => guard.usageText() })
  GM_registerMenuCommand('HX 推荐: 设置', () => settingsView.open())

  const onRoute = () => {
    const next = classify(location.href)
    if (next === page) return
    page = next
    guard.refresh()
    if (page === 'home') {
      feed ||= createFeedView(root, { openSettings: () => settingsView.open(), ready })
      dock ||= createDock(root, { onToggle: () => guard.verdict().state !== 'done' && feed.toggle() })
      dock.setVisible(true)
      dock.update(guard.verdict(), guard.summary())
      if (settings().autoOpen && guard.verdict().state !== 'done') feed.open()
    } else {
      feed?.close()
      dock?.setVisible(false)
    }
  }
  onRoute()
  // BewlyBewly switches its pages with pushState and ?page=, without a reload
  setInterval(onRoute, 1000)
  GM_registerMenuCommand('HX 推荐: 展开或收起', () => feed?.toggle())
}

main()
