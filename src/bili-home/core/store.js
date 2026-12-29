// Persistent state in GM storage; one key per concern so tabs never overwrite each other's data

import { dayKey, isStricter } from './guard.js'

const NS = 'hxbili2.'

export const DEFAULT_SETTINGS = {
  source: 'web',
  blockToBlacklist: true,
  autoOpen: true,
  openInNewTab: true,
  minBatch: 12,
  maxRounds: 6,
  pageDelayMs: [300, 900],
  hideWatched: true,
  watchedDays: 7,
  impressionCap: 3,
  minDurationSec: 0,
  maxDurationSec: 0,
  keywords: [],
  guard: { enabled: true, dailyMin: 120, sessionMin: 45, breakMin: 10, warnMin: 5, snoozeMin: 5, snoozesPerDay: 2 },
}

const CAPS = { history: 5000, impressions: 3000, dislikes: 2000 }

export function read(key, fallback) {
  try {
    const v = GM_getValue(NS + key, undefined)
    return v === undefined ? fallback : v
  } catch {
    return fallback
  }
}

export function write(key, value) {
  GM_setValue(NS + key, value)
}

export function remove(key) {
  GM_deleteValue(NS + key)
}

export function keys(prefix) {
  return GM_listValues()
    .filter((k) => k.startsWith(NS + prefix))
    .map((k) => k.slice(NS.length))
}

export function onChange(key, fn) {
  if (typeof GM_addValueChangeListener === 'function') GM_addValueChangeListener(NS + key, (_k, _o, v, remote) => fn(v, remote))
}

export function settings(now = Date.now()) {
  const saved = read('settings', {})
  let guard = { ...DEFAULT_SETTINGS.guard, ...(saved.guard || {}) }
  const pending = read('guardPending', null)
  if (pending && dayKey(now) >= pending.from) {
    guard = { ...guard, ...pending.guard }
    write('settings', { ...saved, guard })
    remove('guardPending')
  }
  return { ...DEFAULT_SETTINGS, ...saved, guard }
}

export function pendingGuard() {
  return read('guardPending', null)
}

// Looser anti-addiction limits only take effect the next day, so they cannot be lifted in the moment
export function saveSettings(patch, now = Date.now()) {
  const cur = settings(now)
  const { guard: guardPatch, ...rest } = patch
  let guard = cur.guard
  if (guardPatch) {
    const wanted = { ...(pendingGuard()?.guard || cur.guard), ...guardPatch }
    if (isStricter(cur.guard, wanted)) {
      guard = wanted
      remove('guardPending')
    } else {
      write('guardPending', { from: dayKey(now + 86400000), guard: wanted })
    }
  }
  const next = { ...cur, ...rest, guard }
  write('settings', next)
  return next
}

// Keeps the newest `max` entries by their `at` field
export function capMap(map, max) {
  const ids = Object.keys(map)
  if (ids.length <= max) return map
  ids.sort((a, b) => (map[b].at || 0) - (map[a].at || 0))
  const out = {}
  for (const id of ids.slice(0, max)) out[id] = map[id]
  return out
}

// Read-modify-write of one map key; re-reads right before writing to keep the race window small
export function updateMap(key, fn) {
  const next = fn({ ...read(key, {}) })
  write(key, CAPS[key] ? capMap(next, CAPS[key]) : next)
  return next
}
