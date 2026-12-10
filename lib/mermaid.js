/**
 * Local Mermaid rendering.
 *
 * The public kroki.io mermaid backend regularly fails or takes >30s, which
 * left `[mermaid]` blocks as blank space in the preview. Mermaid is the one
 * Kroki type we can render ourselves, so those blocks are rendered by the
 * bundled `mermaid` package inside headless Chromium (the same mechanism as
 * draw.io), and Kroki is only used when local rendering is unavailable or the
 * diagram is invalid.
 */
import { createHash } from 'node:crypto'
import { mkdtemp, writeFile, copyFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { createRequire } from 'node:module'
import { resolveChromium, runChromium } from './chromium.js'

const require = createRequire(import.meta.url)
const cache = new Map()
const CACHE_LIMIT = 128

let workspace = null
let renderChain = Promise.resolve()

const PAGE_HTML = `<!doctype html>
<html><head><meta charset="utf-8">
<style>html,body{margin:0;padding:0;background:#fff} #out{display:none}</style>
<script src="mermaid.min.js"></script>
<script src="spec.js"></script>
</head><body>
<pre id="out"></pre>
<script>
(function () {
  var spec = window.__SPEC__ || [];
  function finish(list) { document.getElementById('out').textContent = JSON.stringify(list); }
  function boot() {
    if (typeof mermaid === 'undefined') return setTimeout(boot, 100);
    var KNOWN_THEMES = { default: 1, forest: 1, dark: 1, neutral: 1, base: 1 };
    var out = [];
    var index = 0;
    function next() {
      if (index >= spec.length) { finish(out); return; }
      var current = index++;
      var item = spec[current] || {};
      var source = typeof item === 'string' ? item : (item.source || '');
      var theme = typeof item === 'string' ? '' : (item.theme || '');
      var done = false;
      try {
        mermaid.initialize({ startOnLoad: false, securityLevel: 'loose', theme: KNOWN_THEMES[theme] ? theme : 'default' });
        var result = mermaid.render('adstudio-mmd-' + current, source);
        Promise.resolve(result).then(function (value) {
          out[current] = { svg: value && value.svg ? value.svg : '' };
          next();
        }).catch(function (error) {
          out[current] = { error: String((error && error.message) || error) };
          next();
        });
        done = true;
      } catch (error) {
        out[current] = { error: String((error && error.message) || error) };
        next();
        done = true;
      }
      if (!done) next();
    }
    next();
  }
  boot();
})();
</script>
</body></html>`

function hashOf(text) {
  return createHash('sha1').update(text).digest('hex')
}

function decodeEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0*39;/g, "'")
    .replace(/&#x0*27;/gi, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
}

function mermaidPackageDir() {
  return dirname(require.resolve('mermaid/package.json'))
}

async function ensureWorkspace() {
  if (workspace) return workspace
  const dir = await mkdtemp(join(tmpdir(), 'adstudio-mermaid-'))
  await copyFile(join(mermaidPackageDir(), 'dist', 'mermaid.min.js'), join(dir, 'mermaid.min.js'))
  await writeFile(join(dir, 'index.html'), PAGE_HTML)
  workspace = dir
  return dir
}

/**
 * Mermaid emits `<svg width="100%" style="max-width: 420px">`; strip the fluid
 * width so the caller can size it from the viewBox like every other diagram.
 */
export function normalizeMermaidSvg(svg) {
  if (!svg) return ''
  return svg
    .replace(/<svg\b([^>]*?)\swidth="100%"/i, '<svg$1')
    .replace(/<svg\b([^>]*)>/i, (tag, attrs) => {
      const cleaned = attrs.replace(/\s*style="([^"]*)"/i, (whole, style) => {
        const rest = style.replace(/(?:^|;)\s*max-width\s*:[^;]*/i, '').replace(/^[;\s]+|[;\s]+$/g, '')
        return rest ? ` style="${rest}"` : ''
      })
      return `<svg${cleaned}>`
    })
}

/**
 * Render a batch of Mermaid sources to SVG markup.
 * @param {string[]} sources
 * @returns {Promise<Array<{ svg?: string, error?: string }>>}
 */
export async function renderMermaidBatch(entries) {
  if (entries.length === 0) return []
  const items = entries.map((entry) => (typeof entry === 'string' ? { source: entry, theme: '' } : { source: String(entry.source || ''), theme: String(entry.theme || '') }))
  const results = new Array(items.length)
  const pending = []
  const seen = new Map()
  items.forEach((item, index) => {
    const key = hashOf(item.theme + '\u0000' + item.source)
    const cached = cache.get(key) ?? seen.get(key)
    if (cached) {
      results[index] = cached
      return
    }
    if (!seen.has(key)) seen.set(key, null)
    pending.push({ key, source: item.source, theme: item.theme, index })
  })
  if (pending.length === 0) return results

  const run = async () => {
    const bin = resolveChromium()
    if (!bin) throw new Error('Chromium 未找到：无法本地渲染 mermaid。请安装 chromium 或设置 DSH_CHROMIUM。')
    const dir = await ensureWorkspace()
    await writeFile(join(dir, 'spec.js'), `window.__SPEC__ = ${JSON.stringify(pending.map((entry) => ({ source: entry.source, theme: entry.theme })))};\n`)
    let parsed = null
    let lastError = ''
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const result = await runChromium(bin, ['--virtual-time-budget=20000', '--dump-dom', `file://${join(dir, 'index.html')}`], { timeout: 60_000 })
      const match = /<pre id="out"[^>]*>([\s\S]*?)<\/pre>/i.exec(result.stdout)
      if (!match) {
        lastError = `mermaid 页面没有返回结果${result.stderr ? `：${result.stderr.split('\n')[0]}` : ''}`
        continue
      }
      const text = decodeEntities(match[1]).trim()
      if (text === '') {
        lastError = 'mermaid 页面尚未渲染完成'
        continue
      }
      try {
        parsed = JSON.parse(text)
        break
      } catch {
        lastError = 'mermaid 输出不是有效 JSON'
      }
    }
    if (!parsed) throw new Error(lastError || 'mermaid 渲染失败')
    pending.forEach((entry, position) => {
      const item = parsed[position]
      const svg = item && item.svg ? normalizeMermaidSvg(item.svg) : ''
      const value = svg ? { svg } : { error: String((item && item.error) || 'mermaid 未生成 SVG') }
      results[entry.index] = value
      if (value.svg) {
        cache.set(entry.key, value)
        if (cache.size > CACHE_LIMIT) cache.delete(cache.keys().next().value)
      }
    })
    return results
  }

  const queued = renderChain.then(run, run)
  renderChain = queued.catch(() => {})
  await queued
  return results
}

export const mermaidVersion = (() => {
  try {
    return JSON.parse(require('fs').readFileSync(join(mermaidPackageDir(), 'package.json'), 'utf8')).version
  } catch {
    return 'unknown'
  }
})()
