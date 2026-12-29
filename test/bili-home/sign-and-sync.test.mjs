import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { md5 } from '../../src/bili-home/core/md5.js'
import { appSign, av2bv, wbiMixinKey, wbiSign } from '../../src/bili-home/bili/sign.js'
import { mergeBlacklist, mergeHistory } from '../../src/bili-home/runtime/recorder.js'
import { fromAppItem } from '../../src/bili-home/bili/feed-source.js'

test('md5 matches node crypto', () => {
  for (const s of ['', 'abc', '中文 B 站', 'x'.repeat(777)]) assert.equal(md5(s), createHash('md5').update(s).digest('hex'))
})

test('WBI signature matches the bilibili-API-collect example', () => {
  const key = wbiMixinKey('7cd084941338484aae1ad9425b84077c', '4932caff0ff746eab6f01bf08b70ac45')
  assert.equal(key, 'ea1db124af3c7062474693fa704f4ff8')
  assert.match(wbiSign({ foo: '114', bar: '514', zab: 1919810 }, key, 1702204169000), /w_rid=8f6f2b5b3d485fe1886cec6a0be8c5d4$/)
})

test('app signature is md5 of the sorted query plus the secret', () => {
  const q = appSign({ b: 2, a: 1, empty: '' }, 1700000000000)
  assert.equal(q.get('appkey'), 'dfca71928277209b')
  assert.equal(q.has('empty'), false)
  const unsigned = new URLSearchParams(q)
  unsigned.delete('sign')
  assert.equal(q.get('sign'), md5(unsigned.toString() + 'b5475a8825547a4fc26c7d518eaaa02e'))
})

test('av2bv', () => {
  assert.equal(av2bv(170001), 'BV17x411w7KC')
})

test('official blacklist replaces old official entries and keeps local-only ones', () => {
  const local = { 1: { name: 'a', official: true }, 2: { name: 'b', official: false } }
  const merged = mergeBlacklist(local, { 3: { name: 'c', official: true } })
  assert.deepEqual(Object.keys(merged).sort(), ['2', '3'])
})

test('history merge keeps the newest view time', () => {
  const merged = mergeHistory({ BV1: { at: 5, sec: 30 } }, [{ bvid: 'BV1', at: 3, title: 't', mid: '9' }, { bvid: 'BV2', at: 7 }])
  assert.equal(merged.BV1.at, 5)
  assert.equal(merged.BV1.sec, 30)
  assert.equal(merged.BV2.at, 7)
})

test('app items: ads, live and paid-only cards are flagged, dislike reasons kept', () => {
  const base = { goto: 'av', param: '170001', title: 't', args: { up_id: 7, up_name: 'u' }, player_args: { aid: 170001, duration: 61 } }
  const it = fromAppItem({ ...base, three_point_v2: [{ type: 'dislike', reasons: [{ id: 4, name: 'UP主:u' }] }] })
  assert.equal(it.bvid, 'BV17x411w7KC')
  assert.equal(it.isAd, false)
  assert.equal(it.duration, 61)
  assert.deepEqual(it.dislikeReasons, [{ id: 4, name: 'UP主:u', toast: undefined }])
  assert.equal(fromAppItem({ ...base, ad_info: {} }).isAd, true)
  assert.equal(fromAppItem({ ...base, goto: 'live', card_goto: 'live' }).isAd, true)
})
