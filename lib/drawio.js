/**
 * Server-side draw.io rendering.
 *
 * Kroki has no draw.io support, so the viewer bundle shipped in `assets/` is
 * driven by a headless Chromium. The batch page is served from a private
 * temporary directory with `file://` URLs: no loopback HTTP server is needed
 * (this host's Chromium build intermittently kills its network service, which
 * aborted every http:// page load). A page embeds `spec.js` (the diagram
 * batch) and the vendored viewer, renders every diagram in one pass, and
 * reports the resulting SVGs through `<pre id="out">`, which `--dump-dom`
 * captures.
 */
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveChromium, runChromium } from './chromium.js'

/** In-memory SVG cache keyed by the XML payload. */
const cache = new Map()
const CACHE_LIMIT = 64

/** Lazily created render workspaces keyed by viewer source; each holds viewer.js, page.html and spec.js. */
const workspaces = new Map()
let renderChain = Promise.resolve()

/** Remote viewer bundle cache: url -> Promise<Buffer>. */
const viewerDownloads = new Map()

function hashOf(text) {
  return createHash('sha1').update(text).digest('hex')
}

const PAGE_HTML = `<!doctype html>
<html><head><meta charset="utf-8">
<style>html,body{margin:0;padding:0;background:#fff;color:#111}
#host{display:flex;flex-wrap:wrap;gap:12px;padding:8px}
.d{display:inline-block;padding:4px;background:#fff}
#out{display:none}
svg{max-width:100%;height:auto}
</style>
<script src="viewer.js#base"></script>
<script src="spec.js"></script>
</head>
<body>
<pre id="out"></pre>
<div id="host"></div>
<script>
(function () {
  var spec = window.__SPEC__ || [];
  var errors = [];
  var divs = [];
  function finish(list) {
    document.getElementById('out').textContent = JSON.stringify(list);
  }
  function boot() {
    if (typeof GraphViewer === 'undefined' || typeof GraphViewer.createViewerForElement !== 'function') {
      return setTimeout(boot, 120);
    }
    var host = document.getElementById('host');
    for (var i = 0; i < spec.length; i++) {
      var d = document.createElement('div');
      d.className = 'd mxgraph';
      host.appendChild(d);
      divs.push(d);
    }
    for (var j = 0; j < divs.length; j++) {
      try {
        divs[j].setAttribute('data-mxgraph', JSON.stringify({
          xml: spec[j], toolbar: '', nav: false, resize: false, 'auto-fit': true
        }));
      } catch (e) { errors[j] = String((e && e.message) || e); }
    }
    for (var k = 0; k < divs.length; k++) {
      try { GraphViewer.createViewerForElement(divs[k]); }
      catch (e) { errors[k] = String((e && e.message) || e); }
    }
    var started = Date.now();
    (function poll() {
      var complete = 0;
      for (var n = 0; n < divs.length; n++) if (divs[n].querySelector('svg')) complete++;
      if (complete === divs.length || Date.now() - started > 20000) {
        var out = [];
        for (var m = 0; m < divs.length; m++) {
          var svg = divs[m].querySelector('svg');
          out.push(svg ? { svg: svg.outerHTML } : { error: errors[m] || 'no svg rendered' });
        }
        finish(out);
      } else setTimeout(poll, 200);
    })();
  }
  boot();
})();
</script>
</body></html>`

/** Decode the small entity set that textContent serialisation can produce. */
function decodeEntities(text) {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/**
 * Resolve a configured draw.io server to its viewer bundle URL.
 *
 * Follows the wiki.js convention: users point the plugin at a self-hosted
 * draw.io / diagrams.net deployment (https://embed.diagrams.net is the public
 * one). The rendering entry point there is the static viewer bundle; an
 * explicit `.../js/viewer-static.min.js` URL is accepted as-is.
 *
 * @param {string} server - configured server URL ('' or 'bundled' keeps the
 *   shipped viewer so no network is needed).
 * @returns {string | null} viewer bundle URL, or null for the bundled copy.
 */
export function viewerUrlOf(server) {
  const value = typeof server === 'string' ? server.trim() : ''
  if (value === '' || value === 'bundled') return null
  const base = value.replace(/\/+$/, '')
  if (/viewer-static(\.min)?\.js$/i.test(base)) return base
  if (/\/js\/viewer[^/]*\.js$/i.test(base)) return base
  return `${base}/js/viewer-static.min.js`
}

async function downloadViewer(url) {
  let pending = viewerDownloads.get(url)
  if (!pending) {
    pending = (async () => {
      const controller = new AbortController()
      const timer = setTimeout(() => controller.abort(), 30_000)
      try {
        const response = await fetch(url, { signal: controller.signal, redirect: 'follow' })
        if (!response.ok) throw new Error(`HTTP ${response.status}`)
        const buffer = Buffer.from(await response.arrayBuffer())
        if (buffer.length < 100_000) throw new Error(`内容过小（${buffer.length} 字节），可能不是 draw.io viewer`)
        return buffer
      } finally {
        clearTimeout(timer)
      }
    })()
    pending.catch(() => viewerDownloads.delete(url))
    viewerDownloads.set(url, pending)
  }
  return pending
}

/**
 * Create (once per viewer source) the temporary render workspace with the
 * viewer bundle and the static batch page.
 * @param {string} assetsDir - plugin `assets/` directory (bundled viewer).
 * @param {string | null} viewerUrl - remote viewer URL, or null for bundled.
 * @returns {Promise<{ dir: string, pageUrl: string }>}
 */
async function ensureWorkspace(assetsDir, viewerUrl) {
  const key = viewerUrl ?? 'bundled'
  let pending = workspaces.get(key)
  if (!pending) {
    pending = (async () => {
      let viewer
      if (viewerUrl) {
        try {
          viewer = await downloadViewer(viewerUrl)
        } catch (error) {
          throw new Error(`无法从 draw.io 服务器加载 viewer（${viewerUrl}）：${String(error?.message ?? error)}。请检查地址与网络，或在设置里改回“使用内置 viewer”。`)
        }
      } else {
        viewer = await readFile(join(assetsDir, 'viewer-static.min.js'))
      }
      const dir = await mkdtemp(join(tmpdir(), 'adstudio-drawio-'))
      await writeFile(join(dir, 'viewer.js'), viewer)
      await writeFile(join(dir, 'page.html'), PAGE_HTML)
      await writeFile(join(dir, 'spec.js'), 'window.__SPEC__ = [];\n')
      return { dir, pageUrl: `file://${join(dir, 'page.html')}` }
    })()
    pending.catch(() => workspaces.delete(key))
    workspaces.set(key, pending)
  }
  return pending
}

/** Stop the renderer and delete its temporary workspace (plugin disposal / tests). */
export async function closeDrawio() {
  const current = [...workspaces.values()]
  workspaces.clear()
  viewerDownloads.clear()
  renderChain = Promise.resolve()
  for (const pending of current) {
    try {
      const { dir } = await pending
      await rm(dir, { recursive: true, force: true })
    } catch {
      /* already gone */
    }
  }
}

function chromiumRenderer() {
  const bin = resolveChromium()
  if (!bin) throw new Error('Chromium 未找到：无法渲染 draw.io 图。请安装 chromium 或设置 DSH_CHROMIUM。')
  return bin
}

/**
 * Render one batch of draw.io XML documents to inline SVG.
 * @param {string[]} xmls - mxGraphModel / mxfile payloads.
 * @param {{ assetsDir: string, cacheDir?: string, drawioUrl?: string }} options - plugin
 *   directories and the configured draw.io server ('' / 'bundled' = shipped viewer).
 * @returns {Promise<Array<{ svg?: string, error?: string }>>} one result per input.
 */
export async function renderDrawioBatch(xmls, options) {
  if (xmls.length === 0) return []
  const { assetsDir } = options
  const viewerUrl = viewerUrlOf(options.drawioUrl)
  const results = new Array(xmls.length)
  const pending = []
  const seen = new Map()
  xmls.forEach((xml, index) => {
    const key = hashOf(xml)
    const cached = cache.get(key) ?? seen.get(key)
    if (cached) {
      results[index] = cached
      return
    }
    if (!seen.has(key)) seen.set(key, null)
    pending.push({ key, xml, index })
  })
  if (pending.length === 0) return results

  const run = async () => {
    const bin = chromiumRenderer()
    const { dir, pageUrl } = await ensureWorkspace(assetsDir, viewerUrl)
    await writeFile(join(dir, 'spec.js'), `window.__SPEC__ = ${JSON.stringify(pending.map((entry) => entry.xml))};\n`)
    let parsed
    let lastError = ''
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const runResult = await runChromium(bin, ['--virtual-time-budget=30000', '--dump-dom', pageUrl], { timeout: 90_000 })
      const match = /<pre id="out"[^>]*>([\s\S]*?)<\/pre>/i.exec(runResult.stdout)
      if (!match) {
        lastError = `页面没有返回结果${runResult.stderr ? `：${runResult.stderr.split('\n')[0]}` : ''}`
        await new Promise((done) => setTimeout(done, 600))
        continue
      }
      const text = decodeEntities(match[1]).trim()
      if (text === '') {
        lastError = 'draw.io 页面尚未渲染完成'
        await new Promise((done) => setTimeout(done, 600))
        continue
      }
      try {
        parsed = JSON.parse(text)
        break
      } catch {
        lastError = 'draw.io 输出不是有效 JSON'
        await new Promise((done) => setTimeout(done, 600))
      }
    }
    if (!parsed) throw new Error(lastError || 'draw.io 渲染失败')
    pending.forEach((entry, position) => {
      const item = parsed[position]
      const value = item?.svg
        ? { svg: item.svg }
        : { error: String(item?.error ?? 'draw.io 未生成 SVG') }
      results[entry.index] = value
      if (!value.error) {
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
