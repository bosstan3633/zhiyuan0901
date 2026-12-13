/**
 * V5.2.1：链接正文深度抓取——资源卡 AI 赋能的「真源之眼」。
 *
 * 策略升级（按信息密度由高到低）：
 * 1. GitHub 仓库链接：优先拉取 raw README.md，完整无 HTML 噪音。
 * 2. 标准直连 fetch：提取 <title> + meta/og 摘要 + 主体正文（上限 4500 字）。
 * 3. JS 渲染页 / 正文过短（< 160 字）自动回退公开阅读器（r.jina.ai，短超时 6s），失败则保留本地元信息，永不阻塞。
 * 4. 会话级 Map 缓存去重，提供 clearLinkCache() 供设置页清理。
 */

export interface LinkText { text: string; note?: string; source?: 'github-readme' | 'direct' | 'reader' | 'meta' }

const MAX_CHARS = 4500
const FETCH_TIMEOUT_MS = 12000
const READER_TIMEOUT_MS = 6500
const cache = new Map<string, LinkText>()

export function clearLinkCache(): number {
  const n = cache.size
  cache.clear()
  return n
}

export function linkFetchable(url?: string): boolean {
  return !!url && /^https?:\/\//i.test(url.trim())
}

export async function fetchLinkText(url: string): Promise<LinkText> {
  const cleanUrl = (url || '').trim()
  if (!linkFetchable(cleanUrl)) return { text: '', note: '仅支持 http(s) 链接读取' }
  const hit = cache.get(cleanUrl)
  if (hit) return hit
  const out = await grab(cleanUrl)
  cache.set(cleanUrl, out)
  return out
}

async function fetchWithTimeout(url: string, timeoutMs: number, accept = 'text/html,application/xhtml+xml,text/plain;q=0.9,*/*;q=0.8'): Promise<Response> {
  const ctrl = new AbortController()
  const timer = setTimeout(() => ctrl.abort(), timeoutMs)
  try {
    return await fetch(url, {
      signal: ctrl.signal,
      credentials: 'omit',
      redirect: 'follow',
      headers: { Accept: accept },
    })
  } finally {
    clearTimeout(timer)
  }
}

/** GitHub 仓库链接直接读取原始 README.md */
async function tryFetchGithubReadme(url: string): Promise<LinkText | null> {
  const m = url.match(/^https?:\/\/github\.com\/([^/\s#?]+)\/([^/\s#?]+)(?:\/?(?:[?#].*)?)$/i)
  if (!m) return null
  const owner = m[1]
  const repo = m[2].replace(/\.git$/i, '')
  const candidates = [
    `https://raw.githubusercontent.com/${owner}/${repo}/HEAD/README.md`,
    `https://raw.githubusercontent.com/${owner}/${repo}/main/README.md`,
    `https://raw.githubusercontent.com/${owner}/${repo}/master/README.md`,
  ]
  for (const rawUrl of candidates) {
    try {
      const res = await fetchWithTimeout(rawUrl, 6000, 'text/plain,text/markdown,*/*')
      if (!res.ok) continue
      const md = (await res.text()).trim()
      if (md.length >= 60) {
        const cleaned = md
          .replace(/<!--[\s\S]*?-->/g, '')
          .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
          .replace(/\n{3,}/g, '\n\n')
          .trim()
        return cleaned.length > MAX_CHARS
          ? { text: cleaned.slice(0, MAX_CHARS), note: `GitHub README（已截取前 ${MAX_CHARS} 字）`, source: 'github-readme' }
          : { text: cleaned, note: 'GitHub README 全文', source: 'github-readme' }
      }
    } catch {
      // 尝试下一个分支
    }
  }
  return null
}

/** 针对纯 JS 渲染页面回退公开 Markdown 阅读器（失败静默返回 null） */
async function tryFetchViaReader(url: string): Promise<LinkText | null> {
  try {
    const res = await fetchWithTimeout(`https://r.jina.ai/${url}`, READER_TIMEOUT_MS, 'text/plain,text/markdown')
    if (!res.ok) return null
    const raw = (await res.text()).slice(0, 200_000).trim()
    if (!raw || raw.length < 100) return null
    const cleaned = raw
      .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim()
    return cleaned.length > MAX_CHARS
      ? { text: cleaned.slice(0, MAX_CHARS), note: `渲染正文已截取前 ${MAX_CHARS} 字`, source: 'reader' }
      : { text: cleaned, note: '渲染正文可读', source: 'reader' }
  } catch {
    return null
  }
}

async function grab(url: string): Promise<LinkText> {
  // 1. GitHub 仓库优先直读 README
  const gh = await tryFetchGithubReadme(url)
  if (gh) return gh

  let directText = ''
  let metaHeader = ''
  let directErr = ''

  // 2. 标准直连抓取
  try {
    const res = await fetchWithTimeout(url, FETCH_TIMEOUT_MS)
    if (!res.ok) {
      directErr = `HTTP ${res.status}`
    } else {
      const ct = (res.headers.get('content-type') || '').toLowerCase()
      if (/pdf|image|video|audio|octet/.test(ct)) {
        return { text: '', note: `该链接是 ${ct.split(';')[0]}，暂不读取正文` }
      }
      const body = (await res.text()).slice(0, 1_000_000)
      if (/^\s*<(!doctype|html|\w+)/i.test(body)) {
        const extracted = extractHtmlContent(body)
        metaHeader = extracted.meta
        directText = extracted.body
      } else {
        directText = body
      }
      directText = directText.replace(/\s*\n\s*/g, '\n').replace(/[ \t]{2,}/g, ' ').trim()
    }
  } catch (e) {
    directErr = (e as Error)?.name === 'AbortError' ? '直连超时' : ((e as Error).message || String(e))
  }

  // 若直连已拿到充实正文（>= 240 字），直接返回
  if (directText.length >= 240) {
    const combined = metaHeader ? `${metaHeader}\n\n${directText}` : directText
    return combined.length > MAX_CHARS
      ? { text: combined.slice(0, MAX_CHARS), note: `正文已截取前 ${MAX_CHARS} 字（原 ${combined.length} 字）`, source: 'direct' }
      : { text: combined, source: 'direct' }
  }

  // 3. 直连正文不足或失败（常见于 SPA / X / 飞书 / 公众号等），尝试渲染阅读器回退
  const viaReader = await tryFetchViaReader(url)
  if (viaReader && viaReader.text.length > directText.length) {
    return viaReader
  }

  // 4. 兜底返回已有元信息与残余正文
  const fallback = [metaHeader, directText].filter(Boolean).join('\n\n').trim()
  if (fallback) {
    return {
      text: fallback.slice(0, MAX_CHARS),
      note: directText.length ? '仅读取到部分页面摘要' : '仅读取到页面元信息（页面可能依赖登录或动态渲染）',
      source: 'meta',
    }
  }
  return { text: '', note: directErr ? `抓取失败：${directErr}` : '正文为空（可能是登录墙或纯 JS 渲染页）' }
}

/** 同时提取页面标题/OG/Meta 摘要与主体正文 */
function extractHtmlContent(html: string): { meta: string; body: string } {
  try {
    const doc = new DOMParser().parseFromString(html, 'text/html')
    const title = (doc.querySelector('meta[property="og:title"]')?.getAttribute('content')
      || doc.querySelector('title')?.textContent || '').trim()
    const desc = (doc.querySelector('meta[property="og:description"]')?.getAttribute('content')
      || doc.querySelector('meta[name="description"]')?.getAttribute('content') || '').trim()
    const metaLines: string[] = []
    if (title) metaLines.push(`页面标题：${title}`)
    if (desc) metaLines.push(`页面摘要：${desc}`)

    doc.querySelectorAll('script,style,noscript,svg,nav,header,footer,iframe,form,button,aside,[aria-hidden="true"]').forEach(el => el.remove())
    const main = doc.querySelector('article,main,[role="main"],#js_content,#content,.content,.article-content,.post-content,.markdown-body,.markdown') || doc.body
    const body = (main?.textContent || '').trim()
    return { meta: metaLines.join('\n'), body }
  } catch {
    return { meta: '', body: html.replace(/<[^>]*>/g, ' ').trim() }
  }
}
