// Evaluated in the page: WCAG contrast of the HX 推荐 card text inside the BewlyBewly mock
() => {
  const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
  const paint = (...layers) => {
    ctx.clearRect(0, 0, 1, 1)
    for (const c of layers) {
      ctx.fillStyle = c
      ctx.fillRect(0, 0, 1, 1)
    }
    return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]
  }
  const lum = (rgb) =>
    rgb.map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0)
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p)
    return (x + 0.05) / (y + 0.05)
  }
  const host = document.querySelector('#bewly').shadowRoot.querySelector('hx-bili-feed')
  const root = host.shadowRoot
  const v = (name) => getComputedStyle(host).getPropertyValue(name).trim()
  const page = v('--hx-bili-bg')
  const color = (sel) => getComputedStyle(root.querySelector(sel)).color
  const scrim = v('--hx-overlay-bg')
  const rows = [
    ['title', paint(page, color('.title')), paint(page)],
    ['UP name', paint(page, color('.sub a')), paint(page)],
    ['views / danmaku / time', paint(page, color('.stats')), paint(page)],
    ['status line', paint(page, color('.status')), paint(page)],
    ['reason chip', paint(page, v('--hx-bili-accent-soft'), color('.chip.accent')), paint(page, v('--hx-bili-accent-soft'))],
    ['duration on white cover', paint('white', scrim, scrim, color('.cover .duration')), paint('white', scrim, scrim)],
  ]
  return rows.map(([what, fg, bg]) => ({ what, ratio: ratio(fg, bg) }))
}
