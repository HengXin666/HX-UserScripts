// Server-side account actions: app authorization, dislike feedback, real blocking, official lists

import { appSign, wbiSign } from './sign.js'
import { BiliError, csrf, gmJson, webJson, webMid } from './http.js'
import { appHeaders, wbiKey } from './feed-source.js'

const PASSPORT = 'https://passport.bilibili.com/x/passport-tv-login'

export function newBuvid() {
  const hex = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0'))
    .join('')
    .toUpperCase()
  return `XY${hex[2]}${hex[12]}${hex[22]}${hex}`
}

// Confirms a TV login code with the browser's web session, so no QR scan is needed
export async function authorize(now = Date.now()) {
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

export function authUsable(auth, now = Date.now()) {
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
export function sendDislike(item, reason, auth, buvid, cancel = false) {
  const path = cancel ? 'dislike/cancel' : 'dislike'
  return gmJson({
    url: `https://app.bilibili.com/x/feed/${path}?${appSign(feedbackParams(item, reason, auth))}`,
    headers: appHeaders(buvid, auth.mid),
    anonymous: true,
  })
}

// The web homepage's own feedback: reason 1 不感兴趣, reason 4 不想看此 UP
export async function sendWebDislike(item, reasonId, cancel = false) {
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
export async function setBlocked(mid, blocked) {
  const body = new URLSearchParams({ fid: String(mid), act: blocked ? '5' : '6', re_src: '11', csrf: csrf() })
  try {
    await webJson('https://api.bilibili.com/x/relation/modify', { method: 'POST', body })
  } catch (err) {
    if (err.code !== 22120) throw err
  }
}

export async function fetchBlacklist(maxPages = 20) {
  const out = {}
  for (let pn = 1; pn <= maxPages; pn++) {
    const data = await webJson(`https://api.bilibili.com/x/relation/blacks?pn=${pn}&ps=50`)
    for (const u of data?.list || []) out[String(u.mid)] = { name: u.uname, at: (u.mtime || 0) * 1000, official: true }
    if (!data?.list?.length || pn * 50 >= (data.total || 0)) break
  }
  return out
}

// Official watch history covers what was watched on the phone too
export async function fetchHistory(sinceSec, maxPages = 10) {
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
