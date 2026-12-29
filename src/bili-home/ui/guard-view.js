// Anti-addiction runtime: heartbeat, cross-tab lock screen and the usage ring

import { beat, dayKey, evaluate, snooze, startBreak, summarize } from '../core/guard.js'
import { keys, onChange, read, remove, settings, write } from '../core/store.js'
import { h } from './dom.js'

const TICK_SEC = 15

function fmt(sec) {
  const m = Math.floor(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分`
}

function clock(sec) {
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
}

export function createGuard(root, { onVerdict, isHome }) {
  const tabId = Math.random().toString(36).slice(2, 10)
  let lastInput = Date.now()
  let verdict = { state: 'ok', leftSec: Infinity }
  let summary = { totalSec: 0, sessionSec: 0 }
  let lock = null
  let warned = false
  let notedDone = false

  for (const ev of ['pointerdown', 'keydown', 'wheel', 'scroll'])
    addEventListener(ev, () => (lastInput = Date.now()), { passive: true, capture: true })

  const playing = () => Array.from(document.querySelectorAll('video')).some((v) => !v.paused && !v.ended)
  const active = () =>
    document.visibilityState === 'visible' && document.hasFocus() && !lock && (playing() || Date.now() - lastInput < 60000)

  function usageRecords(day) {
    return keys(`usage.${day}.`).map((k) => read(k, {}))
  }

  function tick(count) {
    const now = Date.now()
    const cfg = settings().guard
    const day = dayKey(now)
    const breakMs = cfg.breakMin * 60000
    if (count && active()) {
      const own = `usage.${day}.${tabId}`
      write(own, beat(read(own, null), summarize(usageRecords(day), now, breakMs), now, TICK_SEC, breakMs))
    }
    summary = summarize(usageRecords(day), now, breakMs)
    let dayState = read(`guard.${day}`, {})
    verdict = evaluate(summary, cfg, dayState, now)
    if (verdict.startBreak) {
      dayState = startBreak(dayState, now, cfg)
      write(`guard.${day}`, dayState)
      verdict = evaluate(summary, cfg, dayState, now)
    }
    render(cfg, day, dayState)
    onVerdict(verdict, summary)
  }

  function render(cfg, day, dayState) {
    if (verdict.state === 'warn' && !warned) {
      warned = true
      const el = h('div', { class: 'toast', role: 'status' }, `还剩 ${fmt(verdict.leftSec)}, 该准备收尾了`)
      root.append(el)
      setTimeout(() => el.remove(), 8000)
    }
    if (verdict.state !== 'warn') warned = false
    // A used-up day locks only the home recommendations, search and the top bar stay usable
    const dayLock = verdict.state === 'done' && isHome()
    const locked = verdict.state === 'break' || dayLock
    if (verdict.state === 'done' && !isHome() && !notedDone) {
      notedDone = true
      const el = h('div', { class: 'toast', role: 'status' }, `今天已用 ${fmt(summary.totalSec)}, 首页推荐已锁, 明天 04:00 重置`)
      root.append(el)
      setTimeout(() => el.remove(), 8000)
    }
    if (!locked) {
      lock?.remove()
      lock = null
      return
    }
    if (!dayLock) document.querySelectorAll('video').forEach((v) => v.pause())
    const title = verdict.state === 'done' ? '今天刷够了' : '休息一下'
    const big = verdict.state === 'done' ? fmt(summary.totalSec) : clock(verdict.leftSec)
    const desc =
      verdict.state === 'done'
        ? `今天已用 ${fmt(summary.totalSec)}, 上限 ${cfg.dailyMin} 分钟; 首页推荐锁到明天 04:00, 顶部搜索照常能用`
        : `已连续 ${cfg.sessionMin} 分钟; 起来走走, 倒计时结束自动解锁`
    const snoozeBtn =
      verdict.snoozeLeft > 0 &&
      h(
        'button',
        {
          class: 'btn',
          onclick: () => {
            write(`guard.${day}`, snooze(read(`guard.${day}`, {}), verdict, summary, cfg))
            tick(false)
          },
        },
        `再给 ${cfg.snoozeMin} 分钟 (今天还能 ${verdict.snoozeLeft} 次)`,
      )
    const box = h(
      'div',
      { class: 'box', role: 'alertdialog', 'aria-modal': 'true', 'aria-label': title },
      h('strong', {}, title),
      h('div', { class: 'big' }, big),
      h('p', {}, desc),
      snoozeBtn,
    )
    if (!lock) {
      lock = h('div', { class: 'lock' })
      root.append(lock)
    }
    lock.classList.toggle('below-bar', dayLock)
    lock.replaceChildren(box)
  }

  function prune() {
    const today = dayKey(Date.now())
    for (const k of [...keys('usage.'), ...keys('guard.')]) if (!k.includes(today)) remove(k)
  }

  prune()
  onChange(`guard.${dayKey(Date.now())}`, () => tick(false))
  setInterval(() => tick(true), TICK_SEC * 1000)
  setInterval(() => lock && tick(false), 1000)
  document.addEventListener('visibilitychange', () => tick(false))
  queueMicrotask(() => tick(false))

  return {
    usageText: () => `今天已用 ${fmt(summary.totalSec)}, 本次连续 ${fmt(summary.sessionSec)}`,
    verdict: () => verdict,
    refresh: () => tick(false),
    summary: () => summary,
  }
}
