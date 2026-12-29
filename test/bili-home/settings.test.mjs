import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { saveSettings, settings } from '../../src/bili-home/core/store.js'

const mem = new Map()
Object.assign(globalThis, {
  GM_getValue: (k, d) => (mem.has(k) ? structuredClone(mem.get(k)) : d),
  GM_setValue: (k, v) => mem.set(k, structuredClone(v)),
  GM_deleteValue: (k) => mem.delete(k),
  GM_listValues: () => [...mem.keys()],
})
beforeEach(() => mem.clear())

const noon = new Date(2026, 11, 30, 12).getTime()
const nextMorning = new Date(2026, 11, 31, 4, 1).getTime()

test('a stricter anti-addiction limit applies at once', () => {
  saveSettings({ guard: { dailyMin: 60 } }, noon)
  assert.equal(settings(noon).guard.dailyMin, 60)
})

test('a looser limit waits until 04:00 next day', () => {
  saveSettings({ guard: { dailyMin: 300 } }, noon)
  assert.equal(settings(noon).guard.dailyMin, 120)
  saveSettings({ guard: { enabled: false } }, noon)
  assert.equal(settings(noon).guard.enabled, true)
  const later = settings(nextMorning).guard
  assert.equal(later.dailyMin, 300)
  assert.equal(later.enabled, false)
})

test('non-guard settings apply at once and keep the default web source', () => {
  assert.equal(settings(noon).source, 'web')
  saveSettings({ minBatch: 20 }, noon)
  assert.equal(settings(noon).minBatch, 20)
})
