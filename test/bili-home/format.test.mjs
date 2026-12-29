import { test } from 'node:test'
import assert from 'node:assert/strict'
import { count, duration, timeSince } from '../../src/bili-home/core/format.js'

test('counts read like Bilibili: 万 and 亿, app strings pass through', () => {
  assert.equal(count(9999), '9999')
  assert.equal(count(12345), '1.2万')
  assert.equal(count(30000), '3万')
  assert.equal(count(123456789), '1.2亿')
  assert.equal(count('3.4万'), '3.4万')
  assert.equal(count(undefined), '')
})

test('publish time is relative within a month, a date after that', () => {
  const now = new Date(2026, 11, 30, 12).getTime()
  assert.equal(timeSince(now - 30 * 1000, now), '刚刚')
  assert.equal(timeSince(now - 5 * 60000, now), '5分钟前')
  assert.equal(timeSince(now - 3 * 3600000, now), '3小时前')
  assert.equal(timeSince(now - 3 * 86400000, now), '3天前')
  assert.equal(timeSince(new Date(2026, 5, 7).getTime(), now), '06-07')
  assert.equal(timeSince(new Date(2025, 0, 2).getTime(), now), '2025-01-02')
})

test('durations show hours only when needed', () => {
  assert.equal(duration(125), '2:05')
  assert.equal(duration(3725), '1:02:05')
  assert.equal(duration(0), '')
})
