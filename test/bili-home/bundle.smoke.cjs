// Loads the built userscript into jsdom with stubbed GM and Bilibili endpoints; needs: npm i --no-save jsdom@24
// Run from the repo root: node test/bili-home/bundle.smoke.cjs scripts/bili-home.user.js
const { JSDOM } = require('jsdom')
const fs = require('fs')
const code = fs.readFileSync(process.argv[2], 'utf8')

// A BewlyBewly home: open shadow root on #bewly, tabs in header > .home-tabs-inside, the tab page after the header
const BEWLY_HOME = `<main><header><section><div class="home-tabs-inside"><div data-overlayscrollbars-contents="">
<button class="tab-activated" data-v-1 px-3><span class="text-center" data-v-1>为你推荐</span></button>
<button data-v-1 px-3><span class="text-center" data-v-1>关注</span></button></div></div></section></header>
<div class="bewly-for-you">Bewly 自己的推荐</div></main>`

function makeEnv(url, preset = {}, { allBlocked = false, bewly = false } = {}) {
  const html = bewly ? '<html class="dark bewly-design">' : '<html>'
  const dom = new JSDOM(`<!doctype html>${html}<head></head><body><div class="bili-header__bar"></div></body></html>`, {
    url,
    runScripts: 'outside-only',
    pretendToBeVisual: true,
  })
  const w = dom.window
  w.document.cookie = 'DedeUserID=42'
  w.document.cookie = 'bili_jct=csrf123'
  const store = new Map(Object.entries(preset).map(([k, v]) => [k, JSON.stringify(v)]))
  const calls = []
  let aid = 1000
  const upOf = (n) => (allBlocked || n % 3 === 0 ? 666 : n)
  const appItem = (over = {}) => {
    aid++
    return {
      goto: 'av', card_goto: 'av', param: String(aid), idx: aid, title: `视频 ${aid}`, cover: '//i0.hdslb.com/x.jpg', can_play: 1,
      args: { up_id: upOf(aid), up_name: `UP${aid}` }, player_args: { aid, duration: 125 }, cover_left_text_1: '1.2万',
      three_point_v2: [{ type: 'dislike', reasons: [{ id: 1, name: '不感兴趣' }, { id: 4, name: 'UP主' }] }], ...over,
    }
  }
  const webItem = () => {
    aid++
    return { id: aid, bvid: `BV1xx${aid}`, goto: 'av', title: `网页 ${aid}`, pic: '//i0.hdslb.com/y.jpg', duration: 200, track_id: `t${aid}`,
      owner: { mid: upOf(aid), name: `UP${aid}` }, stat: { view: 12345, danmaku: 678 }, pubdate: Math.floor(Date.now() / 1000) - 3 * 86400 }
  }
  Object.assign(w, {
    GM_getValue: (k, d) => (store.has(k) ? JSON.parse(store.get(k)) : d),
    GM_setValue: (k, v) => store.set(k, JSON.stringify(v)),
    GM_deleteValue: (k) => store.delete(k),
    GM_listValues: () => [...store.keys()],
    GM_addValueChangeListener: () => {},
    GM_registerMenuCommand: () => {},
    GM_xmlhttpRequest: (req) => {
      calls.push(req.url)
      let data = {}
      if (req.url.includes('/x/v2/feed/index')) data = { items: [appItem({ ad_info: {} }), ...Array.from({ length: 9 }, () => appItem())] }
      if (req.url.includes('qrcode/auth_code')) data = { auth_code: 'code1' }
      if (req.url.includes('qrcode/poll')) data = { access_token: 'AK2', mid: 42, expires_in: 86400 }
      setTimeout(() => req.onload({ response: { code: 0, data } }), 5)
    },
    IntersectionObserver: class {
      observe() {}
    },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    // Only the page's fetch is wired up, so a request through the sandbox fetch fails the run
    fetch: async () => {
      throw new Error('sandbox fetch used')
    },
    cloneInto: (obj) => ({ ...obj, cloned: true }),
  })
  w.unsafeWindow = {
    fetch: async (u, init) => {
      calls.push(`${init?.method || 'GET'} ${u} ${init?.body || ''} credentials=${init?.credentials} cloned=${!!init?.cloned}`)
      let data = {}
      if (u.includes('/nav')) data = { isLogin: true, uname: '测试账号', wbi_img: { img_url: 'https://i0.hdslb.com/bfs/wbi/7cd084941338484aae1ad9425b84077c.png', sub_url: 'https://i0.hdslb.com/bfs/wbi/4932caff0ff746eab6f01bf08b70ac45.png' } }
      if (u.includes('feed/rcmd')) data = { item: Array.from({ length: 12 }, webItem) }
      if (u.includes('/popular')) data = { list: Array.from({ length: 20 }, () => ({ ...webItem(), aid, owner: { mid: 7, name: '热门UP' } })) }
      if (u.includes('relation/blacks')) data = { list: [{ mid: 666, uname: '被拉黑的UP', mtime: 1 }], total: 1 }
      if (u.includes('history/cursor')) data = { list: [{ title: 'old', history: { bvid: 'BV17x411w7KC' }, view_at: 1 }], cursor: {} }
      return { text: async () => JSON.stringify({ code: 0, data }) }
    },
  }
  if (bewly) {
    const host = w.document.createElement('div')
    host.id = 'bewly'
    host.attachShadow({ mode: 'open' }).innerHTML = BEWLY_HOME
    w.document.body.append(host)
  }
  w.TextEncoder = TextEncoder
  w.Element.prototype.getBoundingClientRect = () => ({ top: 5000, bottom: 5000 })
  if (!w.crypto?.getRandomValues) w.crypto = require('crypto').webcrypto
  w.document.hasFocus = () => true
  w.eval(code)
  const bewlyRoot = () => w.document.querySelector('#bewly')?.shadowRoot
  return { w, store, calls, bewlyRoot, root: () => w.document.querySelector('hx-bili-home').shadowRoot }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const now = Date.now()
const fast = { pageDelayMs: [0, 0] }

;(async () => {
  const results = []
  const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name}${extra ? ` ${extra}` : ''}`)

  // 1. default web source on the home page
  const home = makeEnv('https://www.bilibili.com/', { 'hxbili2.settings': fast })
  await sleep(500)
  const root = home.root()
  const cards = root.querySelectorAll('.card')
  check('home renders one filled batch', cards.length >= 12 && cards.length < 24, `cards=${cards.length}`)
  check('blocked UP synced from official blacklist is filtered', ![...cards].some((c) => c.dataset.mid === '666'))
  check('api.bilibili.com requests go through the page fetch with cookies', home.calls.some((c) => c.includes('feed/rcmd?') && c.includes('credentials=include cloned=true')))
  check('chip names the logged-in web account', root.querySelector('.chip.accent').textContent === '网页推荐 · 测试账号')
  const statsText = cards[0].querySelector('.stats').textContent
  check('card shows views, danmaku and publish time', statsText.includes('1.2万播放') && statsText.includes('678弹幕') && statsText.includes('3天前'), statsText)
  check('card shows duration on the cover', cards[0].querySelector('.cover .duration').textContent === '3:20')
  check('web feed request is WBI signed with V8 params', home.calls.some((c) => c.includes('feed/rcmd?') && c.includes('feed_version=V8') && c.includes('w_rid=')))
  check('later pages send last_showlist', home.calls.some((c) => c.includes('feed/rcmd?') && /last_showlist=av_\d+/.test(c)))
  cards[0].querySelector('.actions button').click()
  ;[...cards[0].querySelectorAll('.menu button')].find((b) => b.textContent === '不感兴趣').click()
  await sleep(50)
  check('不感兴趣 posts web feedback/dislike reason 1', home.calls.some((c) => c.includes('feedback/dislike?') && c.includes('reason_id=1') && c.includes('csrf=csrf123')))
  check('dislike remembered locally', Object.keys(JSON.parse(home.store.get('hxbili2.dislikes'))).length === 1)
  cards[1].querySelectorAll('.actions button')[1].click()
  await sleep(50)
  check('不想看此 UP posts reason 4 and relation/modify act=5', home.calls.some((c) => c.includes('feedback/dislike?') && c.includes('reason_id=4')) && home.calls.some((c) => c.includes('relation/modify') && c.includes('act=5')))
  await sleep(600)
  check('grid refilled after removals', root.querySelectorAll('.card').length >= 12, `cards=${root.querySelectorAll('.card').length}`)

  // 2. optional App source with authorization
  const app = makeEnv('https://www.bilibili.com/', {
    'hxbili2.settings': { ...fast, source: 'app' },
    'hxbili2.auth': { accessKey: 'AK', mid: '42', expiresAt: now + 86400000 },
  })
  await sleep(500)
  check('app feed request is signed and carries access_key', app.calls.some((c) => c.includes('/x/v2/feed/index?') && c.includes('access_key=AK') && c.includes('sign=')))
  check('app chip names the authorized account', app.root().querySelector('.chip.accent').textContent === 'App 推荐 · UID 42')

  // 2b. App source without a key: authorizes with the web login on its own
  const auto = makeEnv('https://www.bilibili.com/', { 'hxbili2.settings': { ...fast, source: 'app' } })
  await sleep(500)
  check('app source exchanges the web login for an access key without a click', auto.calls.some((c) => c.includes('qrcode/auth_code')) && JSON.parse(auto.store.get('hxbili2.auth') || 'null')?.accessKey === 'AK2')

  // 2c. BewlyBewly: HX 推荐 is a home tab, Bewly's own page comes back when its tab is clicked
  const bw = makeEnv('https://www.bilibili.com/', { 'hxbili2.settings': fast }, { bewly: true })
  await sleep(1500)
  const bshadow = bw.bewlyRoot()
  const hxTab = bshadow.querySelector('button[data-hx-tab]')
  const feedHost = bshadow.querySelector('hx-bili-feed')
  const main = bshadow.querySelector('main')
  check('bewly: HX 推荐 tab added next to Bewly tabs', !!hxTab && hxTab.textContent === 'HX 推荐' && hxTab.hasAttribute('data-v-1'))
  check('bewly: feed sits inside Bewly main after its header', feedHost?.previousElementSibling?.tagName === 'HEADER' && !feedHost.hidden)
  check('bewly: no full-page overlay', !bw.root().querySelector('.feed'))
  check('bewly: autoOpen activates the tab and hides Bewly page', hxTab.classList.contains('tab-activated') && main.hasAttribute('data-hx-feed'))
  check('bewly: cards render in the tab', feedHost.shadowRoot.querySelectorAll('.card').length >= 12)
  check('bewly: dark theme follows html.dark', feedHost.classList.contains('hx-dark'))
  bshadow.querySelectorAll('button:not([data-hx-tab])')[1].click()
  check('bewly: clicking a Bewly tab hands the page back', !main.hasAttribute('data-hx-feed') && feedHost.hidden && !hxTab.classList.contains('tab-activated'))
  hxTab.click()
  check('bewly: clicking HX 推荐 shows the feed again', main.hasAttribute('data-hx-feed') && !feedHost.hidden)

  // 3. filters too strict: everything blocked, 热门 tops up and the status says so
  const strict = makeEnv('https://www.bilibili.com/', { 'hxbili2.settings': fast }, { allBlocked: true })
  await sleep(800)
  const sroot = strict.root()
  check('over-strict filters fall back to 热门', sroot.querySelectorAll('.card').length >= 12 && sroot.querySelector('.status').textContent.includes('热门'))

  // 4. popular page: no HX feed, still recorded
  const pop = makeEnv('https://www.bilibili.com/v/popular/all')
  await sleep(100)
  check('popular page has no HX feed', !pop.root().querySelector('.feed') && !pop.calls.some((c) => c.includes('feed/index') || c.includes('feed/rcmd')))
  check('popular page still syncs official history', [...pop.store.keys()].includes('hxbili2.history'))

  // 5. guard
  const d = new Date(now - 4 * 3600000)
  const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
  const used = { [`hxbili2.usage.${key}.other`]: { sec: 3 * 3600, last: now - 1000, sessionStart: now - 60000 } }
  const homeDone = makeEnv('https://www.bilibili.com/', { ...used, 'hxbili2.settings': fast })
  await sleep(150)
  const lock = homeDone.root().querySelector('.lock')
  check('used-up day locks home recommendations below the top bar', !!lock && lock.classList.contains('below-bar') && lock.textContent.includes('搜索'))
  const video = makeEnv('https://www.bilibili.com/video/BV17x411w7KC', used)
  await sleep(150)
  check('used-up day does not lock video pages', !video.root().querySelector('.lock'))
  check('video page recorded', Object.keys(JSON.parse(video.store.get('hxbili2.history') || '{}')).includes('BV17x411w7KC'))
  const brk = makeEnv('https://www.bilibili.com/video/BV17x411w7KC', {
    [`hxbili2.usage.${key}.other`]: { sec: 50 * 60, last: now - 1000, sessionStart: now - 46 * 60000 },
  })
  await sleep(150)
  check('continuous limit shows full-screen break', !!brk.root().querySelector('.lock:not(.below-bar)'))

  console.log(results.join('\n'))
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0)
})()
