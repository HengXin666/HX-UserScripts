# HX-UserScripts

自用的浏览器用户脚本, 装在 Tampermonkey / Violentmonkey 里用. 每个脚本带 `@updateURL`, 推到 main 后浏览器会自动更新.

## 脚本

| 脚本 | 作用 | 安装 |
| --- | --- | --- |
| GitHub 图片本页放大 | issue / PR / 评论里的图片 (含 SVG) 点击后在本页弹层打开: 滚轮缩放, 拖动平移, 双击适应窗口, `1` 原始大小, Esc 或点空白关闭; 按住 Ctrl / Shift 点照旧开新标签 | [安装](https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/github-image-lightbox.user.js) |

## 怎么装

1. 浏览器装好 Tampermonkey.
2. 点上表的 "安装", Tampermonkey 会弹出安装页, 点 "安装".
3. 以后改脚本: 改 `scripts/*.user.js`, 把 `@version` 加一, 推到 main. Tampermonkey 按 `@updateURL` 定期检查, 也可以在它的面板里手动 "检查更新".

## 加新脚本

- 放在 `scripts/<名字>.user.js`, 头部写 `@name` `@version` `@match` `@updateURL` `@downloadURL` (都指向 main 上的 raw 地址).
- 在上表加一行.
