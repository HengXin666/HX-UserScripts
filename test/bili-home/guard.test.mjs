import { test } from 'node:test'
import assert from 'node:assert/strict'
import { beat, dayKey, evaluate, isStricter, snooze, startBreak, summarize } from '../../src/bili-home/core/guard.js'

const cfg = { enabled: true, dailyMin: 60, sessionMin: 20, breakMin: 5, warnMin: 3, snoozeMin: 5, snoozesPerDay: 1 }
const MIN = 60000
const BREAK = cfg.breakMin * MIN

// Simulates one tab beating every 15 s while active from `from` for `minutes`
function run(record, from, minutes, others = []) {
  let r = record
  for (let t = from; t < from + minutes * MIN; t += 15000) r = beat(r, summarize([r, ...others].filter(Boolean), t, BREAK), t, 15, BREAK)
  return r
}

test('counts time and moves ok -> warn -> break within one session', () => {
  const t0 = Date.UTC(2026, 11, 29, 12)
  let r = run(null, t0, 10)
  let now = t0 + 10 * MIN
  assert.equal(evaluate(summarize([r], now, BREAK), cfg, {}, now).state, 'ok')
  r = run(r, now, 8)
  now += 8 * MIN
  assert.equal(evaluate(summarize([r], now, BREAK), cfg, {}, now).state, 'warn')
  r = run(r, now, 3)
  now += 3 * MIN
  const v = evaluate(summarize([r], now, BREAK), cfg, {}, now)
  assert.equal(v.state, 'break')
  assert.equal(v.startBreak, true)
})

test('a break locks for breakMin, then a fresh session starts', () => {
  const t0 = Date.UTC(2026, 11, 29, 12)
  const r = run(null, t0, 21)
  let now = t0 + 21 * MIN
  const day = startBreak({}, now, cfg)
  now += 2 * MIN
  const during = evaluate(summarize([r], now, BREAK), cfg, day, now)
  assert.equal(during.state, 'break')
  assert.equal(during.leftSec, 3 * 60)
  now += 4 * MIN
  const after = summarize([r], now, BREAK)
  assert.equal(after.sessionSec, 0)
  assert.equal(evaluate(after, cfg, day, now).state, 'ok')
  const next = beat(r, after, now, 15, BREAK)
  assert.equal(next.sessionStart, now)
})

test('two tabs add up for the day and share one session', () => {
  const t0 = Date.UTC(2026, 11, 29, 12)
  const a = run(null, t0, 10)
  const b = run(null, t0 + 10 * MIN, 10, [a])
  const now = t0 + 20 * MIN
  const s = summarize([a, b], now, BREAK)
  assert.equal(s.totalSec, 20 * 60)
  assert.ok(s.sessionSec >= 19 * 60, `session ${s.sessionSec}`)
})

test('daily limit locks the day; one snooze buys snoozeMin more, then no more', () => {
  const t0 = Date.UTC(2026, 11, 29, 8)
  let r = null
  for (let k = 0; k < 4; k++) r = run(r, t0 + k * 30 * MIN, 15)
  const now = t0 + 4 * 30 * MIN
  const s = summarize([r], now, BREAK)
  const v = evaluate(s, cfg, {}, now)
  assert.equal(v.state, 'done')
  const day = snooze({}, v, s, cfg)
  const after = evaluate(s, cfg, day, now)
  assert.notEqual(after.state, 'done')
  assert.equal(after.snoozeLeft, 0)
  assert.equal(snooze(day, { ...after, state: 'done' }, s, cfg), day)
})

test('snoozing a break extends only the current session', () => {
  const t0 = Date.UTC(2026, 11, 29, 12)
  const r = run(null, t0, 21)
  const now = t0 + 21 * MIN
  const s = summarize([r], now, BREAK)
  const v = evaluate(s, cfg, {}, now)
  const day = snooze(startBreak({}, now, cfg), v, s, cfg)
  const after = evaluate(s, cfg, day, now)
  assert.equal(after.state, 'ok')
  assert.equal(after.leftSec, 4 * 60)
  assert.equal(dayKey(new Date(2026, 0, 2, 23, 59).getTime()), '2026-01-02')
})

test('disabled guard never locks', () => {
  assert.equal(evaluate({ totalSec: 1e6, sessionSec: 1e6, sessionStart: 1 }, { ...cfg, enabled: false }, {}, 0).state, 'off')
})

test('the day rolls over at 04:00, not midnight', () => {
  assert.equal(dayKey(new Date(2026, 11, 30, 3, 59).getTime()), '2026-12-29')
  assert.equal(dayKey(new Date(2026, 11, 30, 4, 0).getTime()), '2026-12-30')
})

test('only stricter limits count as stricter', () => {
  assert.equal(isStricter(cfg, { ...cfg, dailyMin: 30 }), true)
  assert.equal(isStricter(cfg, { ...cfg, dailyMin: 90 }), false)
  assert.equal(isStricter(cfg, { ...cfg, breakMin: 3 }), false)
  assert.equal(isStricter(cfg, { ...cfg, enabled: false }), false)
})
