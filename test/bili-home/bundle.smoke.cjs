// Loads the built userscript into jsdom with stubbed GM and Bilibili endpoints; needs: npm i --no-save jsdom@24
// Run from the repo root: node test/bili-home/bundle.smoke.cjs scripts/bili-home.user.js
const { JSDOM } = require('jsdom')
const fs = require('fs')
const code = fs.readFileSync(process.argv[2], 'utf8')

function makeEnv(url, preset = {}) {
  const dom = new JSDOM('<!doctype html><html><head></head><body><div class="bili-header__bar"></div></body></html>', {
    url, runScripts: 'outside-only', pretendToBeVisual: true,
  })
  const w = dom.window
  w.document.cookie = 'DedeUserID=42'
  w.document.cookie = 'bili_jct=csrf123'
  const store = new Map(Object.entries(preset))
  const calls = []
  let aid = 1000
  const appItem = (over = {}) => {
    aid++
    return { goto: 'av', card_goto: 'av', param: String(aid), idx: aid, title: `视频 ${aid}`, cover: '//i0.hdslb.com/x.jpg', can_play: 1,
      args: { up_id: aid % 3 === 0 ? 666 : aid, up_name: aid % 3 === 0 ? '被拉黑的UP' : `UP${aid}` }, player_args: { aid, duration: 125 },
      cover_left_text_1: '1.2万', three_point_v2: [{ type: 'dislike', reasons: [{ id: 1, name: '不感兴趣' }, { id: 4, name: 'UP主' }] }], ...over }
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
      setTimeout(() => req.onload({ response: { code: 0, data } }), 5)
    },
    IntersectionObserver: class { constructor(cb) { this.cb = cb } observe() {} },
    matchMedia: () => ({ matches: false, addEventListener() {} }),
    fetch: async (u, init) => {
      calls.push(`${init?.method || 'GET'} ${u} ${init?.body || ''}`)
      let data = {}
      if (u.includes('relation/blacks')) data = { list: [{ mid: 666, uname: '被拉黑的UP', mtime: 1 }], total: 1 }
      if (u.includes('history/cursor')) data = { list: [{ title: 'old', history: { bvid: 'BV17x411w7KC' }, view_at: 1 }], cursor: {} }
      return { json: async () => ({ code: 0, data }) }
    },
  })
  w.TextEncoder = TextEncoder
  w.Element.prototype.getBoundingClientRect = () => ({ top: 5000, bottom: 5000 })
  if (!w.crypto?.getRandomValues) w.crypto = require('crypto').webcrypto
  w.document.hasFocus = () => true
  return { w, store, calls, run: () => w.eval(code) }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const now = Date.now()
const auth = JSON.stringify({ accessKey: 'AK', mid: '42', expiresAt: now + 86400000 })

;(async () => {
  const results = []
  const check = (name, ok, extra = '') => results.push(`${ok ? 'PASS' : 'FAIL'} ${name} ${extra}`)

  // 1. home page with auth: blocked UP and ads filtered at data level, batch still filled
  const home = makeEnv('https://www.bilibili.com/', { 'hxbili2.auth': auth })
  home.run()
  await sleep(400)
  const root = home.w.document.querySelector('hx-bili-home').shadowRoot
  const cards = root.querySelectorAll('.card')
  check('home renders one filled batch', cards.length >= 12 && cards.length < 24, `cards=${cards.length}`)
  check('blocked UP synced from official blacklist is filtered', ![...cards].some((c) => c.dataset.mid === '666'))
  check('app feed request is signed and carries access_key', home.calls.some((c) => c.includes('/x/v2/feed/index?') && c.includes('access_key=AK') && c.includes('sign=')))
  check('feed chip says account source', root.querySelector('.chip.accent').textContent.includes('账号'))
  // dislike first card with reason 4
  const first = cards[0]
  first.querySelector('.actions button').click()
  const reasonBtn = [...first.querySelectorAll('.menu button')].find((b) => b.textContent === 'UP主')
  reasonBtn.click()
  await sleep(50)
  check('dislike reaches app feedback API with reason', home.calls.some((c) => c.includes('/x/feed/dislike?') && c.includes('reason_id=4')))
  check('dislike remembered locally', Object.keys(JSON.parse(home.store.get('hxbili2.dislikes'))).length === 1)
  // block second card's UP
  const second = cards[1]
  second.querySelectorAll('.actions button')[1].click()
  await sleep(50)
  check('block posts relation/modify act=5', home.calls.some((c) => c.includes('relation/modify') && c.includes('act=5')))
  await sleep(600)
  check('grid refilled after removals', root.querySelectorAll('.card').length >= 12, `cards=${root.querySelectorAll('.card').length}`)

  // 2. popular page: no feed overlay, recorder still runs
  const pop = makeEnv('https://www.bilibili.com/v/popular/all')
  pop.run()
  await sleep(100)
  const proot = pop.w.document.querySelector('hx-bili-home').shadowRoot
  check('popular page has no HX feed', !proot.querySelector('.feed') && !pop.calls.some((c) => c.includes('feed/index') || c.includes('feed/rcmd')))
  check('popular page still syncs official history', [...pop.store.keys()].includes('hxbili2.history'))

  // 3. guard: daily limit already used up locks the page
  const day = new Date(now)
  const key = `${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}`
  const locked = makeEnv('https://www.bilibili.com/video/BV17x411w7KC', {
    [`hxbili2.usage.${key}.other`]: JSON.stringify({ sec: 3 * 3600, last: now - 1000, sessionStart: now - 600000 }),
  })
  locked.run()
  await sleep(100)
  const lroot = locked.w.document.querySelector('hx-bili-home').shadowRoot
  check('daily limit shows lock screen', !!lroot.querySelector('.lock') && lroot.querySelector('.lock').textContent.includes('今天刷够了'))
  check('video page recorded', Object.keys(JSON.parse(locked.store.get('hxbili2.history') || '{}')).includes('BV17x411w7KC'))

  console.log(results.join('\n'))
  process.exit(results.some((r) => r.startsWith('FAIL')) ? 1 : 0)
})()
