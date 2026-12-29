(() => {
  const store = new Map()
  const titles = ['【4K】冰岛自驾十日: 黑沙滩与极光', '用 C++23 写一个协程调度器', '原神 5.3 新角色实机演示', '我在东京开了一家深夜食堂', '【翻唱】夜に駆ける', '一口气看完《三体》全部剧情', '手搓 RISC-V CPU 第三集', 'BewlyBewly 主题配置分享', '城市骑行 Vlog: 沿着珠江', '数学之美: 傅里叶变换直观理解', 'Linux 桌面美化 KDE Plasma 6', '猫咪第一次见到雪']
  const reasons = ['已关注', '', '1万点赞', '', '', '同类推荐', '', '']
  let aid = 2000
  const item = () => {
    aid++
    const i = aid % titles.length
    return { goto: 'av', card_goto: 'av', param: String(aid), idx: aid, title: titles[i], cover: `//i0.hdslb.com/cover${aid % 6}.jpg`, can_play: 1,
      args: { up_id: aid, up_name: ['极客湾', '影视飓风', '老番茄', '某幻君', '何同学', '小约翰可汗'][aid % 6] },
      player_args: { aid, duration: 200 + (aid % 9) * 97 }, cover_left_text_1: `${(aid % 90) + 3}.${aid % 10}万`,
      rcmd_reason_style: reasons[aid % reasons.length] ? { text: reasons[aid % reasons.length] } : undefined,
      three_point_v2: [{ type: 'dislike', reasons: [{ id: 1, name: '不感兴趣' }, { id: 4, name: `UP主: ${aid}` }, { id: 12, name: '内容重复' }] }] }
  }
  Object.assign(window, {
    GM_getValue: (k, d) => (store.has(k) ? store.get(k) : d),
    GM_setValue: (k, v) => store.set(k, v),
    GM_deleteValue: (k) => store.delete(k),
    GM_listValues: () => [...store.keys()],
    GM_addValueChangeListener: () => {},
    GM_registerMenuCommand: () => {},
    GM_xmlhttpRequest: (req) => setTimeout(() => req.onload({ response: { code: 0, data: { items: Array.from({ length: 10 }, item) } } }), 50),
  })
  const preset = JSON.parse(localStorage.getItem('hx-preset') || '{}')
  for (const [k, v] of Object.entries(preset)) store.set(k, v)
  document.cookie = 'DedeUserID=42'
  document.cookie = 'bili_jct=x'
})()
