// User actions that change both the account and local memory; each returns an undo

import { read, updateMap, write } from '../core/store.js'
import { authUsable, newBuvid, sendDislike, setBlocked } from '../bili/account.js'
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

// Returns { server: boolean, undo }; server is false when only local memory changed
export async function dislike(item, reason) {
  updateMap('dislikes', (m) => ({ ...m, [item.id]: { at: Date.now(), title: item.title, reason: reason.name } }))
  const auth = item.source === 'app' && reason.id !== undefined ? usableAuth() : null
  let server = false
  if (auth) {
    await sendDislike(item, reason, auth, buvid())
    server = true
  }
  return {
    server,
    undo: async () => {
      updateMap('dislikes', (m) => {
        delete m[item.id]
        return m
      })
      if (server) await sendDislike(item, reason, auth, buvid(), true)
    },
  }
}

export async function block(mid, name) {
  const save = (official) => updateMap('blocks', (m) => ({ ...m, [mid]: { name, at: Date.now(), official } }))
  save(false)
  const server = !!webMid()
  if (server) {
    await setBlocked(mid, true)
    save(true)
  }
  return { server, undo: () => unblock(mid) }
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
