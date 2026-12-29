// Component styles on HX-UI tokens; the accent follows BewlyBewly or Bilibili's own brand variable

export const STYLES_CSS = `
:host {
  --hx-bili-accent: var(--bew-theme-color, var(--brand_pink, var(--brand)));
  --hx-bili-top: 64px;
  all: initial;
  color-scheme: light;
  font: 14px/1.5 system-ui, -apple-system, "PingFang SC", "Microsoft YaHei", sans-serif;
  color: var(--foreground);
}
:host(.hx-dark) { color-scheme: dark; }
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

.feed { position: fixed; inset: var(--hx-bili-top) 0 0 0; z-index: 2147482000; overflow-y: auto; overscroll-behavior: contain; background: var(--background);
  opacity: 1; transform: none; transition: opacity var(--dur-base) var(--ease-out), transform var(--dur-base) var(--ease-out); }
.feed[hidden] { display: block; opacity: 0; transform: translateY(8px); pointer-events: none; visibility: hidden; }
.bar { position: sticky; top: 0; z-index: 2; display: flex; align-items: center; gap: 8px; padding: 12px 24px;
  background: var(--background); border-bottom: 1px solid var(--border); }
.bar h1 { margin: 0 8px 0 0; font-size: 16px; font-weight: 650; }
.chip { display: inline-flex; align-items: center; height: 22px; padding: 0 8px; border-radius: 999px; font-size: 12px;
  background: var(--secondary); color: var(--muted-foreground); }
.chip.accent { background: var(--brand-soft); color: var(--hx-bili-accent); }
.spacer { flex: 1; }
.status { padding: 8px 24px 0; font-size: 12px; color: var(--muted-foreground); }

.grid { display: grid; gap: 20px 16px; padding: 16px 24px 24px; grid-template-columns: repeat(auto-fill, minmax(240px, 1fr)); }
.card { position: relative; display: flex; flex-direction: column; gap: 8px; min-width: 0; animation: hx-in var(--dur-base) var(--ease-out) both; }
.cover { position: relative; display: block; aspect-ratio: 16 / 10; border-radius: var(--radius); overflow: hidden; background: var(--muted); }
.cover img { width: 100%; height: 100%; object-fit: cover; display: block; transition: transform var(--dur-slow) var(--ease-out); }
.card:hover .cover img { transform: scale(1.03); }
.cover .meta { position: absolute; inset: auto 0 0 0; display: flex; justify-content: space-between; padding: 16px 10px 6px;
  font-size: 12px; color: var(--primary-foreground); background: linear-gradient(transparent, var(--hx-overlay-bg)); }
.title { display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; margin: 0; font-size: 14px; font-weight: 550;
  color: var(--foreground); text-decoration: none; }
.title:hover { color: var(--hx-bili-accent); }
.sub { display: flex; align-items: center; gap: 6px; min-width: 0; font-size: 12px; color: var(--muted-foreground); }
.sub a { color: inherit; text-decoration: none; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sub a:hover { color: var(--hx-bili-accent); }
.actions { position: absolute; top: 8px; right: 8px; display: flex; gap: 6px; opacity: 0; transition: opacity var(--dur-fast) var(--ease-out); }
.card:hover .actions, .card:focus-within .actions { opacity: 1; }
.actions .btn { height: 28px; width: 28px; padding: 0; justify-content: center; border: 0; background: var(--hx-overlay-bg); color: var(--primary-foreground); }
.card.gone { opacity: .45; }
.card.gone .cover { filter: grayscale(1); }
.soft { color: var(--warning); }

.menu { position: absolute; top: 40px; right: 8px; z-index: 3; min-width: 180px; padding: 6px; border-radius: var(--radius);
  background: var(--popover); color: var(--popover-foreground); border: 1px solid var(--border); box-shadow: var(--shadow-float); }
.menu button { display: block; width: 100%; padding: 6px 10px; text-align: left; border: 0; border-radius: calc(var(--radius) - 6px); background: transparent; }
.menu button:hover { background: var(--accent); }
.menu .label { padding: 4px 10px; font-size: 12px; color: var(--muted-foreground); }

.sentinel { display: flex; justify-content: center; padding: 24px; color: var(--muted-foreground); font-size: 13px; }
.skeleton { aspect-ratio: 16 / 10; border-radius: var(--radius); background: var(--muted); animation: hx-pulse 1.2s var(--ease-in-out) infinite alternate; }

.panel { position: fixed; top: var(--hx-bili-top); right: 0; bottom: 0; z-index: 2147482500; width: min(420px, 100vw); overflow-y: auto;
  padding: 20px; background: var(--card); border-left: 1px solid var(--border); box-shadow: var(--shadow-float);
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
  background: var(--card); box-shadow: var(--shadow-float); }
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
