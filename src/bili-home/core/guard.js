// Anti-addiction model: usage records per tab, summarized into today's total and the current session

// One tab's record: { sec, last, sessionStart }; a session ends after breakMin with no active beat anywhere
export function summarize(records, now, breakMs) {
  let totalSec = 0
  let lastBeat = 0
  let sessionStart = Infinity
  for (const r of records) {
    totalSec += r.sec || 0
    lastBeat = Math.max(lastBeat, r.last || 0)
    if (r.last && now - r.last < breakMs) sessionStart = Math.min(sessionStart, r.sessionStart || r.last)
  }
  const inSession = sessionStart !== Infinity
  return {
    totalSec,
    lastBeat,
    sessionStart: inSession ? sessionStart : 0,
    sessionSec: inSession ? Math.max(0, Math.round((now - sessionStart) / 1000)) : 0,
  }
}

// Adds one active tick to this tab's record
export function beat(record, summary, now, tickSec, breakMs) {
  const continuing = summary.lastBeat && now - summary.lastBeat < breakMs && summary.sessionStart
  return {
    sec: (record?.sec || 0) + tickSec,
    last: now,
    sessionStart: continuing ? summary.sessionStart : now,
  }
}

// state: off | ok | warn | break | done
export function evaluate(summary, cfg, day, now) {
  if (!cfg.enabled) return { state: 'off', leftSec: Infinity }
  const snoozeLeft = Math.max(0, cfg.snoozesPerDay - (day.snoozes || 0))
  const dailyLeft = cfg.dailyMin * 60 + (day.dailyExtraSec || 0) - summary.totalSec
  if (dailyLeft <= 0) return { state: 'done', leftSec: 0, snoozeLeft }
  if (day.breakUntil && day.breakUntil > now) {
    return { state: 'break', leftSec: Math.ceil((day.breakUntil - now) / 1000), snoozeLeft }
  }
  const extra = day.sessionStart === summary.sessionStart ? day.sessionExtraSec || 0 : 0
  const sessionLeft = cfg.sessionMin * 60 + extra - summary.sessionSec
  if (summary.sessionStart && sessionLeft <= 0) return { state: 'break', leftSec: cfg.breakMin * 60, startBreak: true, snoozeLeft }
  const leftSec = summary.sessionStart ? Math.min(dailyLeft, sessionLeft) : dailyLeft
  return { state: leftSec <= cfg.warnMin * 60 ? 'warn' : 'ok', leftSec, snoozeLeft }
}

export function startBreak(day, now, cfg) {
  return { ...day, breakUntil: now + cfg.breakMin * 60000 }
}

// Grants snoozeMin more minutes to whichever limit is locking, while snoozes remain today
export function snooze(day, verdict, summary, cfg) {
  if (verdict.snoozeLeft <= 0) return day
  const add = cfg.snoozeMin * 60
  const next = { ...day, snoozes: (day.snoozes || 0) + 1 }
  if (verdict.state === 'done') {
    next.dailyExtraSec = (day.dailyExtraSec || 0) + add
    return next
  }
  next.breakUntil = 0
  next.sessionStart = summary.sessionStart
  next.sessionExtraSec = (day.sessionStart === summary.sessionStart ? day.sessionExtraSec || 0 : 0) + add
  return next
}

// Days roll over at 04:00 local time, so a late night counts toward the evening it started in
export const DAY_START_HOUR = 4

export function dayKey(now) {
  const d = new Date(now - DAY_START_HOUR * 3600000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// True when the new limits are no looser than the old ones in every field
export function isStricter(prev, next) {
  if (prev.enabled && !next.enabled) return false
  const up = ['dailyMin', 'sessionMin', 'snoozeMin', 'snoozesPerDay', 'warnMin']
  return up.every((k) => next[k] <= prev[k]) && next.breakMin >= prev.breakMin
}
