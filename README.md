<p align="center"><img src="docs/assets/hero.svg" width="100%" alt="HX-UserScripts: 自用油猴脚本, 圆形头像里看板娘抖着筛子过滤首页推荐卡片"></p>

<p align="center">
  <a href="https://github.com/HengXin666/HX-UserScripts/actions/workflows/check.yml"><img src="https://img.shields.io/github/actions/workflow/status/HengXin666/HX-UserScripts/check.yml?style=flat-square&label=check&color=fb7299" alt="check"></a>
  <img src="https://img.shields.io/badge/bili--home-v1.1.0-00aeec?style=flat-square" alt="bili-home v1.1.0">
  <img src="https://img.shields.io/badge/Tampermonkey-Firefox%20%C2%B7%20Chrome-bc8cff?style=flat-square" alt="Tampermonkey">
  <img src="https://img.shields.io/badge/JavaScript-ES2022-f7df1e?style=flat-square&logo=javascript&logoColor=black" alt="JavaScript">
  <img src="https://img.shields.io/badge/license-MIT-fb7299?style=flat-square" alt="MIT">
</p>

<p align="center"><b>B 站首页推荐自己拉, 过滤再狠也不会刷成空白</b><br>补位不清空 · 不感兴趣和不想看此 UP 真回到 B 站 · 全站记录 · 到点就锁</p>

<p align="center">
  <img src="docs/assets/shots/bewly-light.jpg" width="49%" alt="BewlyBewly 亮色首页里的 HX 推荐标签: 卡片显示播放, 弹幕, 发布时间 (模拟数据)">
  <img src="docs/assets/shots/bewly-dark.jpg" width="49%" alt="BewlyBewly 暗色首页里的 HX 推荐标签: 文字跟随 Bewly 暗色 (模拟数据)">
</p>

---

## 脚本

| 脚本 | 作用 | 安装 |
| --- | --- | --- |
| B 站首页推荐 (bili-home) | 首页开一个 "HX 推荐": 自己拉首页推荐 (可选 App 推荐), 在数据层过滤并补位, 卡片带播放, 弹幕, 发布时间, 不感兴趣与不想看此 UP 上报 B 站; 所有 B 站页面记录观看并做防沉迷; 在 BewlyBewly 里是首页的一个标签, 原版首页是覆盖层 | [安装](https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/bili-home.user.js) |
| GitHub 图片本页放大 | issue / PR / 评论里的图片 (含 SVG) 点击后在本页弹层打开: 滚轮缩放, 拖动平移, 双击适应窗口, `1` 原始大小, Esc 或点空白关闭; 按住 Ctrl / Shift 点照旧开新标签 | [安装](https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/github-image-lightbox.user.js) |

## 为什么重做 B 站首页脚本

旧版 (只在本机的 `HX-Bilibili-HomeFilter` 0.2.0) 直接隐藏 BewlyBewly 网格里的卡片, 有四个毛病. 详细对比与开源方案调研见 [#1](https://github.com/HengXin666/HX-UserScripts/issues/1)

| | 旧版 0.2.0 | bili-home 1.0 |
| --- | --- | --- |
| 过滤狠了 | 卡片全隐藏, 页面不能滚, 触底加载不再触发, 停在 0 条 | 在自己的视图里按数据过滤, 一批凑够 12 条才交付, 不够用软规则淘汰的补位 |
| 热门 / 排行 | 和推荐同在 `/`, 一起被删 | 只接管自己的视图, Bewly 的其他 Tab 与 `/v/popular` 一律不碰 |
| 不感兴趣 | 只本地隐藏, 算法学不到 | 调首页自己的 `x/web-interface/feedback/dislike` (不感兴趣 reason 1, 不想看此 UP reason 4), 成功后再移除, 可撤销; 不想看此 UP 默认再拉进 B 站黑名单 |
| 推荐源 | PC 网页推荐 | 默认还是首页推荐接口 (V8 参数, 带上一批 `last_showlist`), 可选 App 推荐 |
| 不在首页时 | 不运行 | 所有 B 站页面记录观看, 同步官方历史和黑名单, 防沉迷计时 |

<details><summary>为什么不直接改 BewlyBewly 自己的推荐流</summary>

BewlyBewly 是扩展, 推荐请求在扩展的后台页里发 (BewlyCat 的 `src/background/messageListeners/api/video.ts`), 页面里的用户脚本拦不到也改不了这些请求; 只能在它渲染完以后删卡片, 这正是旧版刷成 0 条的原因. 所以本脚本自己拉同一个接口, 在自己的视图里过滤和补位, Bewly 的页面原样留着, 一键就能切回去

</details>

<details><summary>App 推荐为什么只是可选, 为什么很难有手机的效果</summary>

App 推荐 (`app.bilibili.com/x/v2/feed/index`, access_key + 固定 buvid, `mobi_app=android`, `build=9210300`) 能拿到同一个账号的 App 端推荐, 但手机效果好主要靠反馈链路: 客户端持续上报播放心跳, 时长, 完播, 滑走, 曝光, 再加设备指纹和会话. 网页侧只能补上其中一小部分 (不感兴趣, 不想看此 UP, 官方播放器自己的观看上报), 所以 App 推荐在浏览器里通常也达不到手机的质量. 默认用网页推荐, 因为它的不感兴趣接口不需要额外授权就能真回到算法; 想试 App 推荐就在设置里切过去并一键授权

</details>

## 它是怎么工作的

<p align="center"><img src="docs/assets/flow.svg" width="100%" alt="一批推荐的路径: 推荐源, 规则表, 补位, HX 推荐网格, 反馈回 B 站"></p>

1. **推荐源**: 默认网页推荐 `wbi/index/top/feed/rcmd` (WBI 签名, 参数照 BewlyCat: `feed_version=V8`, `fresh_idx` 与 `brush` 递增, 带上一批 `last_showlist`); 可选 App 推荐
2. **规则表**: 硬规则 (广告和非视频, 拉黑的 UP, 不感兴趣, 关键词, 本页已出现) 永不放行; 软规则 (7 天内看过, 反复推过, 时长) 只在不够时放行
3. **补位**: 一批没凑够 "每批至少" 就在后台继续翻页, 每批最多 6 页, 页间随机等 0.3 到 0.9 秒; 还不够先用软规则淘汰的补, 再不够用热门补, 并提示过滤过狠; 补位的卡片标黄
4. **HX 推荐**: 装了 BewlyBewly 时是它首页标签栏里的一个标签, 网格插在标签栏下面, 颜色取 Bewly 的 `--bew-*` 变量跟随它的深浅色, 点 Bewly 自己的标签就还原; 原版首页 (或 Bewly 关了首页接管) 时是盖在内容区上的覆盖层. 网页接口用页面自己的 `fetch` 发, 和 B 站自己的请求带同一份登录 cookie. 滚到底继续加载, 删掉卡片后少于一批会自动补
5. **反馈**: 先调接口再移除卡片; 不感兴趣走首页的 `feedback/dislike` (App 推荐时走 App 的 `x/feed/dislike`, 带它给的理由); 不想看此 UP 再调 `x/relation/modify act=5` 进 B 站黑名单; 接口失败也在本地记住; 每 30 分钟同步官方黑名单和观看历史, 在别处拉黑或在手机上看过的也算. 观看上报交给 B 站播放器自己做, 脚本不重复补报

## 特性

<p align="center"><img src="docs/assets/features.svg" width="100%" alt="六格特性: 数据层过滤, 首页推荐与可选 App 推荐, 真反馈, 全站记录, 防沉迷, HX-UI 令牌"></p>
<p align="center"><img src="docs/assets/metrics.svg" width="100%" alt="四个数: 每批至少 12 条, 每批最多翻 6 页, 44 项测试, 每天 04:00 重置; 右侧贴纸是抱着沙漏喊暂停的看板娘"></p>

## 截图

截图是 `tools/bili-home-shots/snap.py` 在模拟的 www.bilibili.com 上拍的, 封面和标题是假数据

| | |
| --- | --- |
| <img src="docs/assets/shots/settings-dark.jpg" alt="暗色设置抽屉: 来源, 授权状态, 过滤与补位"> | <img src="docs/assets/shots/lock-light.jpg" alt="连续使用到上限后的锁屏: 休息倒计时和再给 5 分钟按钮"> |
| 设置: 推荐源与一键授权, 过滤与补位, 防沉迷, 黑名单 | 连续用满后锁屏并暂停视频, 倒计时结束自动解锁 |

## 快速开始

1. 浏览器装好 Tampermonkey (Firefox 和 Chrome 都行).
2. 点上表的 "安装", Tampermonkey 会弹出安装页, 点 "安装".
3. 打开 https://www.bilibili.com/ (保持网页登录), 首页会展开 "HX 推荐" (BewlyBewly 里是选中的 "HX 推荐" 标签), 默认用网页推荐, 来源标签写着当前登录的账号名. 想试 App 推荐: 齿轮, 来源选 "App 推荐", 脚本会用网页登录自动换取授权, 来源标签变成 "App 推荐 · UID ...".
4. 以后改脚本: 改源码, 把 `@version` 加一, 推到 main. Tampermonkey 按 `@updateURL` 定期检查, 也可以在它的面板里手动 "检查更新".

<details><summary>授权做了什么, 有什么代价</summary>

脚本用你在网页上的登录态, 申请一个 TV 登录码并自己确认它 (`passport-tv-login/h5/qrcode/confirm`), 换回 App 用的 access_key, 不用扫码, 选了 App 推荐就自动做 (失败一天后再试). 代价: B 站账号安全页会多一条 TV 端登录记录; access_key 存在 Tampermonkey 的脚本存储里. BewlyBewly 自己授权的 access_key 存在扩展的 `storage.local`, 用户脚本读不到, 而且是另一个 appkey 签发的, 所以不能直接复用. 不想授权就把来源选 "网页推荐", 或在设置里点 "撤销授权" (之后不再自动换取).

</details>

## 用法与配置

- 收起 HX 推荐: BewlyBewly 里点它自己的任一标签; 原版首页点视图右上角 ✕; 右下角 "HX 推荐" 按钮和 Tampermonkey 菜单的 "展开或收起" 两边都能用, 菜单里还有 "设置"
- 卡片右上角两个按钮: 不感兴趣 (选理由), 不想看此 UP; 弹出的提示里可以撤销
- 右下角按钮外圈是今天用掉的比例

<details open><summary>设置项 (存在 Tampermonkey 脚本存储 <code>hxbili2.settings</code>)</summary>

| 设置 | 默认 | 说明 |
| --- | --- | --- |
| 来源 | 网页推荐 | 可选 App 推荐 (自动用网页登录换授权) 或自动 (有授权用 App) |
| 不想看此 UP 时也拉进 B 站黑名单 | 开 | 关掉就只告诉推荐算法 |
| 每批至少 | 12 | 过滤后不够就继续拉, 再不够用软规则淘汰的补位 |
| 隐藏看过的 | 开, 7 天内 | 包括同步来的官方历史 (手机上看的也在) |
| 同一条最多推几次 | 3 | 0 为不限 |
| 最短 / 最长时长 | 0 | 分钟, 0 为不限 |
| 关键词 | 空 | 一行一个, 标题或 UP 名包含就不推 |
| 新标签页打开 | 开 | |
| 打开首页时自动展开 | 开 | |
| 防沉迷 | 开; 每天 120 分钟, 连续 45 分钟, 休息 10 分钟, 提前 5 分钟提醒, 每次延时 5 分钟, 每天 2 次 | 每天 04:00 重置. 只在标签页可见且聚焦, 并且在放视频或 1 分钟内有操作时计时, 每个标签页写自己的计时键, 多开不重复. 当天用完锁首页推荐 (顶栏搜索照常); 连续用满全屏锁并暂停视频, 休息够了自动解锁. 收紧设置立刻生效, 放宽 (加时长, 关掉) 明天 04:00 才生效 |

</details>

<details><summary>存储键 (前缀 <code>hxbili2.</code>)</summary>

| 键 | 内容 |
| --- | --- |
| `settings` | 上表的设置 |
| `auth` | access_key, refresh_token, mid, 过期时间 |
| `buvid` | App 请求用的固定设备标识 |
| `blocks` | 拉黑的 UP, `official` 表示已在 B 站黑名单 |
| `dislikes` | 不感兴趣的条目 (最多 2000) |
| `history` | 看过的 BV (本地记录 + 官方历史, 最多 5000) |
| `impressions` | 每条推荐出现的次数 (最多 3000) |
| `sync` | 上次同步黑名单与历史的时间 |
| `guardPending` | 等明天生效的放宽设置 |
| `usage.<日期>.<标签页>` | 防沉迷计时, 只留当天 |
| `guard.<日期>` | 当天的休息截止时间与延时次数 |

旧版 0.2.0 的数据在另一个脚本的存储里, 不会自动迁移; 它本地屏蔽的 UP 若已拉黑到 B 站, 会随官方黑名单同步回来

</details>

## 路线图

- [x] B 站首页推荐重做: 数据层过滤补位, App 推荐, 真反馈, 全站记录, 防沉迷 ([#1](https://github.com/HengXin666/HX-UserScripts/issues/1))
- [ ] 还没有排期, 欢迎开 issue

## 开发

<p align="center"><img src="docs/assets/terminal.svg" width="100%" alt="终端: jsdom 冒烟与 node --test 27 项全部通过的真实输出"></p>

```bash
npx prettier@3 --write "src/**/*.js"   # 格式化
node build.mjs                           # 拼出 scripts/bili-home.user.js
node --test 'test/**/*.test.mjs'         # 纯逻辑单测
npm i --no-save jsdom@24 && node test/bili-home/bundle.smoke.cjs scripts/bili-home.user.js   # 构建产物冒烟
python3 tools/bili-home-shots/snap.py scripts/bili-home.user.js shots   # 截图, 要 playwright
node tools/sync-hx-ui-tokens.mjs <HX-UI>/src/styles/theme.css <版本>   # 同步 HX-UI 令牌
```

| 目录 | 内容 |
| --- | --- |
| `scripts/` | 装进浏览器的单文件脚本; `bili-home.user.js` 是生成物, 不手改 |
| `src/bili-home/core/` | 纯逻辑: 规则表, 补位引擎, 页面分类, 防沉迷模型, 存储, md5 |
| `src/bili-home/bili/` | B 站接口: 签名, 推荐源, 授权与反馈 |
| `src/bili-home/runtime/` | 观看记录与同步, 带撤销的用户操作 |
| `src/bili-home/ui/` | shadow DOM 视图: HX 推荐, 设置, 锁屏, 入口按钮, HX-UI 令牌 |
| `test/bili-home/` | 单测与 jsdom 冒烟 |
| `tools/` | HX-UI 令牌同步, 截图脚本 |

## 参与贡献

- 先开 issue 说清楚要什么, 再开分支 (`feat/<名字>`)
- 改脚本必须把 `@version` 加一; 新脚本放 `scripts/<名字>.user.js`, 头部写 `@name` `@version` `@match` `@updateURL` `@downloadURL` (都指向 main 上的 raw 地址), 并在上面的表里加一行
- 提交前格式化, 构建, 跑测试; PR 正文写 `## Why` 与 `Closes #N`, CI 绿后 squash 合入
- README 的卡片改 `docs/assets/showcase.json`, 再用 HX-Home 的 hx-readme-showcase skill 生成, 不手改 SVG

## 许可

[MIT](LICENSE)

<p align="center"><img src="docs/assets/art/sticker.png" width="96" alt="看板娘抱着沙漏举起暂停徽章"><br><sub>她在这里帮你筛推荐, 也提醒你该休息了</sub></p>
