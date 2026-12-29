# HX-UserScripts

浏览器用户脚本 (Tampermonkey). 装的是 `scripts/` 下的单文件; 大的脚本源码在 `src/<名字>/` 按职责拆成 ES 模块 (每个不超过 500 行), 由 `node build.mjs` 拼成 `scripts/<名字>.user.js`, 生成物不手改.

- 改脚本必须把 `@version` 加一, 否则已装的浏览器不会更新.
- `@updateURL` / `@downloadURL` 指向 `https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/<文件>`.
- 不引外部库, 不用 `@require`. GitHub 上的脚本样式用 element.style 写, 不注入 <style> (GitHub 的 CSP); B 站脚本的界面在自己的 shadow root 里, 用 adoptedStyleSheets.
- 颜色, 圆角, 阴影只用 HX-UI 令牌 (`src/bili-home/ui/tokens.js`, 由 `node tools/sync-hx-ui-tokens.mjs <HX-UI>/src/styles/theme.css <版本>` 生成), 不写裸色值.
- 提交前: `npx prettier@3 --write "src/**/*.js"`, `node build.mjs`, `node --test 'test/**/*.test.mjs'`; CI 还会跑 `node build.mjs --check` 和 jsdom 冒烟 (`test/bili-home/bundle.smoke.cjs`).
- 新脚本在 README 的表里加一行.
