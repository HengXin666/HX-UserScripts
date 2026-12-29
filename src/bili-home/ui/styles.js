// Component styles on HX-UI tokens; inside BewlyBewly the --hx-bili-* slots take Bewly's theme variables, so text follows its light and dark themes

export const STYLES_CSS = `
:host {
  --hx-bili-accent: var(--bew-theme-color, var(--brand_pink, var(--brand)));
  --hx-bili-accent-soft: var(--bew-theme-color-20, var(--brand-soft));
  --hx-bili-fg: var(--bew-text-1, var(--foreground));
  --hx-bili-fg-2: var(--bew-text-2, var(--muted-foreground));
  --hx-bili-bg: var(--bew-bg, var(--background));
  --hx-bili-fill: var(--bew-fill-1, var(--secondary));
  --hx-bili-border: var(--bew-border-color, var(--border));
  --hx-bili-on-scrim: var(--primary-foreground);
  --hx-bili-top: 64px;
  all: initial;
  color-scheme: light;
  font: 14px/1.5 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: var(--hx-bili-fg);
}
:host(.hx-dark) { color-scheme: dark; --hx-bili-on-scrim: var(--foreground); }
:host([hidden]) { display: none !important; }
:host(hx-bili-feed) { display: block; margin-bottom: 24px; }
* { box-sizing: border-box; }
button { font: inherit; color: inherit; cursor: pointer; }
button:focus-visible, a:focus-visible, input:focus-visible, select:focus-visible { outline: 2px solid var(--hx-bili-accent); outline-offset: 2px; }

.btn { display: inline-flex; align-items: center; gap: 6px; height: 32px; padding: 0 12px; border-radius: calc(var(--radius) - 4px);
  border: 1px solid var(--border); background: var(--card); transition: background var(--dur-fast) var(--ease-out), border-color var(--dur-fast) var(--ease-out); }
.btn:hover { background: var(--accent); }
.btn.primary { background: var(--hx-bili-accent); border-color: transparent; color: var(--brand-foreground); }
.btn.ghost { border-color: transparent; background: transparent; }
.btn.danger { color: var(--destructive); }
.btn svg { width: 16px; height: 16px; }
.icon-btn { width: 32px; padding: 0; justify-content: center; }

.dock { position: fixed; right: 20px; bottom: 24px; z-index: 2147482400; display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
.dock-main { height: 44px; padding: 0 16px 0 12px; border-radius: 999px; box-shadow: var(--shadow-float); }
.dock-main .ring { width: 22px; height: 22px; }

.feed { position: fixed; inset: var(--hx-bili-top) 0 0 0; z-index: 2147482000; overflow-y: auto; overscroll-behavior: contain; background: var(--hx-bili-bg);
  opacity: 1; transform: none; transition: opacity var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-out); }
.feed[hidden] { display: block; opacity: 0; transform: translateY(8px); pointer-events: none; visibility: hidden; }
.bar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 8px; padding: 12px 24px;
  background: var(--hx-bili-bg); border-bottom: 1px solid var(--hx-bili-border); }
.feed.inline { position: static; overflow: visible; background: transparent; }
.feed.inline .bar { position: static; padding: 0 0 8px; background: transparent; border: 0; }
.feed.inline .bar h1 { display: none; }
.feed.inline .status { padding: 0 0 4px; }
.feed.inline .grid { padding: 12px 0 0; }
.bar h1 { margin: 0 8px 0 0; font-size: 16px; font-weight: 650; }
.chip { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px;
  background: var(--hx-bili-fill); color: var(--hx-bili-fg-2); }
.chip.accent { background: var(--hx-bili-accent-soft); color: var(--hx-bili-fg); }
.spacer { flex: 1; }
.status { padding: 8px 24px 0; font-size: 12px; color: var(--hx-bili-fg-2); }

.grid { display: grid; gap: 20px 16px; padding: 16px 24px 24px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.card { position: relative; display: flex; flex-direction: column; gap: 8px; min-width: 0; animation: hx-in var(--dur-base) var(--ease-out) both; }
.cover { position: relative; display: block; aspect-ratio: 16 / 10; border-radius: var(--radius); overflow: hidden; background: var(--hx-bili-fill); }
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform var(--dur-slow) var(--ease-out); }
.card:hover .cover img { transform: scale(1.03); }
.cover .duration { position: absolute; right: 8px; bottom: 8px; padding: 1px 6px; border-radius: 6px; font-size: 12px;
  font-variant-numeric: tabular-nums; background: linear-gradient(var(--hx-overlay-bg) 0 0), var(--hx-overlay-bg); color: var(--hx-bili-on-scrim); }
.title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 0; font-size: 14px; font-weight: 550;
  color: var(--hx-bili-fg); text-decoration: none; }
.title:hover { color: var(--hx-bili-accent); }
.sub { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; color: var(--hx-bili-fg-2); }
.stats { display: flex; flex-wrap: wrap; gap: 4px 10px; font-size: 12px; color: var(--hx-bili-fg-2); font-variant-numeric: tabular-nums; }
.sub a { color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub a:hover { color: var(--hx-bili-accent); }
.actions { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px; opacity: 0; transition: opacity var(--dur-fast) var(--ease-out); }
.card:hover .actions, .card:focus-within .actions { opacity: 1; }
.actions .btn { height: 28px; width: 28px; padding: 0; justify-content: center; border: 0;
  background: linear-gradient(var(--hx-overlay-bg) 0 0), var(--hx-overlay-bg); color: var(--hx-bili-on-scrim); }
.card.gone { opacity: .45; }
.card.gone .cover { filter: grayscale(1); }
.chip.soft { color: var(--hx-bili-fg); box-shadow: inset 0 0 0 1px var(--warning); }

.menu { position: absolute; top: 40px; right: 8px; z-index: 3; min-width: 180px; padding: 6px; border-radius: var(--radius);
  background: var(--popover); color: var(--popover-foreground); border: 1px solid var(--border); box-shadow: var(--shadow-float); }
.menu button { display: block; width: 100%; padding: 6px 10px; text-align: left; border: 0; border-radius: calc(var(--radius) - 6px); background: transparent; }
.menu button:hover { background: var(--accent); }
.menu .label { padding: 4px 10px; font-size: 12px; color: var(--muted-foreground); }

.sentinel { display: flex; justify-content: center; padding: 24px; color: var(--hx-bili-fg-2); font-size: 13px; }
.skeleton { aspect-ratio: 16 / 10; border-radius: var(--radius); background: var(--hx-bili-fill); animation: hx-pulse 1.2s var(--ease-in-out) infinite alternate; }

.panel { position: fixed; top: var(--hx-bili-top); right: 0; bottom: 0; z-index: 2147482500; width: min(420px, 100vw); overflow-y: auto;
  padding: 20px; background: var(--card); color: var(--card-foreground); border-left: 1px solid var(--border); box-shadow: var(--shadow-float);
  transition: transform var(--dur-base) var(--ease-out); }
.panel[hidden] { display: block; transform: translateX(105%); visibility: hidden; }
.panel h2 { margin: 20px 0 8px; font-size: 13px; font-weight: 650; color: var(--muted-foreground); }
.panel h2:first-child { margin-top: 0; }
.row { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 6px 0; }
.row input[type=number], .row select, .row textarea { width: 120px; height: 30px; padding: 0 8px; border-radius: calc(var(--radius) - 6px);
  border: 1px solid var(--input); background: var(--background); color: var(--foreground); font: inherit; }
.row textarea { width: 100%; height: 64px; padding: 6px 8px; resize: vertical; }
.hint { margin: 2px 0 6px; font-size: 12px; color: var(--muted-foreground); }
.list { display: flex; flex-direction: column; gap: 4px; max-height: 240px; overflow-y: auto; }
.list .row { padding: 4px 8px; border-radius: calc(var(--radius) - 6px); background: var(--secondary); }

.lock { position: fixed; inset: 0; z-index: 2147483600; display: grid; place-items: center; background: var(--hx-overlay-bg);
  backdrop-filter: blur(12px); animation: hx-fade var(--dur-base) var(--ease-out) both; }
.lock.below-bar { inset: var(--hx-bili-top) 0 0 0; }
.lock .box { width: min(420px, 92vw); padding: 28px; border-radius: calc(var(--radius) + 4px); text-align: center;
  background: var(--card); color: var(--card-foreground); box-shadow: var(--shadow-float); }
.lock .big { margin: 12px 0; font-size: 40px; font-weight: 700; font-variant-numeric: tabular-nums; color: var(--hx-bili-accent); }
.lock p { margin: 4px 0 16px; color: var(--muted-foreground); }

.toast { position: fixed; left: 50%; bottom: 32px; z-index: 2147483500; transform: translateX(-50%); display: flex; align-items: center; gap: 12px;
  padding: 10px 16px; border-radius: var(--radius); background: var(--popover); color: var(--popover-foreground);
  border: 1px solid var(--border); box-shadow: var(--shadow-float); animation: hx-in var(--dur-base) var(--ease-out) both; }

@keyframes hx-in { from { opacity: 0; transform: translateY(6px); } }
@keyframes hx-fade { from { opacity: 0; } }
@keyframes hx-pulse { to { opacity: .55; } }
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}
`
