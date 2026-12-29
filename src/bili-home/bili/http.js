// JSON requests: GM_xmlhttpRequest for app and passport hosts, the page's own fetch for api.bilibili.com

export class BiliError extends Error {
  constructor(code, message) {
    super(`${message} (${code})`)
    this.code = code
  }
}

function unwrap(json) {
  if (!json || typeof json !== 'object') throw new BiliError(-1, '返回不是 JSON')
  if (json.code !== 0) throw new BiliError(json.code, json.message || json.msg || '请求失败')
  return json.data
}

export function gmJson({ method = 'GET', url, form, headers = {}, anonymous = false, timeout = 15000 }) {
  return new Promise((resolve, reject) => {
    GM_xmlhttpRequest({
      method,
      url,
      data: form ? form.toString() : undefined,
      headers: form ? { 'Content-Type': 'application/x-www-form-urlencoded', ...headers } : headers,
      anonymous,
      timeout,
      responseType: 'json',
      onload: (res) => {
        let json = res.response
        if (typeof json === 'string' || !json) {
          try {
            json = JSON.parse(res.responseText)
          } catch {
            json = null
          }
        }
        try {
          resolve(unwrap(json))
        } catch (err) {
          reject(err)
        }
      },
      onerror: () => reject(new BiliError(-1, '网络错误')),
      ontimeout: () => reject(new BiliError(-1, '请求超时')),
    })
  })
}

// The page's fetch sends the same cookies, Origin and Referer as Bilibili's own requests; the sandbox fetch in Firefox does not
function pageFetch(url, init) {
  const page = typeof unsafeWindow === 'object' && unsafeWindow ? unsafeWindow : window
  const opts = { credentials: 'include', ...init }
  if (opts.body instanceof URLSearchParams) {
    opts.headers = { 'Content-Type': 'application/x-www-form-urlencoded', ...opts.headers }
    opts.body = opts.body.toString()
  }
  return page.fetch(url, typeof cloneInto === 'function' ? cloneInto(opts, page) : opts)
}

export async function webRaw(url, init = {}) {
  const res = await pageFetch(url, init)
  try {
    return JSON.parse(await res.text())
  } catch {
    return null
  }
}

export async function webJson(url, init = {}) {
  return unwrap(await webRaw(url, init))
}

export function cookie(name) {
  const hit = document.cookie.split('; ').find((p) => p.startsWith(`${name}=`))
  return hit ? decodeURIComponent(hit.slice(name.length + 1)) : ''
}

export function webMid() {
  return cookie('DedeUserID')
}

export function csrf() {
  return cookie('bili_jct')
}
