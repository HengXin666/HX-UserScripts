// Pulls pages until a batch has enough kept items; then refills from soft rejects, then from a fallback list

import { judge } from './rules.js'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// pageDelay() returns the pause before each extra page, so background paging does not hammer the API
export function createFeedEngine({ fetchPage, fallbackPage, context, minBatch, maxRounds, pageDelay = () => 0 }) {
  const stats = {}
  let exhausted = false

  function take(items, ctx, kept, soft) {
    for (const item of items) {
      if (ctx.shown.has(item.id)) continue
      const rule = judge(item, ctx)
      if (rule) {
        stats[rule.id] = (stats[rule.id] || 0) + 1
        if (soft && !rule.hard) soft.push({ item, rule: rule.id })
        continue
      }
      ctx.shown.add(item.id)
      kept.push(item)
    }
  }

  async function next() {
    const ctx = context()
    const kept = []
    const soft = []
    let rounds = 0
    let lastError = null
    while (kept.length < minBatch && rounds < maxRounds && !exhausted) {
      if (rounds++) await sleep(pageDelay())
      let page
      try {
        page = await fetchPage()
      } catch (err) {
        lastError = err
        continue
      }
      if (!page.items.length && page.done) exhausted = true
      take(page.items, ctx, kept, soft)
    }
    const refill = []
    for (const s of soft) {
      if (kept.length + refill.length >= minBatch) break
      if (ctx.shown.has(s.item.id)) continue
      ctx.shown.add(s.item.id)
      refill.push({ ...s.item, softRule: s.rule })
    }
    // Still short after the page budget: the filters are too strict, top up from a fixed list like 热门
    const fallback = []
    if (fallbackPage && kept.length + refill.length < minBatch) {
      try {
        const extra = []
        take(await fallbackPage(), ctx, extra, null)
        fallback.push(...extra.slice(0, minBatch - kept.length - refill.length).map((it) => ({ ...it, fallback: true })))
      } catch (err) {
        lastError = err
      }
    }
    const items = [...kept, ...refill, ...fallback]
    if (!items.length && lastError) throw lastError
    return { items, rounds, refilled: refill.length, fellBack: fallback.length, exhausted }
  }

  return { next, stats }
}
