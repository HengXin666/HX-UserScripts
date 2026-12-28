// ==UserScript==
// @name         GitHub 图片本页放大
// @namespace    https://github.com/HengXin666
// @version      1.0.1
// @description  GitHub issue / PR / 评论里的图片 (含 SVG) 点击后在本页弹层打开, 滚轮缩放, 拖动平移, 双击复位, Esc 关闭
// @match        https://github.com/*
// @run-at       document-idle
// @grant        none
// @homepageURL  https://github.com/HengXin666/HX-UserScripts
// @updateURL    https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/github-image-lightbox.user.js
// @downloadURL  https://raw.githubusercontent.com/HengXin666/HX-UserScripts/main/scripts/github-image-lightbox.user.js
// ==/UserScript==
(function () {
  'use strict';
  const IMG_SEL = '.markdown-body img, .comment-body img, .js-comment-body img';
  let ov = null, img = null, s = 1, tx = 0, ty = 0, drag = null, moved = false;

  function css(el, o) { Object.assign(el.style, o); return el; }
  function apply() { img.style.transform = `translate(${tx}px, ${ty}px) scale(${s})`; label.textContent = Math.round(s * 100) + '%'; }
  let label, openBtn;

  function build() {
    ov = css(document.createElement('div'), {
      position: 'fixed', inset: '0', zIndex: '2147483646', background: 'rgba(13,17,23,.86)',
      display: 'none', overflow: 'hidden', cursor: 'grab', userSelect: 'none'
    });
    img = css(document.createElement('img'), {
      position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', maxWidth: 'none', maxHeight: 'none',
      background: 'transparent', boxShadow: '0 8px 40px rgba(0,0,0,.5)', imageRendering: 'auto'
    });
    img.draggable = false;
    const bar = css(document.createElement('div'), {
      position: 'absolute', right: '16px', top: '16px', display: 'flex', gap: '8px', alignItems: 'center',
      font: '13px system-ui, sans-serif', color: '#e6edf3'
    });
    const btn = (t, f, title) => { const b = css(document.createElement('button'), {
      background: 'rgba(110,118,129,.4)', color: '#e6edf3', border: '1px solid rgba(240,246,252,.2)', borderRadius: '6px',
      padding: '4px 10px', cursor: 'pointer', font: 'inherit' }); b.textContent = t; b.title = title || '';
      b.addEventListener('click', e => { e.stopPropagation(); f(); }); bar.appendChild(b); return b; };
    label = css(document.createElement('span'), { minWidth: '48px', textAlign: 'right' });
    bar.appendChild(label);
    btn('−', () => zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.25), '缩小 (-)');
    btn('+', () => zoomAt(innerWidth / 2, innerHeight / 2, 1.25), '放大 (+)');
    btn('适应', fit, '适应窗口 (0 / 双击)');
    btn('1:1', actual, '原始大小 (1)');
    openBtn = btn('新标签', () => window.open(img.dataset.href || img.src, '_blank', 'noopener'), '在新标签打开原图');
    btn('✕', close, '关闭 (Esc)');
    ov.append(img, bar);
    document.body.appendChild(ov);

    ov.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    ov.addEventListener('mousedown', e => { if (e.button !== 0) return; drag = { x: e.clientX - tx, y: e.clientY - ty }; moved = false; ov.style.cursor = 'grabbing'; });
    addEventListener('mousemove', e => { if (!drag) return; tx = e.clientX - drag.x; ty = e.clientY - drag.y; moved = true; apply(); });
    addEventListener('mouseup', () => { drag = null; if (ov) ov.style.cursor = 'grab'; });
    ov.addEventListener('click', e => { if (!moved && e.target === ov) close(); });
    ov.addEventListener('dblclick', e => { e.preventDefault(); fit(); });
    addEventListener('keydown', e => {
      if (!ov || ov.style.display === 'none') return;
      if (e.key === 'Escape') close();
      else if (e.key === '+' || e.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.25);
      else if (e.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.25);
      else if (e.key === '0') fit();
      else if (e.key === '1') actual();
      else return;
      e.preventDefault(); e.stopPropagation();
    }, true);
    // 触控板双指缩放 (Firefox 给 ctrl+wheel, 上面已处理); 触屏两指
    let pinch = null;
    ov.addEventListener('touchstart', e => { if (e.touches.length === 2) pinch = dist(e); else if (e.touches.length === 1) drag = { x: e.touches[0].clientX - tx, y: e.touches[0].clientY - ty }; }, { passive: true });
    ov.addEventListener('touchmove', e => {
      if (e.touches.length === 2 && pinch) { const d = dist(e), c = mid(e); zoomAt(c.x, c.y, d / pinch); pinch = d; }
      else if (e.touches.length === 1 && drag) { tx = e.touches[0].clientX - drag.x; ty = e.touches[0].clientY - drag.y; moved = true; apply(); }
      e.preventDefault();
    }, { passive: false });
    ov.addEventListener('touchend', () => { pinch = null; drag = null; });
  }
  const dist = e => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  const mid = e => ({ x: (e.touches[0].clientX + e.touches[1].clientX) / 2, y: (e.touches[0].clientY + e.touches[1].clientY) / 2 });

  function natural() {
    let w = img.naturalWidth, h = img.naturalHeight;
    if (!w || !h) { w = 800; h = 600; }   // 没写尺寸的 SVG 兜底
    return { w, h };
  }
  function zoomAt(cx, cy, k) {
    const ns = Math.min(40, Math.max(0.05, s * k)); k = ns / s;
    tx = cx - (cx - tx) * k; ty = cy - (cy - ty) * k; s = ns; apply();
  }
  function fit() {
    const { w, h } = natural();
    img.style.width = w + 'px'; img.style.height = h + 'px';
    s = Math.min((innerWidth - 80) / w, (innerHeight - 100) / h);
    if (!/\.svg(\?|#|$)/i.test(img.dataset.href || img.src)) s = Math.min(s, 1); // 位图不默认放大到糊
    tx = (innerWidth - w * s) / 2; ty = (innerHeight - h * s) / 2; apply();
  }
  function actual() { const { w, h } = natural(); s = 1; tx = (innerWidth - w) / 2; ty = (innerHeight - h) / 2; apply(); }
  function open(src, href) {
    if (!ov) build();
    img.removeAttribute('style'); css(img, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0', maxWidth: 'none', maxHeight: 'none', boxShadow: '0 8px 40px rgba(0,0,0,.5)' });
    img.dataset.href = href || src;
    img.onload = fit;
    img.src = src;
    ov.style.display = 'block';
    document.documentElement.style.overflow = 'hidden';
    if (img.complete && img.naturalWidth) fit();
  }
  function close() { if (!ov) return; ov.style.display = 'none'; img.removeAttribute('src'); document.documentElement.style.overflow = ''; }

  document.addEventListener('click', e => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return; // 修饰键照旧开新标签
    const t = e.target.closest && e.target.closest(IMG_SEL);
    if (!t || t.closest('[data-no-image-dialog]')) return;
    if (t.closest('.emoji, g-emoji') || t.classList.contains('emoji') || t.closest('.avatar') || t.width < 24) return;
    const a = t.closest('a');
    // 图片外面包的是别的页面链接 (不是图片本身) 时, 不拦
    if (a && a.href) {
      const href = a.href;
      const isImgLink = /camo\.githubusercontent\.com|raw\.githubusercontent\.com|user-images\.githubusercontent\.com|private-user-images\.githubusercontent\.com|github\.com\/user-attachments\/assets\/|\/raw\/|\.(svg|png|jpe?g|gif|webp|avif)(\?|#|$)/i.test(href)
        || href === t.currentSrc || href === t.src || href === t.getAttribute('data-canonical-src');
      if (!isImgLink) return;
    }
    e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
    open(t.currentSrc || t.src, (a && a.href) || t.getAttribute('data-canonical-src') || t.src);
  }, true);
})();
