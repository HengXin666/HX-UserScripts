// Runs on every Bilibili page: records watched videos and keeps blocks and history in sync with the account

import { bvidOf } from '../core/route.js'
import { read, updateMap, write } from '../core/store.js'
import { fetchBlacklist, fetchHistory } from '../bili/account.js'
import { webMid } from '../bili/http.js'

const SYNC_EVERY_MS = 30 * 60 * 1000

// Official entries mirror the account; local-only entries (made while logged out) are kept
export function mergeBlacklist(local, official) {
  const next = {}
  for (const [mid, v] of Object.entries(local)) if (!v.official) next[mid] = v
  return { ...next, ...official }
}

export function mergeHistory(local, entries) {
  const next = { ...local }
  for (const e of entries) {
    const cur = next[e.bvid]
    next[e.bvid] = { ...cur, title: e.title, mid: e.mid, at: Math.max(cur?.at || 0, e.at) }
  }
  return next
}

export async function syncAccount(now = Date.now()) {
  if (!webMid()) return
  const sync = read('sync', {})
  if (now - (sync.at || 0) < SYNC_EVERY_MS) return
  write('sync', { ...sync, at: now })
  try {
    const official = await fetchBlacklist()
    updateMap('blocks', (local) => mergeBlacklist(local, official))
  } catch (err) {
    console.warn('[hx-bili] 黑名单同步失败', err)
  }
  try {
    const since = Math.floor((sync.historyAt || now - 30 * 86400000) / 1000)
    const entries = await fetchHistory(since)
    updateMap('history', (local) => mergeHistory(local, entries))
    write('sync', { ...read('sync', {}), historyAt: now })
  } catch (err) {
    console.warn('[hx-bili] 历史同步失败', err)
  }
}

export function recordView(bvid, patch, now = Date.now()) {
  updateMap('history', (h) => ({ ...h, [bvid]: { ...h[bvid], ...patch, at: now, local: true } }))
}

// Counts seconds the player actually plays, per BV, across in-page navigation
export function startWatchRecorder() {
  let bvid = null
  let pending = 0
  setInterval(() => {
    const cur = bvidOf(location.href)
    if (cur !== bvid) {
      flush()
      bvid = cur
      if (bvid) recordView(bvid, { title: document.title.replace(/_哔哩哔哩_bilibili$/, '') })
    }
    const video = document.querySelector('video')
    if (bvid && video && !video.paused && !document.hidden) pending += 1
    if (pending >= 15) flush()
  }, 1000)
  addEventListener('pagehide', flush)

  function flush() {
    if (!bvid || !pending) return
    const add = pending
    pending = 0
    const sec = (read('history', {})[bvid]?.sec || 0) + add
    recordView(bvid, { sec, title: document.title.replace(/_哔哩哔哩_bilibili$/, '') })
  }
}
