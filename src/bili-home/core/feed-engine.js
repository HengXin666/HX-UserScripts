// Pulls pages until a batch has enough kept items; refills from soft rejects so a batch is never empty

import { judge } from './rules.js'

export function createFeedEngine({ fetchPage, context, minBatch, maxRounds }) {
  const stats = {}
  let exhausted = false

  async function next() {
    const ctx = context()
    const kept = []
    const soft = []
    let rounds = 0
    let lastError = null
    while (kept.length < minBatch && rounds < maxRounds && !exhausted) {
      rounds++
      let page
      try {
        page = await fetchPage()
      } catch (err) {
        lastError = err
        continue
      }
      if (!page.items.length && page.done) exhausted = true
      for (const item of page.items) {
        if (ctx.shown.has(item.id)) continue
        const rule = judge(item, ctx)
        if (rule) {
          stats[rule.id] = (stats[rule.id] || 0) + 1
          if (!rule.hard) soft.push({ item, rule: rule.id })
          continue
        }
        ctx.shown.add(item.id)
        kept.push(item)
      }
    }
    const refill = []
    for (const s of soft) {
      if (kept.length + refill.length >= minBatch) break
      if (ctx.shown.has(s.item.id)) continue
      ctx.shown.add(s.item.id)
      refill.push({ ...s.item, softRule: s.rule })
    }
    if (!kept.length && !refill.length && lastError) throw lastError
    return { items: [...kept, ...refill], rounds, refilled: refill.length, exhausted }
  }

  return { next, stats }
}
