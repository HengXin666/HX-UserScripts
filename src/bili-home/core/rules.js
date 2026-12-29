// Filter rules over FeedItem; hard rules never let an item through, soft ones may refill a short batch

export const RULES = [
  { id: 'ad', label: '广告和非视频', hard: true, test: (it) => it.isAd },
  { id: 'blocked', label: '拉黑的 UP', hard: true, test: (it, ctx) => !!it.owner.mid && ctx.blocks.has(String(it.owner.mid)) },
  { id: 'disliked', label: '不感兴趣', hard: true, test: (it, ctx) => ctx.dislikes.has(it.id) },
  {
    id: 'keyword',
    label: '关键词',
    hard: true,
    test: (it, ctx) => ctx.keywords.some((k) => it.title.includes(k) || it.owner.name.includes(k)),
  },
  { id: 'duplicate', label: '本页已出现', hard: true, test: (it, ctx) => ctx.shown.has(it.id) },
  { id: 'watched', label: '看过', hard: false, test: (it, ctx) => ctx.hideWatched && !!it.bvid && ctx.watched.has(it.bvid) },
  {
    id: 'stale',
    label: '反复推过',
    hard: false,
    test: (it, ctx) => ctx.impressionCap > 0 && (ctx.impressions.get(it.id) || 0) >= ctx.impressionCap,
  },
  {
    id: 'duration',
    label: '时长',
    hard: false,
    test: (it, ctx) =>
      it.duration > 0 &&
      ((ctx.minDurationSec > 0 && it.duration < ctx.minDurationSec) || (ctx.maxDurationSec > 0 && it.duration > ctx.maxDurationSec)),
  },
]

// Returns the first matching rule or null when the item is kept
export function judge(item, ctx) {
  for (const rule of RULES) if (rule.test(item, ctx)) return rule
  return null
}

export function makeContext({ settings, blocks, dislikes, watched, impressions, shown }) {
  return {
    blocks: new Set(Object.keys(blocks)),
    dislikes: new Set(Object.keys(dislikes)),
    watched: new Set(watched),
    impressions: new Map(Object.entries(impressions).map(([id, v]) => [id, v.n || 0])),
    shown,
    keywords: settings.keywords.filter(Boolean),
    hideWatched: settings.hideWatched,
    impressionCap: settings.impressionCap,
    minDurationSec: settings.minDurationSec,
    maxDurationSec: settings.maxDurationSec,
  }
}
