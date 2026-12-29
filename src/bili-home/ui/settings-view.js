// Settings drawer: source and authorization, filters, anti-addiction limits, blacklist

import { pendingGuard, read, remove, saveSettings, settings, write } from '../core/store.js'
import { authorize } from '../bili/account.js'
import { syncAccount } from '../runtime/recorder.js'
import { unblock, usableAuth } from '../runtime/actions.js'
import { h, icon, toast } from './dom.js'

const SOURCES = [
  ['auto', '自动'],
  ['app', 'App 推荐'],
  ['web', '网页推荐'],
]

export function createSettingsView(root, { onFeedChange, usageText }) {
  const panel = h('aside', { class: 'panel', hidden: true, 'aria-label': 'HX 推荐设置' })
  root.append(panel)

  function field(label, get, set, hint, type = 'number') {
    const input =
      type === 'checkbox' ? h('input', { type, checked: get() }) : h('input', { type, value: get(), min: 0, inputmode: 'numeric' })
    input.addEventListener('change', () => {
      set(type === 'checkbox' ? input.checked : Math.max(0, Number(input.value) || 0))
      onFeedChange()
    })
    return [h('label', { class: 'row' }, h('span', {}, label), input), hint && h('p', { class: 'hint' }, hint)].filter(Boolean)
  }

  const cfgField = (label, key, hint, type) =>
    field(
      label,
      () => settings()[key],
      (v) => saveSettings({ [key]: v }),
      hint,
      type,
    )
  const guardField = (label, key, hint, type) =>
    field(
      label,
      () => settings().guard[key],
      (v) => saveSettings({ guard: { [key]: v } }),
      hint,
      type,
    )
  const minutesField = (label, key, hint) =>
    field(
      label,
      () => Math.round(settings()[key] / 60),
      (v) => saveSettings({ [key]: v * 60 }),
      hint,
    )

  function authSection() {
    const auth = usableAuth()
    const saved = read('auth', null)
    const text = auth
      ? `已授权 (UID ${auth.mid}), 到 ${new Date(auth.expiresAt).toLocaleDateString()} 过期`
      : saved
        ? '授权已过期或与当前登录账号不一致'
        : '未授权: 选 App 推荐时会用当前网页登录自动换取'
    const btn = h('button', { class: 'btn primary' }, auth ? '重新授权' : '一键授权')
    btn.addEventListener('click', async () => {
      btn.disabled = true
      try {
        write('auth', await authorize())
        remove('authOff')
        toast(root, '授权成功, 已切到账号推荐')
        onFeedChange()
      } catch (err) {
        toast(root, `授权失败: ${err.message}`)
      }
      render()
    })
    return [
      h('p', { class: 'hint' }, text),
      h(
        'div',
        { class: 'row' },
        btn,
        saved &&
          h(
            'button',
            { class: 'btn ghost danger', onclick: () => (remove('auth'), write('authOff', true), onFeedChange(), render()) },
            '撤销授权',
          ),
      ),
      h(
        'p',
        { class: 'hint' },
        '用网页登录态确认一个 TV 登录码换取 access_key, 不用扫码也不用点; B 站账号安全页会多一条 TV 端登录记录. BewlyBewly 的授权存在扩展自己的存储里, 油猴脚本读不到; 撤销后不再自动换取',
      ),
    ]
  }

  function blockSection() {
    const blocks = Object.entries(read('blocks', {})).sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
    const sync = h('button', { class: 'btn ghost' }, icon('refresh'), '立即同步官方黑名单与历史')
    sync.addEventListener('click', async () => {
      write('sync', { ...read('sync', {}), at: 0 })
      await syncAccount()
      render()
      onFeedChange()
    })
    return [
      h('p', { class: 'hint' }, `${blocks.length} 个 UP; 在 B 站任何地方拉黑的也会同步进来`),
      sync,
      h(
        'div',
        { class: 'list' },
        blocks.map(([mid, v]) =>
          h(
            'div',
            { class: 'row' },
            h('span', {}, `${v.name || mid}${v.official ? '' : ' (仅本地)'}`),
            h('button', { class: 'btn ghost', onclick: async () => (await unblock(mid), render(), onFeedChange()) }, '取消'),
          ),
        ),
      ),
    ]
  }

  function render() {
    const cfg = settings()
    const source = h(
      'select',
      {},
      SOURCES.map(([v, label]) => h('option', { value: v, selected: cfg.source === v }, label)),
    )
    source.addEventListener('change', () => (saveSettings({ source: source.value }), onFeedChange()))
    const keywords = h('textarea', { placeholder: '一行一个, 标题或 UP 名包含就不推' }, cfg.keywords.join('\n'))
    keywords.addEventListener('change', () => {
      saveSettings({
        keywords: keywords.value
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean),
      })
      onFeedChange()
    })
    const counts = `${Object.keys(read('history', {})).length} 条观看记录 · ${Object.keys(read('dislikes', {})).length} 条不感兴趣`
    panel.replaceChildren(
      h(
        'div',
        { class: 'row' },
        h('strong', {}, '设置'),
        h('button', { class: 'btn ghost icon-btn', 'aria-label': '关闭', onclick: close }, icon('x')),
      ),
      h('h2', {}, '推荐源'),
      h('label', { class: 'row' }, h('span', {}, '来源'), source),
      h('p', { class: 'hint' }, '默认网页推荐 (首页同款, 用页面自己的登录 cookie, 不感兴趣与不想看此 UP 直接回给 B 站); App 推荐可选'),
      ...authSection(),
      h('h2', {}, '过滤与补位'),
      ...cfgField('每批至少', 'minBatch', '过滤后不够就继续拉, 还不够就用软规则 (看过, 反复推过, 时长) 淘汰的补上'),
      ...cfgField('隐藏看过的', 'hideWatched', '包括手机上看过的 (同步官方历史)', 'checkbox'),
      ...cfgField('看过多少天内的算看过', 'watchedDays'),
      ...cfgField('不想看此 UP 时也拉进 B 站黑名单', 'blockToBlacklist', null, 'checkbox'),
      ...cfgField('同一条最多推几次', 'impressionCap', '0 为不限'),
      ...minutesField('最短时长 (分钟)', 'minDurationSec', '0 为不限'),
      ...minutesField('最长时长 (分钟)', 'maxDurationSec', '0 为不限'),
      h('label', { class: 'row' }, keywords),
      ...cfgField('新标签页打开', 'openInNewTab', null, 'checkbox'),
      ...cfgField('打开首页时自动展开', 'autoOpen', null, 'checkbox'),
      h('h2', {}, '防沉迷'),
      h('p', { class: 'hint' }, usageText()),
      h(
        'p',
        { class: 'hint' },
        pendingGuard()
          ? `放宽的设置 ${pendingGuard().from} 04:00 起生效; 收紧的立刻生效`
          : '收紧立刻生效, 放宽 (加时长, 关掉) 要到明天 04:00 才生效',
      ),
      ...guardField('开启', 'enabled', null, 'checkbox'),
      ...guardField('每天上限 (分钟)', 'dailyMin'),
      ...guardField('连续上限 (分钟)', 'sessionMin'),
      ...guardField('休息多久 (分钟)', 'breakMin', '离开这么久才算一次新的连续使用'),
      ...guardField('提前提醒 (分钟)', 'warnMin'),
      ...guardField('每次延时 (分钟)', 'snoozeMin'),
      ...guardField('每天可延时次数', 'snoozesPerDay'),
      h('h2', {}, '黑名单'),
      ...blockSection(),
      h('h2', {}, '记录'),
      h('p', { class: 'hint' }, counts),
      h('button', { class: 'btn ghost danger', onclick: () => (write('dislikes', {}), render(), onFeedChange()) }, '清空不感兴趣记录'),
    )
  }

  function open() {
    render()
    panel.hidden = false
    panel.querySelector('button')?.focus()
  }

  function close() {
    panel.hidden = true
  }

  return { open, close }
}
