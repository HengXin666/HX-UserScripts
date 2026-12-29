// Classifies a URL and says which modules run there; fixed lists like 热门 and 排行 are never filtered

const PAGES = {
  home: { feed: true, record: true, guard: true },
  popular: { feed: false, record: true, guard: true },
  video: { feed: false, record: true, guard: true },
  other: { feed: false, record: true, guard: true },
}

export function classify(href) {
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

export function modulesFor(href) {
  return PAGES[classify(href)]
}

export function bvidOf(href) {
  const m = /\/video\/(BV[0-9A-Za-z]{10})/.exec(href) || /[?&]bvid=(BV[0-9A-Za-z]{10})/.exec(href)
  return m ? m[1] : null
}
