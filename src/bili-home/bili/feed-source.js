// Recommendation sources normalized to FeedItem; the app source mirrors PiliPlus's phone request

import { appSign, av2bv, wbiMixinKey, wbiSign } from './sign.js'
import { BiliError, gmJson, webJson, webRaw } from './http.js'

export const APP_UA =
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

export function fromAppItem(it) {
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

export function fromWebItem(it) {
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

export function appHeaders(buvid, mid) {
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

export function createAppSource({ accessKey, mid, buvid }) {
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

export async function wbiKey() {
  return (await loadNav()).mixinKey
}

// The account name the page's cookies log in as, or '' when they do not
export async function webLogin() {
  return (await loadNav()).login
}

export function createWebSource() {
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
export function createFallbackSource() {
  let pn = 1
  return async function fallbackPage() {
    const data = await webJson(`https://api.bilibili.com/x/web-interface/popular?ps=20&pn=${pn++}`)
    return (data?.list || []).map((it) => ({
      ...fromWebItem({ ...it, goto: 'av', id: it.aid }),
      reason: it.rcmd_reason?.content || '热门',
    }))
  }
}
