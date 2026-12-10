/**
 * AsciiDoc rendering pipeline.
 *
 * Order of operations per render:
 *   1. draw.io blocks/macros are replaced by raw-HTML slots (`++++` pass
 *      blocks) whose SVG payloads are produced by the headless viewer.
 *   2. Asciidoctor converts with the Kroki extension enabled, so `[mermaid]`,
 *      `[plantuml]`, `[graphviz]`, ... render through the configured server.
 *   3. The standalone HTML is made self-contained: Asciidoctor's stylesheet is
 *      inlined (with a CJK-safe font stack), Kroki and local images become data
 *      URIs, and the Asciidoctor footer is dropped.
 */
import { createRequire } from 'node:module'
import { dirname, join, extname, resolve as resolvePath } from 'node:path'
import { readFile } from 'node:fs/promises'
import { readFileSync } from 'node:fs'
import { inflateRawSync, inflateSync } from 'node:zlib'
import { renderDrawioBatch } from './drawio.js'
import { mermaidVersion, renderMermaidBatch } from './mermaid.js'

const require = createRequire(import.meta.url)
const asciidoctor = require('@asciidoctor/core')
const kroki = require('asciidoctor-kroki')

const coreEntry = require.resolve('@asciidoctor/core')
const coreDataDir = join(dirname(coreEntry), '..', '..', 'data')
const DEFAULT_CSS = await readFile(join(coreDataDir, 'asciidoctor-default.css'), 'utf8')

/** One kroki extension registry is enough: the extension holds no per-document state. */
const registry = asciidoctor.Extensions.create()
kroki.register(registry)

const HTML_CACHE = new Map()
const HTML_CACHE_LIMIT = 8
const IMAGE_CACHE = new Map()
const IMAGE_CACHE_LIMIT = 256
const MAX_IMAGE_BYTES = 8 * 1024 * 1024

/**
 * Kroki 的 blockdiag / seqdiag / d2 / pikchr 等 SVG 只有 viewBox、没有 width/height。
 * `<img>` 里这种 SVG 没有固有尺寸，浏览器会把整张图拉满容器宽度：d2 的 64x150 会被
 * 撑成约 904x2100。这里按 viewBox 补上像素宽高；0x0 的图（vega/vega-lite 常见）则
 * 换成可见的占位提示，避免只剩一块空白。
 */
const EMPTY_DIAGRAM_SVG = [
  '<svg xmlns="http://www.w3.org/2000/svg" width="560" height="76">',
  '<rect x="0.5" y="0.5" width="559" height="75" rx="8" fill="#fff8e8" stroke="#d0a24a"/>',
  '<text x="16" y="31" font-family="Noto Sans CJK SC, sans-serif" font-size="14" fill="#7a5a12">这张图渲染结果为空（0 × 0）。</text>',
  '<text x="16" y="55" font-family="Noto Sans CJK SC, sans-serif" font-size="13" fill="#7a5a12">常见原因：vega / vega-lite 的 JSON 没写 width 和 height。</text>',
  '</svg>',
].join('')
const EMPTY_DIAGRAM_DATA_URI = 'data:image/svg+xml;base64,' + Buffer.from(EMPTY_DIAGRAM_SVG).toString('base64')

function svgPixelLength(value) {
  const match = /^\s*([0-9.]+)\s*(px|pt|in|cm|mm)?\s*$/i.exec(value || '')
  if (!match) return NaN
  const factors = { px: 1, pt: 96 / 72, in: 96, cm: 96 / 2.54, mm: 96 / 25.4 }
  return Number(match[1]) * factors[match[2] || 'px']
}

function svgAttributes(svgText) {
  const open = /<svg\b[^>]*>/i.exec(svgText)
  if (!open) return null
  const tag = open[0]
  const attr = (name) => {
    const found = new RegExp('\\b' + name + '="([^"]*)"', 'i').exec(tag)
    return found ? found[1] : ''
  }
  const viewBox = attr('viewBox').trim().split(/[\s,]+/).map(Number)
  return {
    tag,
    width: svgPixelLength(attr('width')),
    height: svgPixelLength(attr('height')),
    viewWidth: viewBox.length === 4 ? viewBox[2] : NaN,
    viewHeight: viewBox.length === 4 ? viewBox[3] : NaN,
  }
}

const AUTO_SCALE_MIN_WIDTH = 520
const AUTO_SCALE_MAX_FACTOR = 2.5
const AUTO_SCALE_MAX_HEIGHT = 900

/**
 * 小图放大：PlantUML / graphviz 的自然尺寸常常只有一两百像素，在 900px 宽的内容栏里
 * 显得像缩略图。这里对窄图按比例放大（最多 2.5 倍、最高 900px），正常尺寸的图不动。
 * 用户显式写了 `[plantuml,width=600]` 时以用户为准（img 已有 width 属性则不覆盖）。
 */
function autoScaledWidth(width, height) {
  if (!(width > 0) || !(height > 0)) return 0
  if (width >= AUTO_SCALE_MIN_WIDTH) return 0
  const targetWidth = Math.min(AUTO_SCALE_MIN_WIDTH, width * AUTO_SCALE_MAX_FACTOR)
  const factor = Math.min(targetWidth / width, AUTO_SCALE_MAX_HEIGHT / height, AUTO_SCALE_MAX_FACTOR)
  if (!(factor > 1.15)) return 0
  return Math.round(width * factor)
}

function normalizeSvgDimensions(buffer) {
  const text = buffer.toString('utf8')
  const info = svgAttributes(text)
  if (!info) return { buffer }
  if ((Number.isFinite(info.viewWidth) && info.viewWidth <= 0) || (Number.isFinite(info.viewHeight) && info.viewHeight <= 0)) {
    return { buffer, empty: true }
  }
  const width = info.width > 0 ? info.width : info.viewWidth
  const height = info.height > 0 ? info.height : info.viewHeight
  if (!(width > 0) || !(height > 0)) return { buffer }
  let tag = info.tag
  if (!(info.width > 0)) tag = tag.replace(/^<svg\b/i, `<svg width="${Math.round(width)}"`)
  if (!(info.height > 0)) tag = tag.replace(/^<svg\b/i, `<svg height="${Math.round(height)}"`)
  if (tag === info.tag) return { buffer, width, height }
  return { buffer: Buffer.from(text.replace(info.tag, tag)), width, height }
}

const MIME_BY_EXT = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.avif': 'image/avif',
}

const DRAWIO_TOKEN = 'ADR-STUDIO-DRAWIO-SLOT-'
const DRAWIO_DIV = /<div class="drawio"[^>]*data-slot="(\d+)"[^>]*>.*?<\/div>/g

const EXTRA_CSS = `
:root { color-scheme: light; }
html, body { background: #ffffff; }
body {
  margin: 0;
  padding: 0;
  color: #262626;
  font-family: "Noto Serif", "Noto Serif CJK SC", "Source Han Serif SC", "Songti SC", "STSong", "SimSun", serif;
  font-size: 16px;
  line-height: 1.75;
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
}
#header, #content, #footer { max-width: 960px; margin-left: auto; margin-right: auto; padding-left: 28px; padding-right: 28px; }
#header { padding-top: 34px; }
#content { padding-bottom: 48px; }
h1, h2, h3, h4, h5, h6, #toctitle, .title, .sectionbody > .title {
  font-family: "Noto Sans", "Noto Sans CJK SC", "Source Han Sans SC", "PingFang SC", "Microsoft YaHei", "WenQuanYi Micro Hei", sans-serif;
  font-weight: 600;
  letter-spacing: -0.008em;
  color: #1a1a1a;
}
h1 { font-size: 1.95em; line-height: 1.3; }
h2 { font-size: 1.5em; margin-top: 1.9em; }
h3 { font-size: 1.22em; }
p, ul, ol, dl, table, .paragraph { line-height: 1.8; }
a { color: #1667a8; }
a:hover { color: #0f4c7e; }
code, kbd, pre, samp {
  font-family: "JetBrains Mono", "Noto Sans Mono", "Noto Sans Mono CJK SC", "Sarasa Mono SC", "Cascadia Code", Consolas, "Liberation Mono", monospace;
  font-size: 0.86em;
}
.listingblock pre, pre.highlight, .literalblock pre {
  border-radius: 8px;
  padding: 14px 16px;
  background: #f6f8fa;
  border: 1px solid #e6e9ed;
  line-height: 1.6;
  overflow-x: auto;
}
.admonitionblock td.content { font-family: inherit; }
img, svg { max-width: 100%; }
.imageblock img, .imageblock svg { height: auto; }
.imageblock .title, .listingblock .title, .tableblock .title { font-family: inherit; color: #6a737d; font-size: 0.86em; }
table.tableblock { border-collapse: collapse; }
table.tableblock th, table.tableblock td { border: 1px solid #dfe3e8; padding: 7px 12px; }
table.tableblock thead th { background: #f3f5f7; }
.quoteblock blockquote { border-left: 4px solid #dfe3e8; color: #444; font-family: inherit; }
.drawio { margin: 1.5em 0; text-align: center; overflow-x: auto; }
.drawio svg { display: inline-block; width: 100% !important; height: auto !important; min-width: 0 !important; min-height: 0 !important; max-width: 100%; }
.kroki img, .imageblock.kroki img { max-width: 100%; height: auto; }
.kroki-error {
  border: 1px dashed #cc6b5a; background: #fff4f2; color: #8a2f22;
  border-radius: 8px; padding: 10px 14px; font-size: 0.9em; text-align: left;
  white-space: pre-wrap; word-break: break-word; line-height: 1.6;
}
.kroki-error strong { display: block; margin-bottom: 4px; }
.drawio-error {
  border: 1px dashed #d0a24a; background: #fff8e8; color: #7a5a12;
  border-radius: 8px; padding: 10px 14px; font-size: 0.9em; text-align: left;
  white-space: pre-wrap; word-break: break-word;
}
#toc ul { line-height: 1.6; }
#toc a { color: #4a5057; }
@media print {
  body { font-size: 10.8pt; line-height: 1.65; }
  #header { padding-top: 0; }
  h1, h2, h3, h4 { break-after: avoid; }
  .imageblock, .drawio, .listingblock, table.tableblock { break-inside: avoid; }
  a { color: #1f5f8b; text-decoration: none; }
  pre, .listingblock pre { white-space: pre-wrap; word-wrap: break-word; }
}
@page { margin: 16mm 15mm; }
`

function stripNul(text) {
  return text.replace(/\u0000/g, '')
}

/** Decode a compressed draw.io file payload when possible. */
function decodeDrawioFile(text) {
  if (/<mxGraphModel[\s>]|<mxfile[\s>]/i.test(text)) return text
  const match = /<diagram[^>]*>([\s\S]*?)<\/diagram>/i.exec(text)
  if (!match) return text
  const payload = match[1].trim()
  if (payload === '') return text
  try {
    const inflated = inflateRawSync(Buffer.from(payload, 'base64')).toString('utf8')
    return decodeURIComponent(inflated)
  } catch {
    try {
      return decodeURIComponent(payload)
    } catch {
      return text
    }
  }
}

function parseWidth(attrs) {
  const match = /(?:^|,|\s)width\s*=\s*"?(\d+)/.exec(attrs)
  if (!match) return null
  const value = Number(match[1])
  return Number.isFinite(value) && value > 40 && value < 4000 ? value : null
}

/**
 * Replace `[drawio]` blocks, `drawio::file[]` and `image::file.drawio[]` with
 * HTML slots and render every collected diagram in one headless batch.
 * @param {string} source - AsciiDoc source.
 * @param {{ root?: string, warnings: string[], assetsDir: string, cacheDir: string }} options
 * @returns {Promise<{ source: string, slots: Map<string, { div: string, html: string }> }>}
 */
async function collectDrawio(source, options) {
  const { root, warnings, assetsDir, cacheDir, drawioUrl } = options
  const lines = source.split('\n')
  const output = []
  const jobs = []
  const slotMap = new Map()
  let slot = 0

  const pushSlot = (xml, attrs) => {
    const width = parseWidth(attrs)
    const style = width ? ` style="max-width:${width}px;margin-left:auto;margin-right:auto"` : ''
    const token = `${DRAWIO_TOKEN}${slot}`
    const div = `<div class="drawio" data-slot="${slot}"${style}>${token}</div>`
    slotMap.set(token, { div, html: div })
    const body = div
    if (output.length > 0 && output[output.length - 1].trim() !== '') output.push('')
    output.push('++++')
    output.push(body)
    output.push('++++')
    output.push('')
    jobs.push({ xml, slot })
    slot += 1
  }

  const readTarget = async (target) => {
    const path = resolvePath(root ?? process.cwd(), target)
    const text = await readFile(path, 'utf8')
    return decodeDrawioFile(stripNul(text))
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index]
    const styleOffset = output.length

    // [drawio] (optionally [drawio,width=800]) followed by a delimited block.
    const styleMatch = /^\[drawio(?:\s*,\s*([^\]]*))?\]\s*$/.exec(line)
    if (styleMatch && /^(-{4,}|\.{4,})$/.test((lines[index + 1] ?? '').trim())) {
      const delimiter = lines[index + 1].trim()
      const body = []
      let cursor = index + 2
      while (cursor < lines.length && lines[cursor].trim() !== delimiter) {
        body.push(lines[cursor])
        cursor += 1
      }
      if (cursor < lines.length) {
        const xml = stripNul(body.join('\n')).trim()
        if (xml !== '') {
          pushSlot(xml, styleMatch[1] ?? '')
          index = cursor
          continue
        }
      }
      output.length = styleOffset
    }

    // drawio::path/to/file.drawio[width=600]
    const macroMatch = /^drawio::([^\s\[]+)\[([^\]]*)\]\s*$/.exec(line)
    if (macroMatch) {
      try {
        pushSlot(await readTarget(macroMatch[1]), macroMatch[2] ?? '')
      } catch (error) {
        warnings.push(`无法读取 draw.io 文件 ${macroMatch[1]}：${String(error?.message ?? error)}`)
        output.push(`[WARNING]\n====\n无法读取 draw.io 文件 \`${macroMatch[1]}\`。\n====\n`)
      }
      continue
    }

    // image::path/to/file.drawio[width=600]
    const imageMatch = /^image::([^\s\[]+\.(?:drawio|dio))\[([^\]]*)\]\s*$/.exec(line)
    if (imageMatch) {
      try {
        pushSlot(await readTarget(imageMatch[1]), imageMatch[2] ?? '')
      } catch (error) {
        warnings.push(`无法读取 draw.io 文件 ${imageMatch[1]}：${String(error?.message ?? error)}`)
        output.push(`[WARNING]\n====\n无法读取 draw.io 文件 \`${imageMatch[1]}\`。\n====\n`)
      }
      continue
    }

    output.push(line)
  }

  if (jobs.length === 0) return { source: output.join('\n'), slots: slotMap }

  const rendered = await renderDrawioBatch(
    jobs.map((job) => job.xml),
    { assetsDir, cacheDir, drawioUrl },
  ).catch((error) => {
    warnings.push(`draw.io 渲染失败：${String(error?.message ?? error)}`)
    return jobs.map(() => ({ error: String(error?.message ?? error) }))
  })

  jobs.forEach((job, position) => {
    const result = rendered[position] ?? { error: '未返回结果' }
    const token = `${DRAWIO_TOKEN}${job.slot}`
    const entry = slotMap.get(token)
    if (!entry) return
    if (result.svg) {
      entry.html = entry.div.replace(token, result.svg)
    } else {
      const message = `draw.io 渲染失败：${escapeHtml(String(result.error ?? '未知错误'))}`
      warnings.push(message)
      entry.html = `<div class="drawio-error">${message}</div>`
    }
  })

  return { source: output.join('\n'), slots: slotMap }
}

function escapeHtml(text) {
  return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function cacheImage(url, dataUri) {
  IMAGE_CACHE.set(url, dataUri)
  if (IMAGE_CACHE.size > IMAGE_CACHE_LIMIT) IMAGE_CACHE.delete(IMAGE_CACHE.keys().next().value)
}

const KROKI_IMAGE_URL = /\/([a-z0-9_-]+)\/(svg|png)\/([A-Za-z0-9_\-=]+)(?:\?([^#]*))?\/?$/i

/**
 * `[mermaid]` blocks become `<img src="https://kroki.io/mermaid/svg/<payload>">`.
 * The payload is the deflated diagram source; decode it so the diagram can be
 * rendered locally when the public Kroki backend is slow or broken.
 */
function decodeKrokiMermaidSource(src) {
  const match = KROKI_IMAGE_URL.exec(src)
  if (!match || match[1].toLowerCase() !== 'mermaid' || match[2].toLowerCase() !== 'svg') return null
  try {
    const payload = Buffer.from(match[3].replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    for (const inflate of [inflateSync, inflateRawSync]) {
      try {
        const text = inflate(payload).toString('utf8').trim()
        if (text === '') continue
        const query = new URLSearchParams(match[4] || '')
        const theme = query.get('theme') || ''
        return { source: text, theme }
      } catch {
        /* try the next encoding */
      }
    }
  } catch {
    /* not a decodable payload */
  }
  return null
}

/**
 * Turn every external or workspace-relative `<img>` into a data URI so preview
 * and PDF are fully self-contained.
 * @param {string} html - converted HTML.
 * @param {{ root?: string, warnings: string[] }} options
 * @returns {Promise<string>}
 */
async function inlineImages(html, options) {
  const pattern = /<img\b[^>]*?\bsrc="([^"]+)"[^>]*>/gi
  const sources = new Set()
  let match
  while ((match = pattern.exec(html)) !== null) {
    const src = match[1]
    if (src.startsWith('data:')) continue
    sources.add(src)
  }
  if (sources.size === 0) return html
  if (sources.size > 40) options.warnings.push(`文档包含 ${sources.size} 张图片，仅内联前 40 张。`)

  const replacements = new Map()
  const failures = new Map()
  const displayWidths = new Map()
  const entries = [...sources].slice(0, 40)

  // Mermaid is rendered locally first: the public kroki.io mermaid backend
  // regularly returns 500 after ~30s, which used to leave blank diagrams.
  const localMermaid = new Map()
  const mermaidErrors = new Map()
  const mermaidSources = new Map()
  for (const src of entries) {
    if (!/^https?:\/\//i.test(src)) continue
    const decoded = decodeKrokiMermaidSource(src)
    if (decoded) mermaidSources.set(src, decoded)
  }
  if (mermaidSources.size > 0) {
    try {
      const rendered = await renderMermaidBatch([...mermaidSources.values()])
      const urls = [...mermaidSources.keys()]
      urls.forEach((src, position) => {
        const item = rendered[position]
        if (item && item.svg) {
          localMermaid.set(src, item.svg)
        } else if (item && item.error) {
          mermaidErrors.set(src, String(item.error))
          options.warnings.push(`mermaid 语法错误：${item.error}`)
        }
      })
    } catch (error) {
      options.warnings.push(`本地 mermaid 渲染不可用：${String(error?.message ?? error)}`)
    }
  }

  await Promise.all(
    entries.map(async (src) => {
      try {
        if (mermaidErrors.has(src)) throw new Error(`mermaid 语法错误：${mermaidErrors.get(src)}`)
        const localSvg = localMermaid.get(src)
        if (localSvg) {
          const normalized = normalizeSvgDimensions(Buffer.from(localSvg))
          if (normalized.empty) throw new Error('本地 mermaid 渲染结果是 0×0')
          const scaled = autoScaledWidth(normalized.width, normalized.height)
          if (scaled > 0) displayWidths.set(src, scaled)
          const dataUri = `data:image/svg+xml;base64,${normalized.buffer.toString('base64')}`
          cacheImage(src, dataUri)
          replacements.set(src, dataUri)
          return
        }
        if (/^https?:\/\//i.test(src)) {
          const cached = IMAGE_CACHE.get(src)
          if (cached) {
            replacements.set(src, cached)
            return
          }
          const response = await fetch(src, { signal: AbortSignal.timeout(25_000) })
          if (!response.ok) {
            const detail = (await response.text().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 400)
            throw new Error(`HTTP ${response.status}${detail ? '：' + detail : ''}`)
          }
          const buffer = Buffer.from(await response.arrayBuffer())
          if (buffer.byteLength > MAX_IMAGE_BYTES) throw new Error('图片过大')
          const type = (response.headers.get('content-type') ?? '').split(';')[0] || 'image/svg+xml'
          if (!/^image\//.test(type)) throw new Error(`不是图片（${type}）`)
          let payload = buffer
          let resolvedType = type
          if (/^image\/svg(\+xml)?$/i.test(type)) {
            const normalized = normalizeSvgDimensions(buffer)
            if (normalized.empty) {
              options.warnings.push('有一张 Kroki 图渲染结果是 0×0（vega / vega-lite 需要在 JSON 里写 width 和 height），已用占位提示替代。')
              payload = Buffer.from(EMPTY_DIAGRAM_SVG)
            } else {
              payload = normalized.buffer
              const scaled = autoScaledWidth(normalized.width, normalized.height)
              if (scaled > 0) displayWidths.set(src, scaled)
            }
            resolvedType = 'image/svg+xml'
          }
          const dataUri = `data:${resolvedType};base64,${payload.toString('base64')}`
          cacheImage(src, dataUri)
          replacements.set(src, dataUri)
          return
        }
        const root = options.root ?? process.cwd()
        const path = resolvePath(root, decodeURIComponent(src))
        const buffer = await readFile(path)
        if (buffer.byteLength > MAX_IMAGE_BYTES) throw new Error('图片过大')
        const type = MIME_BY_EXT[extname(path).toLowerCase()] ?? 'application/octet-stream'
        let payload = buffer
        if (type === 'image/svg+xml') {
          const normalized = normalizeSvgDimensions(buffer)
          if (!normalized.empty) payload = normalized.buffer
        }
        replacements.set(src, `data:${type};base64,${payload.toString('base64')}`)
      } catch (error) {
        const message = String(error?.message ?? error)
        const friendly = /aborted|timeout/i.test(message)
          ? '请求超时（25 秒）。图表语法有误时 Kroki 返回通常很慢，也可能是 Kroki 服务不可用；请检查图表语法或稍后重试。'
          : message
        failures.set(src, friendly)
        options.warnings.push(`图表渲染失败：${friendly}`)
      }
    }),
  )

  return html.replace(pattern, (whole, src) => {
    if (failures.has(src)) {
      return `<div class="kroki-error"><strong>图表渲染失败</strong><div>${escapeHtml(failures.get(src))}</div></div>`
    }
    const dataUri = replacements.get(src)
    if (!dataUri) return whole
    let tag = whole.replace(src, dataUri)
    const forcedWidth = displayWidths.get(src)
    if (forcedWidth > 0 && !/\bwidth\s*=/i.test(tag)) tag = tag.replace(/\s*>$/, ` width="${forcedWidth}">`)
    return tag
  })
}

/**
 * Render AsciiDoc to a self-contained standalone HTML document.
 * @param {string} source - AsciiDoc source.
 * @param {{
 *   krokiUrl: string,
 *   root?: string,
 *   assetsDir: string,
 *   cacheDir: string,
 *   drawio?: boolean,
 * }} options
 * @returns {Promise<{ html: string, warnings: string[], title: string, cached: boolean }>}
 */
export async function renderDocument(source, options) {
  const input = stripNul(String(source ?? ''))
  const krokiUrl = (options.krokiUrl || 'https://kroki.io').replace(/\/+$/, '')
  const drawioUrl = typeof options.drawioUrl === 'string' ? options.drawioUrl.trim() : ''
  const key = `${krokiUrl}\u0000${drawioUrl}\u0000${options.drawio ? '1' : '0'}\u0000${input}`
  const hit = HTML_CACHE.get(key)
  if (hit) return { ...hit, cached: true }

  const warnings = []
  const collected = options.drawio === false
    ? { source: input, slots: new Map() }
    : await collectDrawio(input, { root: options.root, warnings, assetsDir: options.assetsDir, cacheDir: options.cacheDir, drawioUrl: options.drawioUrl })

  const document = await asciidoctor.load(collected.source, {
    safe: 'secure',
    standalone: true,
    doctype: 'article',
    attributes: {
      'kroki-server-url': krokiUrl,
      'kroki-default-format': 'svg',
      'kroki-default-options': '',
    },
    extension_registry: registry,
  })

  let html = await document.convert()

  // Replace the placeholder divs emitted by collectDrawio with the rendered
  // SVG (or an inline error box). The `data-slot` attribute makes each exact.
  for (const entry of collected.slots.values()) {
    html = html.split(entry.div).join(entry.html)
  }

  // Drop Asciidoctor's footer (version line) and the external webfont link,
  // then inline the default stylesheet so no request leaves the page.
  html = html.replace(/<div id="footer">[\s\S]*?<\/div>\s*<\/div>\s*/i, '')
  html = html.replace(/<link rel="stylesheet" href="https?:\/\/fonts\.googleapis\.com[^"]*"\s*\/?>/gi, '')
  html = html.replace(/<link rel="stylesheet" href="[^"]*asciidoctor\.css"\s*\/?>/gi, `<style>\n${DEFAULT_CSS}\n</style>\n<style>${EXTRA_CSS}</style>`)
  if (!html.includes('NOTO-CJK-GUARD')) {
    html = html.replace('<head>', '<head>\n<meta name="color-scheme" content="light">\n<!-- NOTO-CJK-GUARD -->')
  }
  if (!/<style>/.test(html)) {
    html = html.replace('</head>', `<style>\n${DEFAULT_CSS}\n</style>\n<style>${EXTRA_CSS}</style>\n</head>`)
  }

  html = await inlineImages(html, { root: options.root, warnings })

  const firstHeading = /^\s*=\s+(.+)$/m.exec(input)
  const title = (firstHeading?.[1] ?? 'document').replace(/[\\/:*?"<>|]/g, '').trim() || 'document'
  const result = { html, warnings, title, cached: false }
  // A failed diagram must not be cached: the user usually fixes the source or
  // the Kroki outage ends, and the next render should try again.
  if (!warnings.some((warning) => /图表渲染失败|mermaid 语法错误/.test(warning))) {
    HTML_CACHE.set(key, result)
  }
  if (HTML_CACHE.size > HTML_CACHE_LIMIT) HTML_CACHE.delete(HTML_CACHE.keys().next().value)
  return result
}

/** Version info surfaced in the UI. */
export function engineInfo() {
  let krokiVersion = 'unknown'
  try {
    const pkgFile = join(dirname(require.resolve('asciidoctor-kroki')), '..', '..', 'package.json')
    krokiVersion = JSON.parse(readFileSync(pkgFile, 'utf8')).version ?? 'unknown'
  } catch {
    /* ignore */
  }
  return {
    asciidoctor: asciidoctor.getVersion?.() ?? 'unknown',
    kroki: krokiVersion,
    mermaid: mermaidVersion,
    node: process.version,
  }
}

/** Clear the render caches (settings changes / tests). */
export function clearCaches() {
  HTML_CACHE.clear()
  IMAGE_CACHE.clear()
}
