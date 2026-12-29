// App signature, WBI signature and av to BV conversion

import { md5 } from '../core/md5.js'

// Access tokens only work with the key that issued them, so login, feed and dislike all use the HD key
export const APP_KEY = 'dfca71928277209b'
const APP_SEC = 'b5475a8825547a4fc26c7d518eaaa02e'

export function appSign(params, now = Date.now()) {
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

export function wbiMixinKey(imgKey, subKey) {
  const raw = imgKey + subKey
  return MIXIN_TAB.map((i) => raw[i])
    .join('')
    .slice(0, 32)
}

export function wbiSign(params, mixinKey, now = Date.now()) {
  const payload = { ...params, wts: Math.floor(now / 1000) }
  const query = Object.keys(payload)
    .sort()
    .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(payload[k]).replace(/[!'()*]/g, ''))}`)
    .join('&')
  return `${query}&w_rid=${md5(query + mixinKey)}`
}

const BV_TABLE = 'FcwAPNKTMug3GV5Lj7EJnHpWsx4tb8haYeviqBz6rkCy12mUSDQX9RdoZf'

export function av2bv(aid) {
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
