// Entry: classify the page, then start the recorder, the guard and, on the home page, HX 推荐

import { classify } from './core/route.js'
import { settings } from './core/store.js'
import { startWatchRecorder, syncAccount } from './runtime/recorder.js'
import { createBewlyTab, findBewlyHome, isBewlyPage } from './ui/bewly.js'
import { mountRoot } from './ui/dom.js'
import { createDock } from './ui/dock.js'
import { createFeedView } from './ui/feed-view.js'
import { createGuard } from './ui/guard-view.js'
import { createSettingsView } from './ui/settings-view.js'

// How long to wait for BewlyBewly's home tabs before falling back to the overlay
const BEWLY_WAIT_MS = 6000

function main() {
  if (window.top !== window) return
  const root = mountRoot()
  startWatchRecorder()
  // The first batch waits briefly for the blacklist and history sync so it is filtered with them
  const synced = syncAccount().catch(() => {})
  const ready = Promise.race([synced, new Promise((r) => setTimeout(r, 2500))])
  const startedAt = Date.now()

  let feed = null
  let tab = null
  let dock = null
  let page = null
  const guard = createGuard(root, {
    isHome: () => page === 'home',
    onVerdict: (v, s) => {
      dock?.update(v, s)
      if (v.state === 'done') show(false)
    },
  })
  const settingsView = createSettingsView(root, { onFeedChange: () => feed?.refresh(), usageText: () => guard.usageText() })
  GM_registerMenuCommand('HX 推荐: 设置', () => settingsView.open())

  function show(on) {
    if (on && guard.verdict().state === 'done') return
    if (tab) tab.set(on)
    else if (on) feed?.open()
    else feed?.close()
  }

  const isOpen = () => (tab ? tab.isActive() : !!feed?.isOpen())
  const feedOpts = { openSettings: () => settingsView.open(), ready }

  // On BewlyBewly the feed becomes a home tab; elsewhere (or when Bewly keeps the original homepage) it is an overlay
  let wantOpen = false
  function ensureFeed() {
    if (!feed) {
      if (findBewlyHome()) {
        const inner = mountRoot('hx-bili-feed', null)
        inner.host.hidden = true
        feed = createFeedView(inner, { ...feedOpts, inline: true })
        tab = createBewlyTab(inner.host, { label: 'HX 推荐', onChange: (on) => (on ? feed.open() : feed.close()) })
      } else if (isBewlyPage() && Date.now() - startedAt < BEWLY_WAIT_MS) return
      else feed = createFeedView(root, feedOpts)
    }
    if (tab && !tab.attach()) return
    if (wantOpen) {
      wantOpen = false
      show(true)
    }
  }

  const onRoute = () => {
    const next = classify(location.href)
    if (next !== page) {
      page = next
      guard.refresh()
      if (page === 'home') {
        dock ||= createDock(root, { onToggle: () => show(!isOpen()) })
        dock.update(guard.verdict(), guard.summary())
        wantOpen = settings().autoOpen
      } else show(false)
      dock?.setVisible(page === 'home')
    }
    if (page === 'home') ensureFeed()
  }
  onRoute()
  // BewlyBewly switches its pages with pushState and ?page=, without a reload, and mounts its home tabs late
  setInterval(onRoute, 1000)
  GM_registerMenuCommand('HX 推荐: 展开或收起', () => show(!isOpen()))
}

main()
