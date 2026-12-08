/**
 * PDF export: render the self-contained HTML to a temp file and let Chromium
 * print it. No asset server is involved, so diagrams/images must already be
 * inlined by the AsciiDoc pipeline.
 */
import { createHash } from 'node:crypto'
import { mkdir, readFile, readdir, stat, unlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { resolveChromium, runChromium } from './chromium.js'
import { renderDocument } from './asciidoc.js'

const KEEP_HTML_FILES = 12
const KEEP_PDF_FILES = 12

function safeName(title) {
  const base = String(title ?? 'document').replace(/[\\/:*?"<>|\s]+/g, '-').replace(/^-+|-+$/g, '')
  return base.slice(0, 80) || 'document'
}

function stamp() {
  const now = new Date()
  const pad = (value) => String(value).padStart(2, '0')
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`
}

async function prune(directory, keep, extension) {
  try {
    const files = (await readdir(directory)).filter((name) => name.endsWith(extension))
    const withTime = await Promise.all(
      files.map(async (name) => {
        const info = await stat(join(directory, name)).catch(() => undefined)
        return { name, at: info?.mtimeMs ?? 0 }
      }),
    )
    withTime.sort((a, b) => b.at - a.at)
    await Promise.all(withTime.slice(keep).map((entry) => unlink(join(directory, entry.name)).catch(() => undefined)))
  } catch {
    /* best effort */
  }
}

/**
 * Generate a PDF from AsciiDoc source.
 * @param {string} source
 * @param {{ krokiUrl: string, root?: string, assetsDir: string, cacheDir: string, chromium?: string, drawio?: boolean }} options
 * @returns {Promise<{ file: string, name: string, html: string, warnings: string[], bytes: number }>}
 */
export async function generatePdf(source, options) {
  const chromium = options.chromium || resolveChromium()
  if (!chromium) {
    throw new Error('未找到 Chromium，无法生成 PDF。请安装 Chromium 或设置环境变量 DSH_CHROMIUM 指向浏览器可执行文件。')
  }

  const dir = join(options.cacheDir, 'pdf')
  await mkdir(dir, { recursive: true })

  const rendered = await renderDocument(source, options)
  const hash = createHash('sha1').update(rendered.html).digest('hex').slice(0, 12)
  const htmlFile = join(dir, `${hash}.html`)
  await writeFile(htmlFile, rendered.html, 'utf8')

  const name = `${safeName(rendered.title)}-${stamp()}.pdf`
  const pdfFile = join(dir, name)

  const result = await runChromium(
    chromium,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--disable-dev-shm-usage',
      '--no-first-run',
      '--no-default-browser-check',
      '--hide-scrollbars',
      '--disk-cache-size=0',
      '--no-pdf-header-footer',
      '--print-to-pdf-no-header',
      `--print-to-pdf=${pdfFile}`,
      `file://${htmlFile}`,
    ],
    { timeout: 120_000 },
  )
  if (!result.ok) {
    throw new Error(`Chromium 生成 PDF 失败：${result.stderr.trim().slice(-800) || `退出码 ${result.status}`}`)
  }

  const info = await stat(pdfFile).catch(() => undefined)
  if (!info || info.size < 1024) {
    throw new Error(`Chromium 没有写出有效 PDF（${info?.size ?? 0} 字节）。`)
  }
  const header = await readFile(pdfFile).then((buffer) => buffer.subarray(0, 5).toString('latin1'))
  if (header !== '%PDF-') throw new Error('生成的文件不是 PDF。')

  await prune(dir, KEEP_HTML_FILES, '.html')
  await prune(dir, KEEP_PDF_FILES, '.pdf')
  return { file: pdfFile, name, html: htmlFile, warnings: rendered.warnings, bytes: info.size }
}
