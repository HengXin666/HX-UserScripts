// ==UserScript==
// @name         HX B站首页推荐
// @namespace    https://github.com/HengXin666/HX-UserScripts
// @version      1.1.0
// @description  首页换成自取的推荐流: 过滤后补位不清空, 不感兴趣与拉黑真回到 B 站, 全站记录观看, 防沉迷; 在 BewlyBewly 里是首页的一个标签, 原版首页用覆盖层
// @author       Heng_Xin
// @match        https://*.bilibili.com/*
// @run-at       document-idle
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        GM_addValueChangeListener
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @grant        GM_registerMenuCommand
// @connect      app.bilibili.com
// @connect      passport.bilibili.com
// @connect      api.bilibili.com
// @updateURL    https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/bili-home.user.js
// @downloadURL  https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/bili-home.user.js
// @license      MIT
// ==/UserScript==

;(() => {
'use strict'

// ---- src/bili-home/core/route.js
// Classifies a URL and says which modules run there; fixed lists like 热门 and 排行 are never filtered

const PAGES = {
  home: { feed: true, record: true, guard: true },
  popular: { feed: false, record: true, guard: true },
  video: { feed: false, record: true, guard: true },
  other: { feed: false, record: true, guard: true },
}

function classify(href) {
  const url = new URL(href)
  if (!url.hostname.endsWith('bilibili.com')) return 'other'
  const path = url.pathname.replace(/\/+$/, '') || '/'
  if (url.hostname === 'www.bilibili.com') {
    // BewlyBewly keeps its own pages (search, anime, ...) on "/" with ?page=<name>
    const bewlyPage = url.searchParams.get('page')
    if ((path === '/' || path === '/index.html') && (!bewlyPage || bewlyPage === 'Home')) return 'home'
    if (/^\/(v\/popular|ranking)(\/|$)/.test(path)) return 'popular'
    if (/^\/(video\/(BV|av)|list\/)/i.test(path)) return 'video'
  }
  return 'other'
}

function modulesFor(href) {
  return PAGES[classify(href)]
}

function bvidOf(href) {
  const m = /\/video\/(BV[0-9A-Za-z]{10})/.exec(href) || /[?&]bvid=(BV[0-9A-Za-z]{10})/.exec(href)
  return m ? m[1] : null
}

// ---- src/bili-home/core/guard.js
// Anti-addiction model: usage records per tab, summarized into today's total and the current session

// One tab's record: { sec, last, sessionStart }; a session ends after breakMin with no active beat anywhere
function summarize(records, now, breakMs) {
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
function beat(record, summary, now, tickSec, breakMs) {
  const continuing = summary.lastBeat && now - summary.lastBeat < breakMs && summary.sessionStart
  return {
    sec: (record?.sec || 0) + tickSec,
    last: now,
    sessionStart: continuing ? summary.sessionStart : now,
  }
}

// state: off | ok | warn | break | done
function evaluate(summary, cfg, day, now) {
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

function startBreak(day, now, cfg) {
  return { ...day, breakUntil: now + cfg.breakMin * 60000 }
}

// Grants snoozeMin more minutes to whichever limit is locking, while snoozes remain today
function snooze(day, verdict, summary, cfg) {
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
const DAY_START_HOUR = 4

function dayKey(now) {
  const d = new Date(now - DAY_START_HOUR * 3600000)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

// True when the new limits are no looser than the old ones in every field
function isStricter(prev, next) {
  if (prev.enabled && !next.enabled) return false
  const up = ['dailyMin', 'sessionMin', 'snoozeMin', 'snoozesPerDay', 'warnMin']
  return up.every((k) => next[k] <= prev[k]) && next.breakMin >= prev.breakMin
}

// ---- src/bili-home/core/store.js
// Persistent state in GM storage; one key per concern so tabs never overwrite each other's data

const NS = 'hxbili2.'

const DEFAULT_SETTINGS = {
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

function read(key, fallback) {
  try {
    const v = GM_getValue(NS + key, undefined)
    return v === undefined ? fallback : v
  } catch {
    return fallback
  }
}

function write(key, value) {
  GM_setValue(NS + key, value)
}

function remove(key) {
  GM_deleteValue(NS + key)
}

function keys(prefix) {
  return GM_listValues()
    .filter((k) => k.startsWith(NS + prefix))
    .map((k) => k.slice(NS.length))
}

function onChange(key, fn) {
  if (typeof GM_addValueChangeListener === 'function') GM_addValueChangeListener(NS + key, (_k, _o, v, remote) => fn(v, remote))
}

function settings(now = Date.now()) {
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

function pendingGuard() {
  return read('guardPending', null)
}

// Looser anti-addiction limits only take effect the next day, so they cannot be lifted in the moment
function saveSettings(patch, now = Date.now()) {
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
function capMap(map, max) {
  const ids = Object.keys(map)
  if (ids.length <= max) return map
  ids.sort((a, b) => (map[b].at || 0) - (map[a].at || 0))
  const out = {}
  for (const id of ids.slice(0, max)) out[id] = map[id]
  return out
}

// Read-modify-write of one map key; re-reads right before writing to keep the race window small
function updateMap(key, fn) {
  const next = fn({ ...read(key, {}) })
  write(key, CAPS[key] ? capMap(next, CAPS[key]) : next)
  return next
}

// ---- src/bili-home/core/md5.js
// MD5 of a UTF-8 string as lowercase hex, for app and WBI signatures

const S = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
const K = Array.from({ length: 64 }, (_, i) => Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32) >>> 0)

function utf8Bytes(text) {
  return Array.from(new TextEncoder().encode(text))
}

function md5(text) {
  const bytes = utf8Bytes(text)
  const bitLen = bytes.length * 8
  bytes.push(0x80)
  while (bytes.length % 64 !== 56) bytes.push(0)
  for (let i = 0; i < 8; i++) bytes.push(i < 4 ? (bitLen >>> (8 * i)) & 0xff : Math.floor(bitLen / 2 ** (8 * i)) & 0xff)
  let a0 = 0x67452301
  let b0 = 0xefcdab89
  let c0 = 0x98badcfe
  let d0 = 0x10325476
  for (let off = 0; off < bytes.length; off += 64) {
    const m = []
    for (let i = 0; i < 16; i++) {
      const j = off + i * 4
      m.push(bytes[j] | (bytes[j + 1] << 8) | (bytes[j + 2] << 16) | (bytes[j + 3] << 24))
    }
    let [a, b, c, d] = [a0, b0, c0, d0]
    for (let i = 0; i < 64; i++) {
      let f
      let g
      if (i < 16) [f, g] = [(b & c) | (~b & d), i]
      else if (i < 32) [f, g] = [(d & b) | (~d & c), (5 * i + 1) % 16]
      else if (i < 48) [f, g] = [b ^ c ^ d, (3 * i + 5) % 16]
      else [f, g] = [c ^ (b | ~d), (7 * i) % 16]
      const s = S[(i >> 4) * 4 + (i % 4)]
      const sum = (a + f + K[i] + m[g]) | 0
      a = d
      d = c
      c = b
      b = (b + ((sum << s) | (sum >>> (32 - s)))) | 0
    }
    a0 = (a0 + a) | 0
    b0 = (b0 + b) | 0
    c0 = (c0 + c) | 0
    d0 = (d0 + d) | 0
  }
  return [a0, b0, c0, d0].map((w) => [0, 8, 16, 24].map((s) => ((w >>> s) & 0xff).toString(16).padStart(2, '0')).join('')).join('')
}

// ---- src/bili-home/bili/sign.js
// App signature, WBI signature and av to BV conversion

// Access tokens only work with the key that issued them, so login, feed and dislike all use the HD key
const APP_KEY = 'dfca71928277209b'
const APP_SEC = 'b5475a8825547a4fc26c7d518eaaa02e'

function appSign(params, now = Date.now()) {
  const payload = { ...params, appkey: APP_KEY }
  if (!payload.ts) payload.ts = String(Math.floor(now / 1000))
  for (const k of Object.keys(payload)) {
    if (payload[k] === undefined || payload[k] === null || payload[k] === '') delete payload[k]
    else payload[k] = String(payload[k])
  }
  const query = new URLSearchParams(payload)
  query.sort()
  query.set('sign', md5(query.toString() + APP_SEC))
  return query
}

const MIXIN_TAB = [
  46, 47, 18, 2, 53, 8, 23, 32, 15, 50, 10, 31, 58, 3, 45, 35, 27, 43, 5, 49, 33, 9, 42, 19, 29, 28, 14, 39, 12, 38, 41, 13, 37, 48, 7, 16,
  24, 55, 40, 61, 26, 17, 0, 1, 60, 51, 30, 4, 22, 25, 54, 21, 56, 59, 6, 63, 57, 62, 11, 36, 20, 34, 44, 52,
]

function wbiMixinKey(imgKey, subKey) {
  const raw = imgKey + subKey
  return MIXIN_TAB.map((i) => raw[i])
    .join('')
    .slice(0, 32)
}

function wbiSign(params, mixinKey, now = Date.now()) {
  const payload = { ...params, wts: Math.floor(now / 1000) }
  const query = Object.keys(payload)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(payload[k]).replace(/[!'()*]/g, ''))}`)
    .join('&')
  return `${query}&w_rid=${md5(query + mixinKey)}`
}

const BV_TABLE = 'FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf'

function av2bv(aid) {
  const out = 'BV1000000000'.split('')
  let tmp = ((1n << 51n) | BigInt(aid)) ^ 23442827791579n
  for (let i = out.length - 1; tmp > 0n; i--) {
    out[i] = BV_TABLE[Number(tmp % 58n)]
    tmp /= 58n
  }
  ;[out[3], out[9]] = [out[9], out[3]]
  ;[out[4], out[7]] = [out[7], out[4]]
  return out.join('')
}

// ---- src/bili-home/bili/http.js
// JSON requests: GM_xmlhttpRequest for app and passport hosts, the page's own fetch for api.bilibili.com

class BiliError extends Error {
  constructor(code, message) {
    super(`${message} (${code})`)
    this.code = code
  }
}

function unwrap(json) {
  if (!json || typeof json !== 'object') throw new BiliError(-1, '返回不是 JSON')
  if (json.code !== 0) throw new BiliError(json.code, json.message || json.msg || '请求失败')
  return json.data
}

function gmJson({ method = 'GET', url, form, headers = {}, anonymous = false, timeout = 15000 }) {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method,
      url,
      data: form ? form.toString() : undefined,
      headers: form ? { 'Content-Type': 'application/x-www-form-urlencoded', ...headers } : headers,
      anonymous,
      timeout,
      responseType: 'json',
      onload: (res) => {
        let json = res.response
        if (typeof json === 'string' || !json) {
          try {
            json = JSON.parse(res.responseText)
          } catch {
            json = null
          }
        }
        try {
          resolve(unwrap(json))
        } catch (err) {
          reject(err)
        }
      },
      onerror: () => reject(new BiliError(-1, '网络错误')),
      ontimeout: () => reject(new BiliError(-1, '请求超时')),
    })
  })
}

// The page's fetch sends the same cookies, Origin and Referer as Bilibili's own requests; the sandbox fetch in Firefox does not
function pageFetch(url, init) {
  const page = typeof unsafeWindow === 'object' && unsafeWindow ? unsafeWindow : window
  const opts = { credentials: 'include', ...init }
  if (opts.body instanceof URLSearchParams) {
    opts.headers = { 'Content-Type': 'application/x-www-form-urlencoded', ...opts.headers }
    opts.body = opts.body.toString()
  }
  return page.fetch(url, typeof cloneInto === 'function' ? cloneInto(opts, page) : opts)
}

async function webRaw(url, init = {}) {
  const res = await pageFetch(url, init)
  try {
    return JSON.parse(await res.text())
  } catch {
    return null
  }
}

async function webJson(url, init = {}) {
  return unwrap(await webRaw(url, init))
}

function cookie(name) {
  const hit = document.cookie.split('; ').find((p) => p.startsWith(`${name}=`))
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : ''
}

function webMid() {
  return cookie('DedeUserID')
}

function csrf() {
  return cookie('bili_jct')
}

// ---- src/bili-home/bili/feed-source.js
// Recommendation sources normalized to FeedItem; the app source mirrors PiliPlus's phone request

const APP_UA =
  'Mozilla/5.0 BiliDroid/2.0.1 (bbcallen@gmail.com) os/android model/android_hd mobi_app/android_hd build/2001100 channel/master innerVer/2001100 osVer/15 network/2'

function https(url) {
  return (url || '').replace(/^\/\//, 'https://').replace(/^http:/, 'https:')
}

function parseClock(text) {
  if (!text || !/^\d+(:\d+)+$/.test(text)) return 0
  return text.split(':').reduce((sum, part) => sum * 60 + Number(part), 0)
}

function reasonsOf(threePoint, type) {
  const entry = (threePoint || []).find((t) => t.type === type)
  return (entry?.reasons || []).map((r) => ({ id: r.id, name: r.name, toast: r.toast }))
}

function fromAppItem(it) {
  const aid = Number(it.player_args?.aid || it.args?.aid || it.param) || 0
  const isVideo = it.goto === 'av' && aid > 0
  const bvid = it.bvid || (isVideo ? av2bv(aid) : '')
  return {
    id: `${it.goto}:${it.param}`,
    aid,
    bvid,
    title: it.title || '',
    cover: https(it.cover),
    duration: it.player_args?.duration || parseClock(it.cover_right_text),
    owner: { mid: String(it.args?.up_id || ''), name: it.args?.up_name || '' },
    views: it.cover_left_text_1 || '',
    danmaku: it.cover_left_text_2 || '',
    reason: it.rcmd_reason_style?.text || it.rcmd_reason || '',
    pubdate: 0,
    since: (it.desc || '').split('·')[1]?.trim() || '',
    url: bvid ? `https://www.bilibili.com/video/${bvid}` : https(it.uri),
    isAd: !!it.ad_info || /ad/.test(it.card_goto || '') || /ad/.test(it.goto || '') || !isVideo || it.can_play === 0,
    dislikeReasons: reasonsOf(it.three_point_v2, 'dislike'),
    feedbackReasons: reasonsOf(it.three_point_v2, 'feedback'),
    raw: { goto: it.goto, param: it.param, rid: it.args?.rid, tagId: it.args?.tid },
    source: 'app',
  }
}

function fromWebItem(it) {
  const bvid = it.bvid || ''
  return {
    id: `av:${it.id}`,
    aid: it.id,
    bvid,
    title: it.title || '',
    cover: https(it.pic),
    duration: it.duration || 0,
    owner: { mid: String(it.owner?.mid || ''), name: it.owner?.name || '' },
    views: it.stat?.view ?? '',
    danmaku: it.stat?.danmaku ?? '',
    reason: it.rcmd_reason?.content || '',
    pubdate: it.pubdate || 0,
    since: '',
    url: bvid ? `https://www.bilibili.com/video/${bvid}` : https(it.uri),
    isAd: it.goto !== 'av' || !!it.business_info,
    dislikeReasons: [],
    feedbackReasons: [],
    raw: { goto: it.goto, param: String(it.id), trackId: it.track_id || '' },
    source: 'web',
  }
}

function appHeaders(buvid, mid) {
  return {
    'User-Agent': APP_UA,
    buvid,
    env: 'prod',
    'app-key': 'android_hd',
    fp_local: '1'.repeat(64),
    fp_remote: '1'.repeat(64),
    session_id: '11111111',
    'x-bili-trace-id': '11111111111111111111111111111111:1111111111111111:0:0',
    'x-bili-mid': mid || '',
    'bili-http-engine': 'cronet',
  }
}

function createAppSource({ accessKey, mid, buvid }) {
  let idx = 0
  return async function fetchPage() {
    const params = {
      access_key: accessKey,
      build: 9210300,
      c_locale: 'zh_CN',
      channel: 'master',
      column: 2,
      device: 'phone',
      device_name: 'android',
      device_type: 0,
      disable_rcmd: 0,
      flush: 8,
      fnval: 976,
      fnver: 0,
      force_host: 2,
      fourk: 1,
      guidance: 1,
      https_url_req: 1,
      idx,
      mobi_app: 'android',
      network: 'wifi',
      platform: 'android',
      player_net: 1,
      pull: idx === 0 ? 'true' : 'false',
      qn: 32,
      recsys_mode: 0,
      s_locale: 'zh_CN',
      statistics: '{"appId":1,"platform":3,"version":"8.43.0","abtest":""}',
      voice_balance: 0,
    }
    const data = await gmJson({
      url: `https://app.bilibili.com/x/v2/feed/index?${appSign(params)}`,
      headers: appHeaders(buvid, mid),
      anonymous: true,
    })
    const items = (data?.items || []).map(fromAppItem)
    idx = Math.max(idx + items.length, ...(data?.items || []).map((i) => Number(i.idx) || 0))
    return { items, done: false }
  }
}

let nav = null

// nav answers -101 when logged out but still carries the WBI keys, so it doubles as the login check
async function loadNav() {
  if (nav) return nav
  const res = await webRaw('https://api.bilibili.com/x/web-interface/nav')
  const img = res?.data?.wbi_img
  if (!img) throw new BiliError(res?.code ?? -1, '取不到 WBI 密钥')
  const name = (u) => u.slice(u.lastIndexOf('/') + 1, u.lastIndexOf('.'))
  nav = { mixinKey: wbiMixinKey(name(img.img_url), name(img.sub_url)), login: res.data.isLogin ? res.data.uname || '已登录' : '' }
  return nav
}

async function wbiKey() {
  return (await loadNav()).mixinKey
}

// The account name the page's cookies log in as, or '' when they do not
async function webLogin() {
  return (await loadNav()).login
}

function createWebSource() {
  let freshIdx = 1
  let lastShow = []
  return async function fetchPage() {
    const params = {
      web_location: 1430650,
      y_num: 4,
      fresh_type: 3,
      feed_version: 'V8',
      homepage_ver: 1,
      ps: 12,
      fresh_idx: freshIdx,
      fresh_idx_1h: freshIdx,
      brush: freshIdx,
      fetch_row: 3 * freshIdx + 1,
      last_y_num: 4,
      last_showlist: lastShow.join(','),
    }
    freshIdx++
    const data = await webJson(`https://api.bilibili.com/x/web-interface/wbi/index/top/feed/rcmd?${wbiSign(params, await wbiKey())}`)
    const items = (data?.item || []).map(fromWebItem)
    lastShow = items.filter((it) => !it.isAd).map((it) => `av_${it.aid}`)
    return { items, done: false }
  }
}

// 热门 then 每周必看, used only when filters leave a batch short
function createFallbackSource() {
  let pn = 1
  return async function fallbackPage() {
    const data = await webJson(`https://api.bilibili.com/x/web-interface/popular?ps=20&pn=${pn++}`)
    return (data?.list || []).map((it) => ({
      ...fromWebItem({ ...it, goto: 'av', id: it.aid }),
      reason: it.rcmd_reason?.content || '热门',
    }))
  }
}

// ---- src/bili-home/bili/account.js
// Server-side account actions: app authorization, dislike feedback, real blocking, official lists

const PASSPORT = 'https://passport.bilibili.com/x/passport-tv-login'

function newBuvid() {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  return `XY${hex[2]}${hex[12]}${hex[22]}${hex}`
}

// Confirms a TV login code with the browser's web session, so no QR scan is needed
async function authorize(now = Date.now()) {
  if (!webMid() || !csrf()) throw new BiliError(-101, '先在网页上登录 B 站')
  const code = await gmJson({ method: 'POST', url: `${PASSPORT}/qrcode/auth_code`, form: appSign({ local_id: 0 }), anonymous: true })
  await gmJson({
    method: 'POST',
    url: `${PASSPORT}/h5/qrcode/confirm`,
    form: new URLSearchParams({ auth_code: code.auth_code, csrf: csrf(), scanning_type: '3' }),
  })
  const tok = await gmJson({
    method: 'POST',
    url: `${PASSPORT}/qrcode/poll`,
    form: appSign({ auth_code: code.auth_code, local_id: 0 }),
    anonymous: true,
  })
  const info = tok.token_info || tok
  return {
    accessKey: info.access_token,
    refreshToken: info.refresh_token,
    mid: String(info.mid || tok.mid),
    expiresAt: now + (info.expires_in || 0) * 1000,
  }
}

function authUsable(auth, now = Date.now()) {
  return !!auth?.accessKey && auth.mid === webMid() && (!auth.expiresAt || auth.expiresAt > now)
}

function feedbackParams(item, reason, auth) {
  return {
    access_key: auth.accessKey,
    goto: item.raw.goto,
    id: item.raw.param,
    [reason.kind === 'feedback' ? 'feedback_id' : 'reason_id']: reason.id,
    build: 1,
    mobi_app: 'android',
  }
}

// Tells the recommender this card is unwanted; `cancel` takes it back
function sendDislike(item, reason, auth, buvid, cancel = false) {
  const path = cancel ? 'dislike/cancel' : 'dislike'
  return gmJson({
    url: `https://app.bilibili.com/x/feed/${path}?${appSign(feedbackParams(item, reason, auth))}`,
    headers: appHeaders(buvid, auth.mid),
    anonymous: true,
  })
}

// The web homepage's own feedback: reason 1 不感兴趣, reason 4 不想看此 UP
async function sendWebDislike(item, reasonId, cancel = false) {
  const form = new URLSearchParams({
    app_id: '100',
    platform: '5',
    from_spmid: '',
    spmid: '333.1007.0.0',
    goto: 'av',
    id: String(item.aid),
    mid: item.owner.mid,
    track_id: item.raw.trackId || '',
    feedback_page: '1',
    reason_id: String(reasonId),
    csrf: csrf(),
  })
  const path = cancel ? 'dislike/cancel' : 'dislike'
  const query = wbiSign({}, await wbiKey())
  await webJson(`https://api.bilibili.com/x/web-interface/feedback/${path}?${query}`, { method: 'POST', body: form })
}

// act 5 adds to the official blacklist, act 6 removes
async function setBlocked(mid, blocked) {
  const body = new URLSearchParams({ fid: String(mid), act: blocked ? '5' : '6', re_src: '11', csrf: csrf() })
  try {
    await webJson('https://api.bilibili.com/x/relation/modify', { method: 'POST', body })
  } catch (err) {
    if (err.code !== 22120) throw err
  }
}

async function fetchBlacklist(maxPages = 20) {
  const out = {}
  for (let pn = 1; pn <= maxPages; pn++) {
    const data = await webJson(`https://api.bilibili.com/x/relation/blacks?pn=${pn}&ps=50`)
    for (const u of data?.list || []) out[String(u.mid)] = { name: u.uname, at: (u.mtime || 0) * 1000, official: true }
    if (!data?.list?.length || pn * 50 >= (data.total || 0)) break
  }
  return out
}

// Official watch history covers what was watched on the phone too
async function fetchHistory(sinceSec, maxPages = 10) {
  const out = []
  let cursor = ''
  for (let i = 0; i < maxPages; i++) {
    const data = await webJson(`https://api.bilibili.com/x/web-interface/history/cursor?type=archive&ps=30${cursor}`)
    const list = data?.list || []
    for (const h of list) {
      if (h.history?.bvid) out.push({ bvid: h.history.bvid, title: h.title, mid: String(h.author_mid || ''), at: h.view_at * 1000 })
    }
    const last = list[list.length - 1]
    if (!last || last.view_at < sinceSec || !data.cursor?.max) break
    cursor = `&max=${data.cursor.max}&view_at=${data.cursor.view_at}&business=${data.cursor.business}`
  }
  return out
}

// ---- src/bili-home/runtime/recorder.js
// Runs on every Bilibili page: records watched videos and keeps blocks and history in sync with the account

const SYNC_EVERY_MS = 30 * 60 * 1000

// Official entries mirror the account; local-only entries (made while logged out) are kept
function mergeBlacklist(local, official) {
  const next = {}
  for (const [mid, v] of Object.entries(local)) if (!v.official) next[mid] = v
  return { ...next, ...official }
}

function mergeHistory(local, entries) {
  const next = { ...local }
  for (const e of entries) {
    const cur = next[e.bvid]
    next[e.bvid] = { ...cur, title: e.title, mid: e.mid, at: Math.max(cur?.at || 0, e.at) }
  }
  return next
}

async function syncAccount(now = Date.now()) {
  if (!webMid()) return
  const sync = read('sync', {})
  if (now - (sync.at || 0) < SYNC_EVERY_MS) return
  write('sync', { ...sync, at: now })
  try {
    const official = await fetchBlacklist()
    updateMap('blocks', (local) => mergeBlacklist(local, official))
  } catch (err) {
    console.warn('[hx-bili] 黑名单同步失败', err)
  }
  try {
    const since = Math.floor((sync.historyAt || now - 30 * 86400000) / 1000)
    const entries = await fetchHistory(since)
    updateMap('history', (local) => mergeHistory(local, entries))
    write('sync', { ...read('sync', {}), historyAt: now })
  } catch (err) {
    console.warn('[hx-bili] 历史同步失败', err)
  }
}

function recordView(bvid, patch, now = Date.now()) {
  updateMap('history', (h) => ({ ...h, [bvid]: { ...h[bvid], ...patch, at: now, local: true } }))
}

// Counts seconds the player actually plays, per BV, across in-page navigation
function startWatchRecorder() {
  let bvid = null
  let pending = 0
  setInterval(() => {
    const cur = bvidOf(location.href)
    if (cur !== bvid) {
      flush()
      bvid = cur
      if (bvid) recordView(bvid, { title: document.title.replace(/_哔哩哔哩_bilibili$/, '') })
    }
    const video = document.querySelector('video')
    if (bvid && video && !video.paused && !document.hidden) pending += 1
    if (pending >= 15) flush()
  }, 1000)
  addEventListener('pagehide', flush)

  function flush() {
    if (!bvid || !pending) return
    const add = pending
    pending = 0
    const sec = (read('history', {})[bvid]?.sec || 0) + add
    recordView(bvid, { sec, title: document.title.replace(/_哔哩哔哩_bilibili$/, '') })
  }
}

// ---- src/bili-home/ui/bewly.js
// HX 推荐 as one more tab on BewlyBewly's home page; Bewly keeps its top bar, tabs, dock and other pages

// While our tab is on, Bewly's own tab page is hidden and its highlighted tab looks idle
const BEWLY_CSS = `
main[data-hx-feed] > header ~ :not(hx-bili-feed) { display: none !important; }
main[data-hx-feed] .home-tabs-inside button.tab-activated:not([data-hx-tab]) { background: transparent !important; color: var(--bew-text-2) !important; }
`

function isBewlyPage() {
  return !!document.querySelector('#bewly') || document.documentElement.classList.contains('bewly-design')
}

// Bewly mounts its app in the open shadow root of #bewly; the home tabs live in header > .home-tabs-inside
function findBewlyHome() {
  const shadow = document.querySelector('#bewly')?.shadowRoot
  const tab = shadow?.querySelector('.home-tabs-inside button:not([data-hx-tab])')
  const header = tab?.closest('header')
  return header?.parentElement ? { shadow, tab, header, main: header.parentElement } : null
}

const styled = new WeakSet()
const watched = new WeakSet()

function addStyle(shadow) {
  if (styled.has(shadow)) return
  styled.add(shadow)
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(BEWLY_CSS)
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet]
  } catch {
    const style = document.createElement('style')
    style.textContent = BEWLY_CSS
    shadow.append(style)
  }
}

// host is the detached element that holds the HX feed; attach() is safe to call on every tick
function createBewlyTab(host, { label, onChange }) {
  let home = null
  let button = null
  let active = false

  function set(on) {
    active = on
    host.hidden = !on
    home?.main.toggleAttribute('data-hx-feed', on)
    button?.classList.toggle('tab-activated', on)
    onChange(on)
  }

  function attach() {
    const found = findBewlyHome()
    if (!found) return false
    if (home?.main === found.main && button?.isConnected && host.isConnected) return true
    home = found
    addStyle(found.shadow)
    found.header.after(host)
    // A clone keeps Bewly's scoped and attribute styles, so the tab looks native in every Bewly theme
    button = found.tab.cloneNode(false)
    button.classList.remove('tab-activated')
    button.setAttribute('data-hx-tab', '')
    const text = found.tab.querySelector('span')?.cloneNode(false) || document.createElement('span')
    text.textContent = label
    button.append(text)
    button.addEventListener('click', () => set(true))
    const bar = found.tab.parentElement
    bar.append(button)
    if (!watched.has(bar)) {
      watched.add(bar)
      bar.addEventListener(
        'click',
        (e) => {
          const hit = e.target.closest?.('button')
          if (hit && !hit.hasAttribute('data-hx-tab') && active) set(false)
        },
        true,
      )
    }
    set(active)
    return true
  }

  return { attach, set, isActive: () => active }
}

// ---- src/bili-home/ui/tokens.js
// Generated by tools/sync-hx-ui-tokens.mjs from HX-UI 2.23.0 src/styles/theme.css; do not edit

const HX_UI_VERSION = '2.23.0'

const TOKENS_CSS = `
:host {
  --radius: 0.75rem;
  --background: oklch(0.995 0 0);
  --foreground: oklch(0.17 0.005 270);
  --card: oklch(1 0 0);
  --card-foreground: var(--foreground);
  --popover: oklch(1 0 0);
  --popover-foreground: var(--foreground);
  --primary: oklch(0.21 0.006 270);
  --primary-foreground: oklch(0.985 0 0);
  --secondary: oklch(0.967 0.002 270);
  --secondary-foreground: oklch(0.21 0.006 270);
  --muted: oklch(0.967 0.002 270);
  --muted-foreground: oklch(0.52 0.012 270);
  --accent: oklch(0.955 0.004 270);
  --accent-foreground: oklch(0.21 0.006 270);
  --destructive: oklch(0.58 0.22 27);
  --success: oklch(0.63 0.16 152);
  --warning: oklch(0.76 0.16 70);
  --info: oklch(0.62 0.17 250);
  --border: oklch(0.92 0.004 270);
  --input: oklch(0.92 0.004 270);
  --ring: oklch(0.65 0.02 270);
  --brand: oklch(0.58 0.2 275);
  --brand-foreground: oklch(0.985 0 0);
  --brand-soft: oklch(0.58 0.2 275 / 0.12);
  --chart-1: var(--brand);
  --chart-2: oklch(0.7 0.14 190);
  --chart-3: oklch(0.75 0.15 75);
  --chart-4: oklch(0.65 0.2 330);
  --chart-5: oklch(0.6 0.12 150);
  --spectrum-1: oklch(0.66 0.24 25);
  --spectrum-2: oklch(0.76 0.17 55);
  --spectrum-3: oklch(0.87 0.15 90);
  --spectrum-4: oklch(0.82 0.2 145);
  --spectrum-5: oklch(0.83 0.13 205);
  --spectrum-6: oklch(0.62 0.2 262);
  --spectrum-7: oklch(0.62 0.25 305);
  --sidebar: oklch(0.985 0.001 270);
  --sidebar-foreground: var(--foreground);
  --sidebar-primary: var(--primary);
  --sidebar-primary-foreground: var(--primary-foreground);
  --sidebar-accent: var(--accent);
  --sidebar-accent-foreground: var(--accent-foreground);
  --sidebar-border: var(--border);
  --sidebar-ring: var(--ring);
  --shadow-soft: 0 1px 2px oklch(0 0 0 / 0.04), 0 4px 16px -4px oklch(0 0 0 / 0.08);
  --shadow-float: 0 2px 6px oklch(0 0 0 / 0.05), 0 24px 48px -12px oklch(0 0 0 / 0.18);
  --hx-overlay-bg: oklch(0 0 0 / 0.5);
  --ease-out: cubic-bezier(0.22, 1, 0.36, 1);
  --ease-in-out: cubic-bezier(0.65, 0, 0.35, 1);
  --ease-spring: cubic-bezier(0.34, 1.56, 0.64, 1);
  --dur-fast: 150ms;
  --dur-base: 250ms;
  --dur-slow: 500ms;
  --ease-settle: linear(0, 0.112 6.25%, 0.315 12.5%, 0.508 18.75%, 0.662 25%, 0.775 31.25%, 0.853 37.5%, 0.906 43.75%, 0.94 50%, 0.977 62.5%, 0.992 75%, 0.998 87.5%, 1);
  --dur-settle: 400ms;
}
:host(.hx-dark) {
  --background: oklch(0.145 0.004 270);
  --foreground: oklch(0.97 0.002 270);
  --card: oklch(0.18 0.005 270);
  --card-foreground: var(--foreground);
  --popover: oklch(0.2 0.006 270);
  --popover-foreground: var(--foreground);
  --primary: oklch(0.96 0.002 270);
  --primary-foreground: oklch(0.18 0.005 270);
  --secondary: oklch(0.25 0.006 270);
  --secondary-foreground: var(--foreground);
  --muted: oklch(0.23 0.006 270);
  --muted-foreground: oklch(0.7 0.012 270);
  --accent: oklch(0.26 0.008 270);
  --accent-foreground: var(--foreground);
  --destructive: oklch(0.68 0.2 25);
  --success: oklch(0.72 0.16 152);
  --warning: oklch(0.8 0.15 75);
  --info: oklch(0.7 0.15 250);
  --border: oklch(1 0 0 / 0.09);
  --input: oklch(1 0 0 / 0.12);
  --ring: oklch(0.55 0.02 270);
  --brand: oklch(0.68 0.19 275);
  --brand-soft: oklch(0.68 0.19 275 / 0.16);
  --sidebar: oklch(0.165 0.005 270);
  --shadow-soft: 0 1px 2px oklch(0 0 0 / 0.3), 0 4px 16px -4px oklch(0 0 0 / 0.4);
  --shadow-float: 0 2px 6px oklch(0 0 0 / 0.3), 0 24px 48px -12px oklch(0 0 0 / 0.6);
}
`

// ---- src/bili-home/ui/styles.js
// Component styles on HX-UI tokens; inside BewlyBewly the --hx-bili-* slots take Bewly's theme variables, so text follows its light and dark themes

const STYLES_CSS = `
:host {
  --hx-bili-accent: var(--bew-theme-color, var(--brand_pink, var(--brand)));
  --hx-bili-accent-soft: var(--bew-theme-color-20, var(--brand-soft));
  --hx-bili-fg: var(--bew-text-1, var(--foreground));
  --hx-bili-fg-2: var(--bew-text-2, var(--muted-foreground));
  --hx-bili-bg: var(--bew-bg, var(--background));
  --hx-bili-fill: var(--bew-fill-1, var(--secondary));
  --hx-bili-border: var(--bew-border-color, var(--border));
  --hx-bili-on-scrim: var(--primary-foreground);
  --hx-bili-top: 64px;
  all: initial;
  color-scheme: light;
  font: 14px/1.5 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: var(--hx-bili-fg);
}
:host(.hx-dark) { color-scheme: dark; --hx-bili-on-scrim: var(--foreground); }
:host([hidden]) { display: none !important; }
:host(hx-bili-feed) { display: block; margin-bottom: 24px; }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--hx-bili-accent); outline-offset: 2px; }

.btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: calc(var(--radius) - 4px);
  border: 1px solid var(--border); background: var(--card); transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out); }
.btn:hover { background: var(--accent); }
.btn.primary { background: var(--hx-bili-accent); border-color: transparent; color: var(--brand-foreground); }
.btn.ghost { border-color: transparent; background: transparent; }
.btn.danger { color: var(--destructive); }
.btn svg { width: 16px; height: 16px; }
.icon-btn { width: 32px; padding: 0; justify-content: center; }

.dock { position: fixed; right: 20px; bottom: 24px; z-index: 2147482400; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
.dock-main { height: 44px; padding: 0 16px 0 12px; border-radius: 999px; box-shadow: var(--shadow-float); }
.dock-main .ring { width: 22px; height: 22px; }

.feed { position: fixed; inset: var(--hx-bili-top) 0 0 0; z-index: 2147482000; overflow-y: auto; overscroll-behavior: contain; background: var(--hx-bili-bg);
  opacity: 1; transform: none; transition: opacity var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-out); }
.feed[hidden] { display: block; opacity: 0; transform: translateY(8px); pointer-events: none; visibility: hidden; }
.bar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 8px; padding: 12px 24px;
  background: var(--hx-bili-bg); border-bottom: 1px solid var(--hx-bili-border); }
.feed.inline { position: static; overflow: visible; background: transparent; }
.feed.inline .bar { position: static; padding: 0 0 8px; background: transparent; border: 0; }
.feed.inline .bar h1 { display: none; }
.feed.inline .status { padding: 0 0 4px; }
.feed.inline .grid { padding: 12px 0 0; }
.bar h1 { margin: 0 8px 0 0; font-size: 16px; font-weight: 650; }
.chip { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px;
  background: var(--hx-bili-fill); color: var(--hx-bili-fg-2); }
.chip.accent { background: var(--hx-bili-accent-soft); color: var(--hx-bili-fg); }
.spacer { flex: 1; }
.status { padding: 8px 24px 0; font-size: 12px; color: var(--hx-bili-fg-2); }

.grid { display: grid; gap: 20px 16px; padding: 16px 24px 24px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.card { position: relative; display: flex; flex-direction: column; gap: 8px; min-width: 0; animation: hx-in var(--dur-base) var(--ease-out) both; }
.cover { position: relative; display: block; aspect-ratio: 16 / 10; border-radius: var(--radius); overflow: hidden; background: var(--hx-bili-fill); }
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform var(--dur-slow) var(--ease-out); }
.card:hover .cover img { transform: scale(1.03); }
.cover .duration { position: absolute; right: 8px; bottom: 8px; padding: 1px 6px; border-radius: 6px; font-size: 12px;
  font-variant-numeric: tabular-nums; background: linear-gradient(var(--hx-overlay-bg) 0 0), var(--hx-overlay-bg); color: var(--hx-bili-on-scrim); }
.title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 0; font-size: 14px; font-weight: 550;
  color: var(--hx-bili-fg); text-decoration: none; }
.title:hover { color: var(--hx-bili-accent); }
.sub { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; color: var(--hx-bili-fg-2); }
.stats { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; color: var(--hx-bili-fg-2); font-variant-numeric: tabular-nums; }
.sub a { color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub a:hover { color: var(--hx-bili-accent); }
.actions { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px; opacity: 0; transition: opacity var(--dur-fast) var(--ease-out); }
.card:hover .actions, .card:focus-within .actions { opacity: 1; }
.actions .btn { height: 28px; width: 28px; padding: 0; justify-content: center; border: 0;
  background: linear-gradient(var(--hx-overlay-bg) 0 0), var(--hx-overlay-bg); color: var(--hx-bili-on-scrim); }
.card.gone { opacity: .45; }
.card.gone .cover { filter: grayscale(1); }
.chip.soft { color: var(--hx-bili-fg); box-shadow: inset 0 0 0 1px var(--warning); }

.menu { position: absolute; top: 40px; right: 8px; z-index: 3; min-width: 180px; padding: 6px; border-radius: var(--radius);
  background: var(--popover); color: var(--popover-foreground); border: 1px solid var(--border); box-shadow: var(--shadow-float); }
.menu button { display: block; width: 100%; padding: 6px 10px; text-align: left; border: 0; border-radius: calc(var(--radius) - 6px); background: transparent; }
.menu button:hover { background: var(--accent); }
.menu .label { padding: 4px 10px; font-size: 12px; color: var(--muted-foreground); }

.sentinel { display: flex; justify-content: center; padding: 24px; color: var(--hx-bili-fg-2); font-size: 13px; }
.skeleton { aspect-ratio: 16 / 10; border-radius: var(--radius); background: var(--hx-bili-fill); animation: hx-pulse 1.2s var(--ease-in-out) infinite alternate; }

.panel { position: fixed; top: var(--hx-bili-top); right: 0; bottom: 0; z-index: 2147482500; width: min(420px, 100vw); overflow-y: auto;
  padding: 20px; background: var(--card); color: var(--card-foreground); border-left: 1px solid var(--border); box-shadow: var(--shadow-float);
  transition: transform var(--dur-base) var(--ease-out); }
.panel[hidden] { display: block; transform: translateX(105%); visibility: hidden; }
.panel h2 { margin: 20px 0 8px; font-size: 13px; font-weight: 650; color: var(--muted-foreground); }
.panel h2:first-child { margin-top: 0; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0; }
.row input[type=number], .row select, .row textarea { width: 120px; height: 30px; padding: 0 8px; border-radius: calc(var(--radius) - 6px);
  border: 1px solid var(--input); background: var(--background); color: var(--foreground); font: inherit; }
.row textarea { width: 100%; height: 64px; padding: 6px 8px; resize: vertical; }
.hint { margin: 2px 0 6px; font-size: 12px; color: var(--muted-foreground); }
.list { display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow-y: auto; }
.list .row { padding: 4px 8px; border-radius: calc(var(--radius) - 6px); background: var(--secondary); }

.lock { position: fixed; inset: 0; z-index: 2147483600; display: grid; place-items: center; background: var(--hx-overlay-bg);
  backdrop-filter: blur(12px); animation: hx-fade var(--dur-base) var(--ease-out) both; }
.lock.below-bar { inset: var(--hx-bili-top) 0 0 0; }
.lock .box { width: min(420px, 92vw); padding: 28px; border-radius: calc(var(--radius) + 4px); text-align: center;
  background: var(--card); color: var(--card-foreground); box-shadow: var(--shadow-float); }
.lock .big { margin: 12px 0; font-size: 40px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--hx-bili-accent); }
.lock p { margin: 4px 0 16px; color: var(--muted-foreground); }

.toast { position: fixed; left: 50%; bottom: 32px; z-index: 2147483500; transform: translateX(-50%); display: flex; align-items: center; gap: 12px;
  padding: 10px 16px; border-radius: var(--radius); background: var(--popover); color: var(--popover-foreground);
  border: 1px solid var(--border); box-shadow: var(--shadow-float); animation: hx-in var(--dur-base) var(--ease-out) both; }

@keyframes hx-in { from { opacity: 0; transform: translateY(6px); } }
@keyframes hx-fade { from { opacity: 0; } }
@keyframes hx-pulse { to { opacity: .55; } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`

// ---- src/bili-home/ui/dom.js
// Shadow-root host, element builder, icons and toast

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue
    if (k.startsWith('on')) el.addEventListener(k.slice(2).toLowerCase(), v)
    else if (k === 'class') el.className = v
    else if (k === 'html') el.innerHTML = v
    else el.setAttribute(k, v === true ? '' : String(v))
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c instanceof Node ? c : String(c))
  return el
}

const PATHS = {
  thumbDown: 'M10 15v4a3 3 0 0 0 3 3l4-9V2H5.7a2 2 0 0 0-2 1.7l-1.4 9A2 2 0 0 0 4.3 15zm7-13h3a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-3',
  userX: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8m8-3 5 5m0-5-5 5',
  refresh: 'M21 12a9 9 0 1 1-2.6-6.4M21 3v6h-6',
  gear: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6m7.4-3a7.4 7.4 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.5 3h-5l-.4 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.4 2.6h5l.4-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2',
  x: 'M18 6 6 18M6 6l12 12',
  undo: 'M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-1',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
}

function icon(name) {
  const span = document.createElement('span')
  span.style.display = 'inline-flex'
  span.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${PATHS[name]}"/></svg>`
  return span
}

function isDark() {
  const cls = document.documentElement.classList
  if (cls.contains('dark') || cls.contains('bili_dark')) return true
  if (cls.contains('light')) return false
  return matchMedia('(prefers-color-scheme: dark)').matches
}

// A host with its own shadow root; adoptedStyleSheets are not subject to the page's style-src CSP
// parent null leaves the host detached for the caller to place
function mountRoot(tag = 'hx-bili-home', parent = document.documentElement) {
  const host = document.createElement(tag)
  const root = host.attachShadow({ mode: 'open' })
  const css = TOKENS_CSS + STYLES_CSS
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(css)
    root.adoptedStyleSheets = [sheet]
  } catch {
    root.append(h('style', {}, css))
  }
  const syncTheme = () => {
    host.classList.toggle('hx-dark', isDark())
    const bar = document.querySelector('.bili-header__bar, #bewly-top-bar, .top-bar, #biliMainHeader')
    const top = bar ? Math.round(bar.getBoundingClientRect().bottom) : 0
    host.style.setProperty('--hx-bili-top', `${top > 0 && top < 200 ? top : 64}px`)
  }
  syncTheme()
  new MutationObserver(syncTheme).observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', syncTheme)
  setTimeout(syncTheme, 1500)
  parent?.append(host)
  return root
}

function toast(root, text, action) {
  root.querySelector('.toast')?.remove()
  const el = h('div', { class: 'toast', role: 'status' }, text)
  if (action) el.append(h('button', { class: 'btn ghost', onclick: () => (el.remove(), action.run()) }, action.label))
  root.append(el)
  setTimeout(() => el.remove(), action ? 6000 : 2800)
}

// ---- src/bili-home/ui/dock.js
// Floating entry on the home page: toggles HX 推荐 and shows today's usage as a ring

function createDock(root, { onToggle }) {
  const arc = document.createElementNS('http://www.w3.org/2000/svg', 'circle')
  const ring = h('span', { class: 'ring', 'aria-hidden': 'true' })
  ring.innerHTML =
    '<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="9" fill="none" stroke="var(--border)" stroke-width="3"/></svg>'
  for (const [k, v] of Object.entries({
    cx: 12,
    cy: 12,
    r: 9,
    fill: 'none',
    'stroke-width': 3,
    'stroke-linecap': 'round',
    transform: 'rotate(-90 12 12)',
  }))
    arc.setAttribute(k, v)
  arc.setAttribute('stroke', 'var(--hx-bili-accent)')
  arc.setAttribute('stroke-dasharray', `0 ${2 * Math.PI * 9}`)
  ring.querySelector('svg').append(arc)
  const label = h('span', {}, 'HX 推荐')
  const button = h('button', { class: 'btn dock-main', onclick: onToggle, 'aria-label': '展开或收起 HX 推荐' }, ring, label)
  const dock = h('div', { class: 'dock' }, button)
  root.append(dock)

  return {
    update(verdict, summary) {
      const cfg = settings().guard
      const frac = cfg.enabled && cfg.dailyMin ? Math.min(1, summary.totalSec / (cfg.dailyMin * 60)) : 0
      const len = 2 * Math.PI * 9
      arc.setAttribute('stroke-dasharray', `${frac * len} ${len}`)
      arc.setAttribute('stroke', verdict.state === 'warn' ? 'var(--warning)' : 'var(--hx-bili-accent)')
      button.title = `今天已用 ${Math.round(summary.totalSec / 60)} 分钟`
    },
    setVisible(v) {
      dock.hidden = !v
    },
  }
}

// ---- src/bili-home/core/rules.js
// Filter rules over FeedItem; hard rules never let an item through, soft ones may refill a short batch

const RULES = [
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
function judge(item, ctx) {
  for (const rule of RULES) if (rule.test(item, ctx)) return rule
  return null
}

function makeContext({ settings, blocks, dislikes, watched, impressions, shown }) {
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

// ---- src/bili-home/core/feed-engine.js
// Pulls pages until a batch has enough kept items; then refills from soft rejects, then from a fallback list

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

// pageDelay() returns the pause before each extra page, so background paging does not hammer the API
function createFeedEngine({ fetchPage, fallbackPage, context, minBatch, maxRounds, pageDelay = () => 0 }) {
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

// ---- src/bili-home/core/format.js
// Card numbers and dates in the wording Bilibili and BewlyBewly use

function count(n) {
  if (typeof n === 'string') return n
  if (!Number.isFinite(n) || n < 0) return ''
  if (n >= 1e8) return `${(n / 1e8).toFixed(1).replace(/\.0$/, '')}亿`
  if (n >= 1e4) return `${(n / 1e4).toFixed(1).replace(/\.0$/, '')}万`
  return String(n)
}

function timeSince(ms, now = Date.now()) {
  const sec = Math.max(0, (now - ms) / 1000)
  if (sec < 60) return '刚刚'
  if (sec < 3600) return `${Math.floor(sec / 60)}分钟前`
  if (sec < 86400) return `${Math.floor(sec / 3600)}小时前`
  if (sec < 30 * 86400) return `${Math.floor(sec / 86400)}天前`
  const d = new Date(ms)
  const md = `${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  return d.getFullYear() === new Date(now).getFullYear() ? md : `${d.getFullYear()}-${md}`
}

function duration(sec) {
  if (!sec) return ''
  const h = Math.floor(sec / 3600)
  const m = Math.floor((sec % 3600) / 60)
  const s = String(sec % 60).padStart(2, '0')
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`
}

// ---- src/bili-home/runtime/actions.js
// User actions that change both the account and local memory; each returns an undo

function buvid() {
  let id = read('buvid', '')
  if (!id) {
    id = newBuvid()
    write('buvid', id)
  }
  return id
}

function usableAuth() {
  const auth = read('auth', null)
  return authUsable(auth) ? auth : null
}

const AUTH_RETRY_MS = 86400000

// App recommendations take the web login as-is: confirm a TV login code with the page's cookies, no QR, no click
// BewlyBewly's own access_key lives in its extension storage, which userscripts cannot read
async function autoAuth(now = Date.now()) {
  const auth = usableAuth()
  if (auth || !webMid() || read('authOff', false)) return auth
  if (now - read('authTriedAt', 0) < AUTH_RETRY_MS) return null
  write('authTriedAt', now)
  try {
    write('auth', await authorize(now))
  } catch (err) {
    console.warn('[hx-bili] 自动换取 App 授权失败', err)
  }
  return usableAuth()
}

const WEB_REASONS = [
  { id: 1, name: '不感兴趣', kind: 'web' },
  { id: 4, name: '不想看此 UP 主', kind: 'web' },
]

function rememberDislike(item, reason) {
  updateMap('dislikes', (m) => ({ ...m, [item.id]: { at: Date.now(), title: item.title, reason: reason.name } }))
}

// Reports to Bilibili first; the item is always remembered locally, so a failed report still hides it
// Returns { server, error, undo }
async function dislike(item, reason) {
  const auth = reason.kind === 'web' ? null : usableAuth()
  let server = false
  let error = null
  try {
    if (reason.kind === 'web' && webMid()) {
      await sendWebDislike(item, reason.id)
      server = true
    } else if (auth && item.source === 'app') {
      await sendDislike(item, reason, auth, buvid())
      server = true
    }
  } catch (err) {
    error = err
  }
  rememberDislike(item, reason)
  return {
    server,
    error,
    undo: async () => {
      updateMap('dislikes', (m) => {
        delete m[item.id]
        return m
      })
      if (!server) return
      if (reason.kind === 'web') await sendWebDislike(item, reason.id, true)
      else await sendDislike(item, reason, auth, buvid(), true)
    },
  }
}

// 不想看此 UP: tells the web recommender (reason 4) and, when enabled, adds to the official blacklist
async function block(item, toBlacklist) {
  const { mid, name } = item.owner
  let server = false
  let error = null
  if (webMid()) {
    try {
      if (item.source === 'web') await sendWebDislike(item, 4)
      if (toBlacklist) await setBlocked(mid, true)
      server = true
    } catch (err) {
      error = err
    }
  }
  updateMap('blocks', (m) => ({ ...m, [mid]: { name, at: Date.now(), official: server && toBlacklist } }))
  return { server, error, undo: () => unblock(mid) }
}

async function unblock(mid) {
  const cur = read('blocks', {})[mid]
  if (cur?.official && webMid()) await setBlocked(mid, false)
  updateMap('blocks', (m) => {
    delete m[mid]
    return m
  })
}

function noteImpressions(items, now = Date.now()) {
  updateMap('impressions', (m) => {
    for (const it of items) m[it.id] = { n: (m[it.id]?.n || 0) + 1, at: now }
    return m
  })
}

// ---- src/bili-home/ui/feed-view.js
// The HX 推荐 feed: its own grid, so filtering never empties someone else's page; a Bewly tab or a full-page overlay

const LABELS = Object.fromEntries(RULES.map((r) => [r.id, r.label]))

function recentlyWatched(history, days) {
  const since = Date.now() - days * 86400000
  return Object.keys(history).filter((bvid) => (history[bvid].at || 0) >= since)
}

// Picks the source on the first page, after the App authorization (if any) is in place; the label names the account in use
function chooseSource(cfg, setLabel) {
  let fetchPage = null
  return async () => {
    if (!fetchPage) {
      const auth = cfg.source === 'web' ? null : await autoAuth()
      if (cfg.source === 'web' || (cfg.source === 'auto' && !auth)) {
        fetchPage = createWebSource()
        const page = await fetchPage()
        const login = await webLogin().catch(() => '')
        setLabel(login ? `网页推荐 · ${login}` : '网页推荐 · 未登录')
        return page
      }
      fetchPage = createAppSource({ accessKey: auth?.accessKey || '', mid: auth?.mid || '', buvid: buvid() })
      setLabel(auth ? `App 推荐 · UID ${auth.mid}` : 'App 推荐 · 游客')
    }
    return fetchPage()
  }
}

function stats(item) {
  const since = item.pubdate ? timeSince(item.pubdate * 1000) : item.since
  return [
    item.views !== '' && h('span', {}, `${count(item.views)}播放`),
    item.danmaku !== '' && h('span', {}, `${count(item.danmaku)}弹幕`),
    since && h('time', item.pubdate ? { datetime: new Date(item.pubdate * 1000).toISOString() } : {}, since),
  ].filter(Boolean)
}

function createFeedView(root, { openSettings, ready, inline = false }) {
  let engine
  let shown
  let loading = false
  let failed = false
  let refilled = 0
  let fellBack = 0

  const chip = h('span', { class: 'chip accent' })
  const status = h('div', { class: 'status', 'aria-live': 'polite' })
  const grid = h('div', { class: 'grid' })
  const sentinel = h('div', { class: 'sentinel' })
  const panel = h(
    'section',
    { class: inline ? 'feed inline' : 'feed', hidden: true, 'aria-label': 'HX 推荐' },
    h(
      'div',
      { class: 'bar' },
      h('h1', {}, 'HX 推荐'),
      chip,
      h('span', { class: 'spacer' }),
      h('button', { class: 'btn ghost', onclick: () => refresh(), title: '换一批' }, icon('refresh'), '换一批'),
      h('button', { class: 'btn ghost icon-btn', onclick: () => openSettings(), title: '设置', 'aria-label': '设置' }, icon('gear')),
      !inline &&
        h('button', { class: 'btn ghost icon-btn', onclick: () => close(), title: '收起, 回到原首页', 'aria-label': '收起' }, icon('x')),
    ),
    status,
    grid,
    sentinel,
  )
  root.append(panel)

  new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && !failed && loadMore(), {
    root: inline ? null : panel,
    rootMargin: '600px',
  }).observe(sentinel)
  sentinel.addEventListener('click', () => failed && ((failed = false), loadMore()))

  function context() {
    return makeContext({
      settings: settings(),
      blocks: read('blocks', {}),
      dislikes: read('dislikes', {}),
      watched: recentlyWatched(read('history', {}), settings().watchedDays),
      impressions: read('impressions', {}),
      shown,
    })
  }

  function refresh() {
    const cfg = settings()
    chip.textContent = cfg.source === 'web' ? '网页推荐' : 'App 推荐'
    shown = new Set()
    refilled = 0
    const [lo, hi] = cfg.pageDelayMs
    engine = createFeedEngine({
      fetchPage: chooseSource(cfg, (label) => (chip.textContent = label)),
      fallbackPage: createFallbackSource(),
      context,
      minBatch: cfg.minBatch,
      maxRounds: cfg.maxRounds,
      pageDelay: () => lo + Math.random() * (hi - lo),
    })
    grid.replaceChildren()
    panel.scrollTop = 0
    failed = false
    loadMore()
  }

  function renderStatus() {
    const parts = Object.entries(engine.stats)
      .filter(([, n]) => n)
      .map(([id, n]) => `${LABELS[id]} ${n}`)
    const text = parts.length ? `已过滤: ${parts.join(' · ')}` : '没有过滤任何条目'
    const notes = [text]
    if (refilled) notes.push(`${refilled} 条是放宽软规则补位的 (标黄)`)
    if (fellBack) notes.push(`过滤过狠, ${fellBack} 条用热门补位`)
    status.textContent = notes.join('; ')
  }

  async function loadMore() {
    if (loading || panel.hidden) return
    loading = true
    sentinel.textContent = '加载中…'
    const skeletons = Array.from({ length: 4 }, () => h('div', { class: 'skeleton' }))
    grid.append(...skeletons)
    let more = false
    try {
      await ready
      const res = await engine.next()
      more = res.items.length > 0
      refilled += res.refilled
      fellBack += res.fellBack
      skeletons.forEach((s) => s.remove())
      grid.append(...res.items.map(card))
      noteImpressions(res.items)
      renderStatus()
      sentinel.textContent = res.items.length ? '继续往下滚加载更多' : '推荐源暂时没有新内容, 点 换一批 重试'
    } catch (err) {
      skeletons.forEach((s) => s.remove())
      failed = true
      sentinel.textContent = `加载失败: ${err.message}; 点这里重试`
    } finally {
      loading = false
    }
    if (more && sentinel.getBoundingClientRect().top < innerHeight + 600) queueMicrotask(loadMore)
  }

  function removeCards(match) {
    for (const el of grid.querySelectorAll('.card')) {
      if (!match(el)) continue
      el.classList.add('gone')
      setTimeout(() => el.remove(), 400)
    }
    // Top up when the grid drops below one batch or its end comes into view
    setTimeout(() => {
      const left = grid.querySelectorAll('.card:not(.gone)').length
      if (left < settings().minBatch || sentinel.getBoundingClientRect().top < innerHeight) loadMore()
    }, 450)
  }

  function card(item) {
    const target = settings().openInNewTab ? '_blank' : '_self'
    const el = h(
      'article',
      { class: 'card', 'data-id': item.id, 'data-mid': item.owner.mid },
      h(
        'a',
        { class: 'cover', href: item.url, target, rel: 'noopener', tabindex: -1 },
        h('img', { src: `${item.cover}@480w_300h_1c.webp`, alt: '', loading: 'lazy' }),
        item.duration > 0 && h('span', { class: 'duration' }, duration(item.duration)),
      ),
      h('a', { class: 'title', href: item.url, target, rel: 'noopener', title: item.title }, item.title),
      h(
        'div',
        { class: 'sub' },
        item.reason && h('span', { class: 'chip accent' }, item.reason),
        item.softRule && h('span', { class: 'chip soft', title: '补位条目' }, LABELS[item.softRule]),
        item.fallback && h('span', { class: 'chip soft', title: '过滤过狠, 用热门补位' }, '热门补位'),
        h('a', { href: `https://space.bilibili.com/${item.owner.mid}`, target: '_blank', rel: 'noopener' }, item.owner.name),
      ),
      h('div', { class: 'stats' }, stats(item)),
    )
    const actions = h(
      'div',
      { class: 'actions' },
      h('button', { class: 'btn', title: '不感兴趣', 'aria-label': '不感兴趣', onclick: () => openMenu(item, el) }, icon('thumbDown')),
      item.owner.mid &&
        h(
          'button',
          { class: 'btn', title: `拉黑 ${item.owner.name}`, 'aria-label': '拉黑 UP', onclick: () => doBlock(item) },
          icon('userX'),
        ),
    )
    el.append(actions)
    return el
  }

  function openMenu(item, el) {
    el.querySelector('.menu')?.remove()
    const reasons = [
      ...item.dislikeReasons.map((r) => ({ ...r, kind: 'dislike' })),
      ...item.feedbackReasons.map((r) => ({ ...r, kind: 'feedback' })),
    ]
    const list = reasons.length ? reasons : WEB_REASONS
    const menu = h(
      'div',
      { class: 'menu', role: 'menu' },
      h('div', { class: 'label' }, '告诉推荐算法为什么'),
      list.map((r) => h('button', { role: 'menuitem', onclick: () => (menu.remove(), doDislike(item, r)) }, r.name)),
    )
    el.append(menu)
    menu.querySelector('button')?.focus()
    const off = (e) => !e.composedPath().includes(menu) && (menu.remove(), root.removeEventListener('pointerdown', off))
    root.addEventListener('pointerdown', off)
  }

  // Report first, then remove; a failed report still hides the item locally
  async function doDislike(item, reason) {
    const res = await dislike(item, reason)
    removeCards((el) => el.dataset.id === item.id)
    if (res.error) toast(root, `已在本地隐藏; 反馈 B 站失败: ${res.error.message}`)
    else toast(root, res.server ? `已反馈给 B 站: ${reason.name}` : '已记在本地 (未登录)', { label: '撤销', run: res.undo })
  }

  async function doBlock(item) {
    const { mid, name } = item.owner
    const res = await block(item, settings().blockToBlacklist)
    removeCards((el) => el.dataset.mid === mid)
    if (res.error) toast(root, `已在本地屏蔽 ${name}; B 站接口失败: ${res.error.message}`)
    else toast(root, res.server ? `已告诉 B 站不想看 ${name}` : `已在本地屏蔽 ${name} (未登录)`, { label: '撤销', run: res.undo })
  }

  function open() {
    panel.hidden = false
    if (!engine) refresh()
  }

  function close() {
    panel.hidden = true
  }

  return { open, close, refresh, toggle: () => (panel.hidden ? open() : close()), isOpen: () => !panel.hidden }
}

// ---- src/bili-home/ui/guard-view.js
// Anti-addiction runtime: heartbeat, cross-tab lock screen and the usage ring

const TICK_SEC = 15

function fmt(sec) {
  const m = Math.floor(sec / 60)
  return m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分`
}

function clock(sec) {
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`
}

function createGuard(root, { onVerdict, isHome }) {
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

// ---- src/bili-home/ui/settings-view.js
// Settings drawer: source and authorization, filters, anti-addiction limits, blacklist

const SOURCES = [
  ['auto', '自动'],
  ['app', 'App 推荐'],
  ['web', '网页推荐'],
]

function createSettingsView(root, { onFeedChange, usageText }) {
  const panel = h('aside', { class: 'panel', hidden: true, 'aria-label': 'HX 推荐设置' })
  root.append(panel)

  function field(label, get, set, hint, type = 'number') {
    const input =
      type === 'checkbox' ? h('input', { type, checked: get() }) : h('input', { type, value: get(), min: 0, inputmode: 'numeric' })
    input.addEventListener('change', () => {
      set(type === 'checkbox' ? input.checked : Math.max(0, Number(input.value) || 0))
      onFeedChange()
    })
    return [h('label', { class: 'row' }, h('span', {}, label), input), hint && h('p', { class: 'hint' }, hint)].filter(Boolean)
  }

  const cfgField = (label, key, hint, type) =>
    field(
      label,
      () => settings()[key],
      (v) => saveSettings({ [key]: v }),
      hint,
      type,
    )
  const guardField = (label, key, hint, type) =>
    field(
      label,
      () => settings().guard[key],
      (v) => saveSettings({ guard: { [key]: v } }),
      hint,
      type,
    )
  const minutesField = (label, key, hint) =>
    field(
      label,
      () => Math.round(settings()[key] / 60),
      (v) => saveSettings({ [key]: v * 60 }),
      hint,
    )

  function authSection() {
    const auth = usableAuth()
    const saved = read('auth', null)
    const text = auth
      ? `已授权 (UID ${auth.mid}), 到 ${new Date(auth.expiresAt).toLocaleDateString()} 过期`
      : saved
        ? '授权已过期或与当前登录账号不一致'
        : '未授权: 选 App 推荐时会用当前网页登录自动换取'
    const btn = h('button', { class: 'btn primary' }, auth ? '重新授权' : '一键授权')
    btn.addEventListener('click', async () => {
      btn.disabled = true
      try {
        write('auth', await authorize())
        remove('authOff')
        toast(root, '授权成功, 已切到账号推荐')
        onFeedChange()
      } catch (err) {
        toast(root, `授权失败: ${err.message}`)
      }
      render()
    })
    return [
      h('p', { class: 'hint' }, text),
      h(
        'div',
        { class: 'row' },
        btn,
        saved &&
          h(
            'button',
            { class: 'btn ghost danger', onclick: () => (remove('auth'), write('authOff', true), onFeedChange(), render()) },
            '撤销授权',
          ),
      ),
      h(
        'p',
        { class: 'hint' },
        '用网页登录态确认一个 TV 登录码换取 access_key, 不用扫码也不用点; B 站账号安全页会多一条 TV 端登录记录. BewlyBewly 的授权存在扩展自己的存储里, 油猴脚本读不到; 撤销后不再自动换取',
      ),
    ]
  }

  function blockSection() {
    const blocks = Object.entries(read('blocks', {})).sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
    const sync = h('button', { class: 'btn ghost' }, icon('refresh'), '立即同步官方黑名单与历史')
    sync.addEventListener('click', async () => {
      write('sync', { ...read('sync', {}), at: 0 })
      await syncAccount()
      render()
      onFeedChange()
    })
    return [
      h('p', { class: 'hint' }, `${blocks.length} 个 UP; 在 B 站任何地方拉黑的也会同步进来`),
      sync,
      h(
        'div',
        { class: 'list' },
        blocks.map(([mid, v]) =>
          h(
            'div',
            { class: 'row' },
            h('span', {}, `${v.name || mid}${v.official ? '' : ' (仅本地)'}`),
            h('button', { class: 'btn ghost', onclick: async () => (await unblock(mid), render(), onFeedChange()) }, '取消'),
          ),
        ),
      ),
    ]
  }

  function render() {
    const cfg = settings()
    const source = h(
      'select',
      {},
      SOURCES.map(([v, label]) => h('option', { value: v, selected: cfg.source === v }, label)),
    )
    source.addEventListener('change', () => (saveSettings({ source: source.value }), onFeedChange()))
    const keywords = h('textarea', { placeholder: '一行一个, 标题或 UP 名包含就不推' }, cfg.keywords.join('\n'))
    keywords.addEventListener('change', () => {
      saveSettings({
        keywords: keywords.value
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      })
      onFeedChange()
    })
    const counts = `${Object.keys(read('history', {})).length} 条观看记录 · ${Object.keys(read('dislikes', {})).length} 条不感兴趣`
    panel.replaceChildren(
      h(
        'div',
        { class: 'row' },
        h('strong', {}, '设置'),
        h('button', { class: 'btn ghost icon-btn', 'aria-label': '关闭', onclick: close }, icon('x')),
      ),
      h('h2', {}, '推荐源'),
      h('label', { class: 'row' }, h('span', {}, '来源'), source),
      h('p', { class: 'hint' }, '默认网页推荐 (首页同款, 用页面自己的登录 cookie, 不感兴趣与不想看此 UP 直接回给 B 站); App 推荐可选'),
      ...authSection(),
      h('h2', {}, '过滤与补位'),
      ...cfgField('每批至少', 'minBatch', '过滤后不够就继续拉, 还不够就用软规则 (看过, 反复推过, 时长) 淘汰的补上'),
      ...cfgField('隐藏看过的', 'hideWatched', '包括手机上看过的 (同步官方历史)', 'checkbox'),
      ...cfgField('看过多少天内的算看过', 'watchedDays'),
      ...cfgField('不想看此 UP 时也拉进 B 站黑名单', 'blockToBlacklist', null, 'checkbox'),
      ...cfgField('同一条最多推几次', 'impressionCap', '0 为不限'),
      ...minutesField('最短时长 (分钟)', 'minDurationSec', '0 为不限'),
      ...minutesField('最长时长 (分钟)', 'maxDurationSec', '0 为不限'),
      h('label', { class: 'row' }, keywords),
      ...cfgField('新标签页打开', 'openInNewTab', null, 'checkbox'),
      ...cfgField('打开首页时自动展开', 'autoOpen', null, 'checkbox'),
      h('h2', {}, '防沉迷'),
      h('p', { class: 'hint' }, usageText()),
      h(
        'p',
        { class: 'hint' },
        pendingGuard()
          ? `放宽的设置 ${pendingGuard().from} 04:00 起生效; 收紧的立刻生效`
          : '收紧立刻生效, 放宽 (加时长, 关掉) 要到明天 04:00 才生效',
      ),
      ...guardField('开启', 'enabled', null, 'checkbox'),
      ...guardField('每天上限 (分钟)', 'dailyMin'),
      ...guardField('连续上限 (分钟)', 'sessionMin'),
      ...guardField('休息多久 (分钟)', 'breakMin', '离开这么久才算一次新的连续使用'),
      ...guardField('提前提醒 (分钟)', 'warnMin'),
      ...guardField('每次延时 (分钟)', 'snoozeMin'),
      ...guardField('每天可延时次数', 'snoozesPerDay'),
      h('h2', {}, '黑名单'),
      ...blockSection(),
      h('h2', {}, '记录'),
      h('p', { class: 'hint' }, counts),
      h('button', { class: 'btn ghost danger', onclick: () => (write('dislikes', {}), render(), onFeedChange()) }, '清空不感兴趣记录'),
    )
  }

  function open() {
    render()
    panel.hidden = false
    panel.querySelector('button')?.focus()
  }

  function close() {
    panel.hidden = true
  }

  return { open, close }
}

// ---- src/bili-home/main.js
// Entry: classify the page, then start the recorder, the guard and, on the home page, HX 推荐

// How long to wait for BewlyBewly's home tabs before falling back to the overlay
const BEWLY_WAIT_MS = 6000

function main() {
  if (window.top !== window) return
  const root = mountRoot()
  startWatchRecorder()
  // The first batch waits briefly for the blacklist and history sync so it is filtered with them
  const synced = syncAccount().catch(() => {})
  const ready = Promise.race([synced, new Promise((r) => setTimeout(r, 2500))])
  const startedAt = Date.now()

  let feed = null
  let tab = null
  let dock = null
  let page = null
  const guard = createGuard(root, {
    isHome: () => page === 'home',
    onVerdict: (v, s) => {
      dock?.update(v, s)
      if (v.state === 'done') show(false)
    },
  })
  const settingsView = createSettingsView(root, { onFeedChange: () => feed?.refresh(), usageText: () => guard.usageText() })
  GM_registerMenuCommand('HX 推荐: 设置', () => settingsView.open())

  function show(on) {
    if (on && guard.verdict().state === 'done') return
    if (tab) tab.set(on)
    else if (on) feed?.open()
    else feed?.close()
  }

  const isOpen = () => (tab ? tab.isActive() : !!feed?.isOpen())
  const feedOpts = { openSettings: () => settingsView.open(), ready }

  // On BewlyBewly the feed becomes a home tab; elsewhere (or when Bewly keeps the original homepage) it is an overlay
  let wantOpen = false
  function ensureFeed() {
    if (!feed) {
      if (findBewlyHome()) {
        const inner = mountRoot('hx-bili-feed', null)
        inner.host.hidden = true
        feed = createFeedView(inner, { ...feedOpts, inline: true })
        tab = createBewlyTab(inner.host, { label: 'HX 推荐', onChange: (on) => (on ? feed.open() : feed.close()) })
      } else if (isBewlyPage() && Date.now() - startedAt < BEWLY_WAIT_MS) return
      else feed = createFeedView(root, feedOpts)
    }
    if (tab && !tab.attach()) return
    if (wantOpen) {
      wantOpen = false
      show(true)
    }
  }

  const onRoute = () => {
    const next = classify(location.href)
    if (next !== page) {
      page = next
      guard.refresh()
      if (page === 'home') {
        dock ||= createDock(root, { onToggle: () => show(!isOpen()) })
        dock.update(guard.verdict(), guard.summary())
        wantOpen = settings().autoOpen
      } else show(false)
      dock?.setVisible(page === 'home')
    }
    if (page === 'home') ensureFeed()
  }
  onRoute()
  // BewlyBewly switches its pages with pushState and ?page=, without a reload, and mounts its home tabs late
  setInterval(onRoute, 1000)
  GM_registerMenuCommand('HX 推荐: 展开或收起', () => show(!isOpen()))
}

main()
})()
