import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createFeedEngine } from '../../src/bili-home/core/feed-engine.js'
import { makeContext } from '../../src/bili-home/core/rules.js'
import { DEFAULT_SETTINGS } from '../../src/bili-home/core/store.js'

let seq = 0
function item(over = {}) {
  seq++
  return {
    id: `av:${seq}`,
    bvid: `BV${seq}`,
    title: `video ${seq}`,
    duration: 300,
    owner: { mid: String(1000 + (seq % 7)), name: `up${seq % 7}` },
    isAd: false,
    ...over,
  }
}

function setup({ pages, settings = {}, blocks = {}, watched = [], minBatch = 6, maxRounds = 4 }) {
  let i = 0
  const shown = new Set()
  const fetchPage = async () => {
    const page = pages[Math.min(i++, pages.length - 1)]
    if (page instanceof Error) throw page
    return { items: page(), done: false }
  }
  const context = () =>
    makeContext({ settings: { ...DEFAULT_SETTINGS, ...settings }, blocks, dislikes: {}, watched, impressions: {}, shown })
  return createFeedEngine({ fetchPage, context, minBatch, maxRounds })
}

test('keeps pulling pages until the batch reaches minBatch', async () => {
  const blocked = item().owner.mid
  const engine = setup({
    pages: [() => Array.from({ length: 4 }, () => item({ owner: { mid: blocked, name: 'x' } })).concat([item(), item()])],
    blocks: { [blocked]: { name: 'x' } },
  })
  const res = await engine.next()
  assert.ok(res.items.length >= 6, `got ${res.items.length}`)
  assert.ok(res.rounds > 1)
  assert.ok(res.items.every((it) => it.owner.mid !== blocked))
})

test('never returns an empty batch when only soft rules reject everything', async () => {
  const seen = Array.from({ length: 10 }, () => item())
  let next = 0
  const engine = setup({
    pages: [() => seen.slice(next, (next += 5)).map((s) => ({ ...s }))],
    watched: seen.map((s) => s.bvid),
    minBatch: 4,
    maxRounds: 2,
  })
  const res = await engine.next()
  assert.equal(res.items.length, 4)
  assert.equal(res.refilled, 4)
  assert.ok(res.items.every((it) => it.softRule === 'watched'))
})

test('hard rules are never used to refill', async () => {
  const engine = setup({ pages: [() => [item({ isAd: true }), item({ title: '广告 软广' })]], settings: { keywords: ['软广'] }, maxRounds: 3 })
  const res = await engine.next()
  assert.equal(res.items.length, 0)
  assert.equal(engine.stats.ad, 3)
  assert.equal(engine.stats.keyword, 3)
})

test('the same item is not shown twice across batches', async () => {
  const fixed = [item(), item(), item()]
  const engine = setup({ pages: [() => fixed.map((f) => ({ ...f }))], minBatch: 3, maxRounds: 2 })
  const first = await engine.next()
  const second = await engine.next()
  assert.equal(first.items.length, 3)
  assert.equal(second.items.length, 0)
})

test('a failing source surfaces its error only when nothing could be shown', async () => {
  const boom = new Error('网络错误')
  const failing = setup({ pages: [boom], maxRounds: 2 })
  await assert.rejects(failing.next(), /网络错误/)
  const partly = setup({ pages: [() => [item(), item()], boom], minBatch: 4, maxRounds: 3 })
  const res = await partly.next()
  assert.equal(res.items.length, 2)
})

test('when the page budget runs out, a fixed list tops the batch up and is marked', async () => {
  const blocked = '999'
  let delays = 0
  const shown = new Set()
  const engine = createFeedEngine({
    fetchPage: async () => ({ items: [item({ owner: { mid: blocked, name: 'b' } })], done: false }),
    fallbackPage: async () => [item(), item(), item({ owner: { mid: blocked, name: 'b' } }), item()],
    context: () => makeContext({ settings: DEFAULT_SETTINGS, blocks: { [blocked]: {} }, dislikes: {}, watched: [], impressions: {}, shown }),
    minBatch: 3,
    maxRounds: 5,
    pageDelay: () => (delays++, 0),
  })
  const res = await engine.next()
  assert.equal(res.rounds, 5)
  assert.equal(delays, 4)
  assert.equal(res.fellBack, 3)
  assert.ok(res.items.every((it) => it.fallback && it.owner.mid !== blocked))
})
