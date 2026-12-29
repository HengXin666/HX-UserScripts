// User actions that change both the account and local memory; each returns an undo

import { read, updateMap, write } from '../core/store.js'
import { authUsable, authorize, newBuvid, sendDislike, sendWebDislike, setBlocked } from '../bili/account.js'
import { webMid } from '../bili/http.js'

export function buvid() {
  let id = read('buvid', '')
  if (!id) {
    id = newBuvid()
    write('buvid', id)
  }
  return id
}

export function usableAuth() {
  const auth = read('auth', null)
  return authUsable(auth) ? auth : null
}

const AUTH_RETRY_MS = 86400000

// App recommendations take the web login as-is: confirm a TV login code with the page's cookies, no QR, no click
// BewlyBewly's own access_key lives in its extension storage, which userscripts cannot read
export async function autoAuth(now = Date.now()) {
  const auth = usableAuth()
  if (auth || !webMid() || read('authOff', false)) return auth
  if (now - read('authTriedAt', 0) < AUTH_RETRY_MS) return null
  write('authTriedAt', now)
  try {
    write('auth', await authorize(now))
  } catch (err) {
    console.warn('[hx-bili] 自动换取 App 授权失败', err)
  }
  return usableAuth()
}

export const WEB_REASONS = [
  { id: 1, name: '不感兴趣', kind: 'web' },
  { id: 4, name: '不想看此 UP 主', kind: 'web' },
]

function rememberDislike(item, reason) {
  updateMap('dislikes', (m) => ({ ...m, [item.id]: { at: Date.now(), title: item.title, reason: reason.name } }))
}

// Reports to Bilibili first; the item is always remembered locally, so a failed report still hides it
// Returns { server, error, undo }
export async function dislike(item, reason) {
  const auth = reason.kind === 'web' ? null : usableAuth()
  let server = false
  let error = null
  try {
    if (reason.kind === 'web' && webMid()) {
      await sendWebDislike(item, reason.id)
      server = true
    } else if (auth && item.source === 'app') {
      await sendDislike(item, reason, auth, buvid())
      server = true
    }
  } catch (err) {
    error = err
  }
  rememberDislike(item, reason)
  return {
    server,
    error,
    undo: async () => {
      updateMap('dislikes', (m) => {
        delete m[item.id]
        return m
      })
      if (!server) return
      if (reason.kind === 'web') await sendWebDislike(item, reason.id, true)
      else await sendDislike(item, reason, auth, buvid(), true)
    },
  }
}

// 不想看此 UP: tells the web recommender (reason 4) and, when enabled, adds to the official blacklist
export async function block(item, toBlacklist) {
  const { mid, name } = item.owner
  let server = false
  let error = null
  if (webMid()) {
    try {
      if (item.source === 'web') await sendWebDislike(item, 4)
      if (toBlacklist) await setBlocked(mid, true)
      server = true
    } catch (err) {
      error = err
    }
  }
  updateMap('blocks', (m) => ({ ...m, [mid]: { name, at: Date.now(), official: server && toBlacklist } }))
  return { server, error, undo: () => unblock(mid) }
}

export async function unblock(mid) {
  const cur = read('blocks', {})[mid]
  if (cur?.official && webMid()) await setBlocked(mid, false)
  updateMap('blocks', (m) => {
    delete m[mid]
    return m
  })
}

export function noteImpressions(items, now = Date.now()) {
  updateMap('impressions', (m) => {
    for (const it of items) m[it.id] = { n: (m[it.id]?.n || 0) + 1, at: now }
    return m
  })
}
