# HX-UserScripts

浏览器用户脚本 (Tampermonkey). 一个脚本一个文件, 在 `scripts/`.

- 改脚本必须把 `@version` 加一, 否则已装的浏览器不会更新.
- `@updateURL` / `@downloadURL` 指向 `https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/<文件>`.
- 不引外部库, 不用 `@require`; 样式用 element.style 写, 不注入 <style> (GitHub 的 CSP).
- 新脚本在 README 的表里加一行.
