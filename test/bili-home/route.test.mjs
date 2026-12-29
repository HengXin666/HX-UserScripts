import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bvidOf, classify, modulesFor } from '../../src/bili-home/core/route.js'

test('home page runs the feed, BewlyBewly sub pages do not', () => {
  assert.equal(classify('https://www.bilibili.com/'), 'home')
  assert.equal(classify('https://www.bilibili.com/index.html'), 'home')
  assert.equal(classify('https://www.bilibili.com/?page=Home'), 'home')
  assert.equal(classify('https://www.bilibili.com/?page=SearchResults&keyword=x'), 'other')
  assert.equal(modulesFor('https://www.bilibili.com/').feed, true)
})

test('fixed lists like 热门 and 排行 are never filtered but still recorded', () => {
  for (const url of [
    'https://www.bilibili.com/v/popular/all',
    'https://www.bilibili.com/v/popular/rank/all',
    'https://www.bilibili.com/v/popular/weekly?num=300',
    'https://www.bilibili.com/ranking',
  ]) {
    assert.equal(classify(url), 'popular', url)
    assert.deepEqual(modulesFor(url), { feed: false, record: true, guard: true })
  }
})

test('video pages are recorded and their BV id is found', () => {
  assert.equal(classify('https://www.bilibili.com/video/BV17x411w7KC/?p=2'), 'video')
  assert.equal(bvidOf('https://www.bilibili.com/video/BV17x411w7KC/?p=2'), 'BV17x411w7KC')
  assert.equal(bvidOf('https://www.bilibili.com/list/watchlater?bvid=BV17x411w7KC'), 'BV17x411w7KC')
  assert.equal(modulesFor('https://t.bilibili.com/').record, true)
})
