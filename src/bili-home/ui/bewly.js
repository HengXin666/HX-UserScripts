// HX 推荐 as one more tab on BewlyBewly's home page; Bewly keeps its top bar, tabs, dock and other pages

// While our tab is on, Bewly's own tab page is hidden and its highlighted tab looks idle
const BEWLY_CSS = `
main[data-hx-feed] > header ~ :not(hx-bili-feed) { display: none !important; }
main[data-hx-feed] .home-tabs-inside button.tab-activated:not([data-hx-tab]) { background: transparent !important; color: var(--bew-text-2) !important; }
`

export function isBewlyPage() {
  return !!document.querySelector('#bewly') || document.documentElement.classList.contains('bewly-design')
}

// Bewly mounts its app in the open shadow root of #bewly; the home tabs live in header > .home-tabs-inside
export function findBewlyHome() {
  const shadow = document.querySelector('#bewly')?.shadowRoot
  const tab = shadow?.querySelector('.home-tabs-inside button:not([data-hx-tab])')
  const header = tab?.closest('header')
  return header?.parentElement ? { shadow, tab, header, main: header.parentElement } : null
}

const styled = new WeakSet()
const watched = new WeakSet()

function addStyle(shadow) {
  if (styled.has(shadow)) return
  styled.add(shadow)
  try {
    const sheet = new CSSStyleSheet()
    sheet.replaceSync(BEWLY_CSS)
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet]
  } catch {
    const style = document.createElement('style')
    style.textContent = BEWLY_CSS
    shadow.append(style)
  }
}

// host is the detached element that holds the HX feed; attach() is safe to call on every tick
export function createBewlyTab(host, { label, onChange }) {
  let home = null
  let button = null
  let active = false

  function set(on) {
    active = on
    host.hidden = !on
    home?.main.toggleAttribute('data-hx-feed', on)
    button?.classList.toggle('tab-activated', on)
    onChange(on)
  }

  function attach() {
    const found = findBewlyHome()
    if (!found) return false
    if (home?.main === found.main && button?.isConnected && host.isConnected) return true
    home = found
    addStyle(found.shadow)
    found.header.after(host)
    // A clone keeps Bewly's scoped and attribute styles, so the tab looks native in every Bewly theme
    button = found.tab.cloneNode(false)
    button.classList.remove('tab-activated')
    button.setAttribute('data-hx-tab', '')
    const text = found.tab.querySelector('span')?.cloneNode(false) || document.createElement('span')
    text.textContent = label
    button.append(text)
    button.addEventListener('click', () => set(true))
    const bar = found.tab.parentElement
    bar.append(button)
    if (!watched.has(bar)) {
      watched.add(bar)
      bar.addEventListener(
        'click',
        (e) => {
          const hit = e.target.closest?.('button')
          if (hit && !hit.hasAttribute('data-hx-tab') && active) set(false)
        },
        true,
      )
    }
    set(active)
    return true
  }

  return { attach, set, isActive: () => active }
}
