# Screenshots of the built script on a mocked www.bilibili.com: python3 snap.py ../../scripts/bili-home.user.js <out dir>
import sys, json, time, pathlib
from playwright.sync_api import sync_playwright
bundle = pathlib.Path(sys.argv[1]).read_text()
stubs = (pathlib.Path(__file__).parent / 'stubs.js').read_text()
out = pathlib.Path(sys.argv[2]); out.mkdir(exist_ok=True)
now = int(time.time()*1000)
auth = {'accessKey': 'AK', 'mid': '42', 'expiresAt': now + 86400000*120}
PAGE = '<!doctype html><html><head><meta charset=utf-8></head><body style="margin:0;font-family:sans-serif"><div class="bili-header__bar" style="height:64px;background:#fff;border-bottom:1px solid #eee"></div><div style="padding:24px">原首页内容</div></body></html>'
COLORS = ['#f6c7d4', '#bcd7f5', '#c9e8c7', '#f5e1b8', '#d9ccf2', '#bfe6e6']
def cover(route):
    n = int(''.join(c for c in route.request.url.split('cover')[-1][:1] if c.isdigit()) or 0)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" width="480" height="300"><rect width="480" height="300" fill="{COLORS[n%6]}"/><circle cx="380" cy="80" r="50" fill="#fff" opacity=".5"/></svg>'
    route.fulfill(body=svg, content_type='image/svg+xml')
TITLES = ['【4K】冰岛自驾十日: 黑沙滩与极光', '用 C++23 写一个协程调度器', '原神 5.3 新角色实机演示', '我在东京开了一家深夜食堂', '【翻唱】夜に駆ける', '一口气看完《三体》全部剧情', '手搓 RISC-V CPU 第三集', 'BewlyBewly 主题配置分享', '城市骑行 Vlog: 沿着珠江', '数学之美: 傅里叶变换直观理解', 'Linux 桌面美化 KDE Plasma 6', '猫咪第一次见到雪']
UPS = ['极客湾', '影视飓风', '老番茄', '某幻君', '何同学', '小约翰可汗']
seq = [3000]
def web_item():
    seq[0] += 1
    n = seq[0]
    reason = {'content': ['已关注', '', '1万点赞', '', '同类推荐', ''][n % 6]}
    return {'id': n, 'bvid': f'BV1hx{n}', 'goto': 'av', 'title': TITLES[n % 12], 'pic': f'//i0.hdslb.com/cover{n % 6}.jpg', 'duration': 200 + (n % 9) * 97,
            'owner': {'mid': n, 'name': UPS[n % 6]}, 'stat': {'view': 30000 + n * 911}, 'rcmd_reason': reason, 'track_id': str(n)}
def api(route):
    u = route.request.url
    data = {'list': [], 'cursor': {}} if 'history' in u else {'list': [], 'total': 0}
    if '/nav' in u:
        data = {'wbi_img': {'img_url': 'https://x/7cd084941338484aae1ad9425b84077c.png', 'sub_url': 'https://x/4932caff0ff746eab6f01bf08b70ac45.png'}}
    if 'feed/rcmd' in u:
        data = {'item': [web_item() for _ in range(12)]}
    route.fulfill(body=json.dumps({'code': 0, 'data': data}), content_type='application/json', headers={'access-control-allow-origin': 'https://www.bilibili.com', 'access-control-allow-credentials': 'true'})
def shot(p, name, dark=False, preset=None, action=None, url='https://www.bilibili.com/'):
    ctx = b.new_context(viewport={'width': 1360, 'height': 860}, color_scheme='dark' if dark else 'light')
    page = ctx.new_page()
    page.route('https://www.bilibili.com/**', lambda r: r.fulfill(body=PAGE.replace('<html>', '<html class="dark">' if dark else '<html>'), content_type='text/html'))
    page.route('https://i0.hdslb.com/**', cover)
    page.route('https://api.bilibili.com/**', api)
    page.add_init_script(f"localStorage.setItem('hx-preset', {json.dumps(json.dumps(preset or {}))});")
    page.add_init_script(stubs)
    page.goto(url)
    page.add_script_tag(content=bundle)
    page.wait_for_timeout(3500)
    if action: action(page)
    page.screenshot(path=str(out / f'{name}.png'))
    ctx.close()
with sync_playwright() as pw:
    b = pw.chromium.launch()
    base = {'hxbili2.auth': auth, 'hxbili2.settings': {'pageDelayMs': [0, 0]}}
    shot(pw, 'feed-light', preset=base)
    shot(pw, 'feed-dark', dark=True, preset=base)
    def hover_menu(page):
        page.mouse.move(200, 260)
        page.wait_for_timeout(300)
        page.locator('hx-bili-home').locator('.card').first.locator('.actions button').first.click()
        page.wait_for_timeout(300)
    shot(pw, 'dislike-menu-light', preset=base, action=hover_menu)
    def settings(page):
        page.locator('hx-bili-home').locator('button[aria-label="设置"]').click()
        page.wait_for_timeout(400)
    shot(pw, 'settings-dark', dark=True, preset=base, action=settings)
    import datetime
    d = datetime.date.today().isoformat()
    lock = {**base, f'hxbili2.usage.{d}.x': {'sec': 50*60, 'last': now - 1000, 'sessionStart': now - 46*60000}}
    shot(pw, 'lock-light', preset=lock, url='https://www.bilibili.com/video/BV17x411w7KC')
    b.close()
print('ok')
