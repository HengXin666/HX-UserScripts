// The HX 推荐 feed: its own grid, so filtering never empties someone else's page; a Bewly tab or a full-page overlay

import { RULES, makeContext } from '../core/rules.js'
import { createFeedEngine } from '../core/feed-engine.js'
import { read, settings } from '../core/store.js'
import { count, duration, timeSince } from '../core/format.js'
import { createAppSource, createFallbackSource, createWebSource, webLogin } from '../bili/feed-source.js'
import { WEB_REASONS, autoAuth, block, buvid, dislike, noteImpressions } from '../runtime/actions.js'
import { h, icon, toast } from './dom.js'

const LABELS = Object.fromEntries(RULES.map((r) => [r.id, r.label]))

function recentlyWatched(history, days) {
  const since = Date.now() - days * 86400000
  return Object.keys(history).filter((bvid) => (history[bvid].at || 0) >= since)
}

// Picks the source on the first page, after the App authorization (if any) is in place; the label names the account in use
function chooseSource(cfg, setLabel) {
  let fetchPage = null
  return async () => {
    if (!fetchPage) {
      const auth = cfg.source === 'web' ? null : await autoAuth()
      if (cfg.source === 'web' || (cfg.source === 'auto' && !auth)) {
        fetchPage = createWebSource()
        const page = await fetchPage()
        const login = await webLogin().catch(() => '')
        setLabel(login ? `网页推荐 · ${login}` : '网页推荐 · 未登录')
        return page
      }
      fetchPage = createAppSource({ accessKey: auth?.accessKey || '', mid: auth?.mid || '', buvid: buvid() })
      setLabel(auth ? `App 推荐 · UID ${auth.mid}` : 'App 推荐 · 游客')
    }
    return fetchPage()
  }
}

function stats(item) {
  const since = item.pubdate ? timeSince(item.pubdate * 1000) : item.since
  return [
    item.views !== '' && h('span', {}, `${count(item.views)}播放`),
    item.danmaku !== '' && h('span', {}, `${count(item.danmaku)}弹幕`),
    since && h('time', item.pubdate ? { datetime: new Date(item.pubdate * 1000).toISOString() } : {}, since),
  ].filter(Boolean)
}

export function createFeedView(root, { openSettings, ready, inline = false }) {
  let engine
  let shown
  let loading = false
  let failed = false
  let refilled = 0
  let fellBack = 0

  const chip = h('span', { class: 'chip accent' })
  const status = h('div', { class: 'status', 'aria-live': 'polite' })
  const grid = h('div', { class: 'grid' })
  const sentinel = h('div', { class: 'sentinel' })
  const panel = h(
    'section',
    { class: inline ? 'feed inline' : 'feed', hidden: true, 'aria-label': 'HX 推荐' },
    h(
      'div',
      { class: 'bar' },
      h('h1', {}, 'HX 推荐'),
      chip,
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost', onclick: () => refresh(), title: '换一批' }, icon('refresh'), '换一批'),
      h('button', { class: 'btn ghost icon-btn', onclick: () => openSettings(), title: '设置', 'aria-label': '设置' }, icon('gear')),
      !inline &&
        h('button', { class: 'btn ghost icon-btn', onclick: () => close(), title: '收起, 回到原首页', 'aria-label': '收起' }, icon('x')),
    ),
    status,
    grid,
    sentinel,
  )
  root.append(panel)

  new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && !failed && loadMore(), {
    root: inline ? null : panel,
    rootMargin: '600px',
  }).observe(sentinel)
  sentinel.addEventListener('click', () => failed && ((failed = false), loadMore()))

  function context() {
    return makeContext({
      settings: settings(),
      blocks: read('blocks', {}),
      dislikes: read('dislikes', {}),
      watched: recentlyWatched(read('history', {}), settings().watchedDays),
      impressions: read('impressions', {}),
      shown,
    })
  }

  function refresh() {
    const cfg = settings()
    chip.textContent = cfg.source === 'web' ? '网页推荐' : 'App 推荐'
    shown = new Set()
    refilled = 0
    const [lo, hi] = cfg.pageDelayMs
    engine = createFeedEngine({
      fetchPage: chooseSource(cfg, (label) => (chip.textContent = label)),
      fallbackPage: createFallbackSource(),
      context,
      minBatch: cfg.minBatch,
      maxRounds: cfg.maxRounds,
      pageDelay: () => lo + Math.random() * (hi - lo),
    })
    grid.replaceChildren()
    panel.scrollTop = 0
    failed = false
    loadMore()
  }

  function renderStatus() {
    const parts = Object.entries(engine.stats)
      .filter(([, n]) => n)
      .map(([id, n]) => `${LABELS[id]} ${n}`)
    const text = parts.length ? `已过滤: ${parts.join(' · ')}` : '没有过滤任何条目'
    const notes = [text]
    if (refilled) notes.push(`${refilled} 条是放宽软规则补位的 (标黄)`)
    if (fellBack) notes.push(`过滤过狠, ${fellBack} 条用热门补位`)
    status.textContent = notes.join('; ')
  }

  async function loadMore() {
    if (loading || panel.hidden) return
    loading = true
    sentinel.textContent = '加载中…'
    const skeletons = Array.from({ length: 4 }, () => h('div', { class: 'skeleton' }))
    grid.append(...skeletons)
    let more = false
    try {
      await ready
      const res = await engine.next()
      more = res.items.length > 0
      refilled += res.refilled
      fellBack += res.fellBack
      skeletons.forEach((s) => s.remove())
      grid.append(...res.items.map(card))
      noteImpressions(res.items)
      renderStatus()
      sentinel.textContent = res.items.length ? '继续往下滚加载更多' : '推荐源暂时没有新内容, 点 换一批 重试'
    } catch (err) {
      skeletons.forEach((s) => s.remove())
      failed = true
      sentinel.textContent = `加载失败: ${err.message}; 点这里重试`
    } finally {
      loading = false
    }
    if (more && sentinel.getBoundingClientRect().top < innerHeight + 600) queueMicrotask(loadMore)
  }

  function removeCards(match) {
    for (const el of grid.querySelectorAll('.card')) {
      if (!match(el)) continue
      el.classList.add('gone')
      setTimeout(() => el.remove(), 400)
    }
    // Top up when the grid drops below one batch or its end comes into view
    setTimeout(() => {
      const left = grid.querySelectorAll('.card:not(.gone)').length
      if (left < settings().minBatch || sentinel.getBoundingClientRect().top < innerHeight) loadMore()
    }, 450)
  }

  function card(item) {
    const target = settings().openInNewTab ? '_blank' : '_self'
    const el = h(
      'article',
      { class: 'card', 'data-id': item.id, 'data-mid': item.owner.mid },
      h(
        'a',
        { class: 'cover', href: item.url, target, rel: 'noopener', tabindex: -1 },
        h('img', { src: `${item.cover}@480w_300h_1c.webp`, alt: '', loading: 'lazy' }),
        item.duration > 0 && h('span', { class: 'duration' }, duration(item.duration)),
      ),
      h('a', { class: 'title', href: item.url, target, rel: 'noopener', title: item.title }, item.title),
      h(
        'div',
        { class: 'sub' },
        item.reason && h('span', { class: 'chip accent' }, item.reason),
        item.softRule && h('span', { class: 'chip soft', title: '补位条目' }, LABELS[item.softRule]),
        item.fallback && h('span', { class: 'chip soft', title: '过滤过狠, 用热门补位' }, '热门补位'),
        h('a', { href: `https://space.bilibili.com/${item.owner.mid}`, target: '_blank', rel: 'noopener' }, item.owner.name),
      ),
      h('div', { class: 'stats' }, stats(item)),
    )
    const actions = h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn', title: '不感兴趣', 'aria-label': '不感兴趣', onclick: () => openMenu(item, el) }, icon('thumbDown')),
      item.owner.mid &&
        h(
          'button',
          { class: 'btn', title: `拉黑 ${item.owner.name}`, 'aria-label': '拉黑 UP', onclick: () => doBlock(item) },
          icon('userX'),
        ),
    )
    el.append(actions)
    return el
  }

  function openMenu(item, el) {
    el.querySelector('.menu')?.remove()
    const reasons = [
      ...item.dislikeReasons.map((r) => ({ ...r, kind: 'dislike' })),
      ...item.feedbackReasons.map((r) => ({ ...r, kind: 'feedback' })),
    ]
    const list = reasons.length ? reasons : WEB_REASONS
    const menu = h(
      'div',
      { class: 'menu', role: 'menu' },
      h('div', { class: 'label' }, '告诉推荐算法为什么'),
      list.map((r) => h('button', { role: 'menuitem', onclick: () => (menu.remove(), doDislike(item, r)) }, r.name)),
    )
    el.append(menu)
    menu.querySelector('button')?.focus()
    const off = (e) => !e.composedPath().includes(menu) && (menu.remove(), root.removeEventListener('pointerdown', off))
    root.addEventListener('pointerdown', off)
  }

  // Report first, then remove; a failed report still hides the item locally
  async function doDislike(item, reason) {
    const res = await dislike(item, reason)
    removeCards((el) => el.dataset.id === item.id)
    if (res.error) toast(root, `已在本地隐藏; 反馈 B 站失败: ${res.error.message}`)
    else toast(root, res.server ? `已反馈给 B 站: ${reason.name}` : '已记在本地 (未登录)', { label: '撤销', run: res.undo })
  }

  async function doBlock(item) {
    const { mid, name } = item.owner
    const res = await block(item, settings().blockToBlacklist)
    removeCards((el) => el.dataset.mid === mid)
    if (res.error) toast(root, `已在本地屏蔽 ${name}; B 站接口失败: ${res.error.message}`)
    else toast(root, res.server ? `已告诉 B 站不想看 ${name}` : `已在本地屏蔽 ${name} (未登录)`, { label: '撤销', run: res.undo })
  }

  function open() {
    panel.hidden = false
    if (!engine) refresh()
  }

  function close() {
    panel.hidden = true
  }

  return { open, close, refresh, toggle: () => (panel.hidden ? open() : close()), isOpen: () => !panel.hidden }
}
