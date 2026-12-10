/**
 * AsciiDoc Studio — host half.
 *
 * HTTP routes used by the browser panel:
 *   GET  /asciidoc-studio/api/state    engine + workspace + project info
 *   GET  /asciidoc-studio/api/files    list .adoc files under a project root
 *   GET  /asciidoc-studio/api/fs/list  browse an absolute directory (folder picker)
 *   GET  /asciidoc-studio/api/tree     project directory tree (dirs + .adoc/.md)
 *   GET  /asciidoc-studio/api/settings / POST (krokiUrl, drawioUrl)
 *   GET  /asciidoc-studio/api/models   available LLM providers and models
 *   POST /asciidoc-studio/api/render   AsciiDoc -> self-contained HTML
 *   POST /asciidoc-studio/api/open     read a .adoc/.ad file
 *   POST /asciidoc-studio/api/save     write a .adoc/.ad file (sandbox/project aware)
 *   POST /asciidoc-studio/api/pdf      AsciiDoc -> PDF file
 *   GET  /asciidoc-studio/api/pdf/view stream a generated PDF
 *   GET  /asciidoc-studio/api/git/*    status / init / stage / commit / log / diff / show
 *   POST /asciidoc-studio/api/ai       stream an LLM-generated AsciiDoc document (SSE)
 */
import { existsSync, readFileSync } from 'node:fs'
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, extname, isAbsolute, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { engineInfo, renderDocument } from './lib/asciidoc.js'
import { generatePdf } from './lib/pdf.js'
import { resolveChromium } from './lib/chromium.js'
import { closeDrawio } from './lib/drawio.js'
import { gitAvailable, gitCommit, gitDiff, gitInit, gitLog, gitShowCommit, gitStage, gitStatus } from './lib/git.js'

const PREFIX = '/asciidoc-studio'
const MAX_BODY_BYTES = 8 * 1024 * 1024
const MAX_FILE_BYTES = 2 * 1024 * 1024
const ASCII_DOC_SUFFIX = /\.(?:adoc|asciidoc|ad)$/i

const here = dirname(fileURLToPath(import.meta.url))
const assetsDir = join(here, 'assets')

/** @type {{ krokiUrl: string, drawioUrl: string, autosaveSeconds: number, cacheDir: string, configDir: string }} */
const runtime = {
  krokiUrl: 'https://kroki.io',
  drawioUrl: '',
  autosaveSeconds: 20,
  cacheDir: '',
  configDir: '',
}

function readJson(req) {
  return new Promise((resolvePromise, rejectPromise) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_BODY_BYTES) {
        rejectPromise(Object.assign(new Error('body too large'), { code: 'too-large' }))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8')
      if (text.trim() === '') {
        resolvePromise({})
        return
      }
      try {
        const parsed = JSON.parse(text)
        resolvePromise(parsed !== null && typeof parsed === 'object' ? parsed : {})
      } catch {
        rejectPromise(Object.assign(new Error('bad json'), { code: 'bad-json' }))
      }
    })
    req.on('error', rejectPromise)
  })
}

function sendJson(res, status, value) {
  const body = JSON.stringify(value)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(body)
}

async function readBoundedText(path) {
  const info = await stat(path)
  if (!info.isFile()) throw Object.assign(new Error('not a file'), { code: 'not-file' })
  if (info.size > MAX_FILE_BYTES) throw Object.assign(new Error('too large'), { code: 'too-large' })
  return { text: await readFile(path, 'utf8'), mtimeMs: info.mtimeMs, size: info.size }
}

function workspaceInfo(ctx) {
  const sandboxPolicy = ctx.get?.('sandboxPolicy')
  const policy = sandboxPolicy?.resolve ? sandboxPolicy.resolve({}) : undefined
  return {
    workspaceRoot: policy?.workspaceRoot ?? process.cwd(),
    sandboxMode: policy?.mode ?? 'unknown',
    writable: (policy?.mode ?? 'workspace-write') !== 'read-only',
    homeDir: homedir(),
  }
}

/** Normalise an absolute directory the user picked in the browser. */
function absoluteDirOf(raw) {
  if (typeof raw !== 'string' || raw.trim() === '') return ''
  const value = raw.trim()
  if (!isAbsolute(value)) return ''
  return resolve(value)
}

function withinRoot(root, candidate) {
  return candidate === root || candidate.startsWith(root.endsWith(sep) ? root : `${root}${sep}`)
}

/**
 * Open/save target resolution. A `projectRoot` (explicitly chosen directory)
 * bounds relative paths and absolute paths; when it is absent the original
 * session-workspace sandbox rules apply.
 */
async function resolveTarget2(ctx, workspaceRoot, rawPath, projectRoot) {
  const path = typeof rawPath === 'string' && rawPath.trim() !== '' ? rawPath.trim() : 'untitled.adoc'
  if (projectRoot) {
    const base = absoluteDirOf(projectRoot)
    if (!base) return { error: '项目目录不是绝对路径。', status: 400 }
    const absolute = isAbsolute(path) ? resolve(path) : resolve(base, path)
    if (!withinRoot(base, absolute)) {
      return { error: '目标文件不在当前项目目录内。', status: 403 }
    }
    return { path: absolute, root: base, project: true }
  }
  return resolveTarget(ctx, workspaceRoot, path)
}

function inside(parent, candidate) {
  const relative = candidate.slice(parent.length)
  return candidate.startsWith(parent) && (relative === '' || relative.startsWith(sep))
}

async function resolveTarget(ctx, workspaceRoot, rawPath) {
  const path = typeof rawPath === 'string' && rawPath.trim() !== '' ? rawPath.trim() : 'untitled.adoc'
  const sandboxPolicy = ctx.get?.('sandboxPolicy')
  const fs = ctx.get?.('fs')
  if (sandboxPolicy && typeof sandboxPolicy.resolve === 'function' && fs) {
    const policy = sandboxPolicy.resolve({})
    const rootTarget = await fs.resolve(policy.workspaceRoot)
    const target = await fs.resolve(path, { cwd: policy.workspaceRoot })
    if (!fs.contains(rootTarget, target)) {
      return { error: '当前会话的工作区不允许访问该路径。', status: 403 }
    }
    return { target, path: fs.processPath(target), workspaceRoot: policy.workspaceRoot, policy, fs }
  }
  const absolute = isAbsolute(path) ? path : resolve(workspaceRoot, path)
  if (!inside(workspaceRoot, absolute)) {
    return { error: '当前会话的工作区不允许访问该路径。', status: 403 }
  }
  return { path: absolute, workspaceRoot, absolute: true }
}

function loadSettings() {
  const file = join(runtime.configDir, 'settings.json')
  try {
    const text = readFileSync(file, 'utf8')
    const parsed = JSON.parse(text)
    if (parsed && typeof parsed.krokiUrl === 'string' && parsed.krokiUrl.trim() !== '') {
      runtime.krokiUrl = parsed.krokiUrl.trim()
    }
    if (parsed && typeof parsed.drawioUrl === 'string') {
      runtime.drawioUrl = parsed.drawioUrl.trim()
    }
    if (parsed && Number.isInteger(parsed.autosaveSeconds) && parsed.autosaveSeconds >= 0 && parsed.autosaveSeconds <= 3600) {
      runtime.autosaveSeconds = parsed.autosaveSeconds
    }
  } catch {
    /* defaults */
  }
}

async function saveSettings(patch) {
  const next = { ...runtime }
  if (typeof patch.krokiUrl === 'string') {
    const value = patch.krokiUrl.trim()
    if (!/^https?:\/\/[^\s]+$/i.test(value)) throw new Error('Kroki 地址需要是 http(s) URL。')
    runtime.krokiUrl = value.replace(/\/+$/, '')
    next.krokiUrl = runtime.krokiUrl
  }
  if (typeof patch.drawioUrl === 'string') {
    const value = patch.drawioUrl.trim()
    if (value !== '' && value !== 'bundled' && !/^https?:\/\/[^\s]+$/i.test(value)) {
      throw new Error('draw.io 地址需要是 http(s) URL，留空表示使用内置 viewer。')
    }
    runtime.drawioUrl = value === 'bundled' ? '' : value.replace(/\/+$/, '')
    next.drawioUrl = runtime.drawioUrl
  }
  if (patch.autosaveSeconds !== undefined) {
    const raw = Number(patch.autosaveSeconds)
    if (!Number.isInteger(raw) || raw < 0 || raw > 3600) throw new Error('自动保存间隔需要是 0 到 3600 之间的整数秒。')
    runtime.autosaveSeconds = raw
    next.autosaveSeconds = raw
  }
  await mkdir(runtime.configDir, { recursive: true })
  await writeFile(join(runtime.configDir, 'settings.json'), JSON.stringify({ krokiUrl: runtime.krokiUrl, drawioUrl: runtime.drawioUrl, autosaveSeconds: runtime.autosaveSeconds }, null, 2))
  return { krokiUrl: runtime.krokiUrl, drawioUrl: runtime.drawioUrl, autosaveSeconds: runtime.autosaveSeconds }
}

/** Route handler: authorised, JSON-in / JSON-out. */
function jsonRoute(ctx, handle) {
  return async (req, res) => {
    const rejection = ctx.connection?.requestRejection?.(req)
    if (rejection !== undefined && rejection !== null) {
      res.statusCode = rejection
      res.end()
      return
    }
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      res.end()
      return
    }
    let body = {}
    try {
      body = await readJson(req)
    } catch (error) {
      const code = error?.code === 'too-large' ? 413 : 400
      sendJson(res, code, { error: code === 413 ? '请求体过大。' : '请求体不是合法的 JSON。' })
      return
    }
    try {
      await handle(req, res, body)
    } catch (error) {
      sendJson(res, 500, { error: String(error?.message ?? error) })
    }
  }
}

function routePath(suffix) {
  return `${PREFIX}${suffix}`
}

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx
 * @param {{ krokiUrl?: string, cacheDir?: string }} [config]
 */
function apply(ctx, config = {}) {
  runtime.configDir = join(process.env.HOME ?? process.cwd(), '.cache', 'dsh-asciidoc-studio')
  runtime.cacheDir = join(runtime.configDir, 'cache')
  if (typeof config.krokiUrl === 'string' && config.krokiUrl.trim() !== '') runtime.krokiUrl = config.krokiUrl.trim()
  loadSettings()
  void mkdir(runtime.cacheDir, { recursive: true }).catch(() => undefined)

  ctx.logger?.info?.(`asciidoc-studio: kroki=${runtime.krokiUrl} workspace cache=${runtime.cacheDir}`)
  ctx.effect(() => () => closeDrawio(), 'asciidoc-studio drawio cleanup')

  const register = (path, handler) => {
    ctx.effect(() => ctx.webServer.register({ kind: 'exact', path, handler }), `asciidoc-studio route ${path}`)
  }

  register(routePath('/api/state'), async (req, res) => {
    const rejection = ctx.connection?.requestRejection?.(req)
    if (rejection !== undefined && rejection !== null) {
      res.statusCode = rejection
      res.end()
      return
    }
    const workspace = workspaceInfo(ctx)
    const git = await gitAvailable().catch(() => false)
    sendJson(res, 200, {
      ...engineInfo(),
      krokiUrl: runtime.krokiUrl,
      drawioUrl: runtime.drawioUrl,
      autosaveSeconds: runtime.autosaveSeconds,
      chromium: resolveChromium() ?? null,
      assetsDir,
      git,
      ...workspace,
    })
  })

  register(routePath('/api/settings'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method === 'GET') {
      sendJson(res, 200, { krokiUrl: runtime.krokiUrl, drawioUrl: runtime.drawioUrl, autosaveSeconds: runtime.autosaveSeconds })
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    try {
      const saved = await saveSettings(body)
      sendJson(res, 200, saved)
    } catch (error) {
      sendJson(res, 400, { error: String(error?.message ?? error) })
    }
  }))

  register(routePath('/api/render'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const source = typeof body.source === 'string' ? body.source : ''
    if (source.length > MAX_FILE_BYTES) {
      sendJson(res, 413, { error: '文档过大，无法预览。' })
      return
    }
    const workspace = workspaceInfo(ctx)
    const picked = absoluteDirOf(body.root)
    const root = picked || workspace.workspaceRoot
    const rendered = await renderDocument(source, {
      krokiUrl: runtime.krokiUrl,
      drawioUrl: runtime.drawioUrl,
      root,
      assetsDir: join(here, 'assets'),
      cacheDir: runtime.cacheDir,
      drawio: body.drawio !== false,
    })
    sendJson(res, 200, {
      html: rendered.html,
      warnings: rendered.warnings,
      title: rendered.title,
      cached: rendered.cached,
    })
  }))

  register(routePath('/api/files'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const workspace = workspaceInfo(ctx)
    const url = new URL(req.url ?? '', 'http://localhost')
    const picked = absoluteDirOf(url.searchParams.get('root'))
    const root = picked || workspace.workspaceRoot
    if (!root || !existsSync(root)) {
      sendJson(res, 200, { files: [], root: root || '', project: Boolean(picked) })
      return
    }
    const found = []
    const skip = new Set(['node_modules', '.git', '.dsh', '.cache', 'dist', 'build', '.venv', 'venv'])
    const walk = async (dir, depth) => {
      if (depth > 4 || found.length >= 200) return
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return
      }
      for (const entry of entries) {
        if (found.length >= 200) return
        if (entry.name.startsWith('.') && entry.name !== '.') continue
        const absolute = join(dir, entry.name)
        if (entry.isDirectory()) {
          if (!skip.has(entry.name)) await walk(absolute, depth + 1)
        } else if (entry.isFile() && ASCII_DOC_SUFFIX.test(entry.name)) {
          found.push({ path: absolute.slice(root.length).replace(/^\/+/, ''), size: 0 })
        }
      }
    }
    await walk(root, 0)
    found.sort((a, b) => a.path.localeCompare(b.path))
    sendJson(res, 200, { files: found, root, project: Boolean(picked), truncated: found.length >= 200 })
  }))

  // Project directory tree for the sidebar preview (directories + AsciiDoc/Markdown files).
  register(routePath('/api/tree'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const workspace = workspaceInfo(ctx)
    const url = new URL(req.url ?? '', 'http://localhost')
    const picked = absoluteDirOf(url.searchParams.get('root'))
    const root = picked || workspace.workspaceRoot
    if (!root) {
      sendJson(res, 200, { root: '', entries: [], truncated: false })
      return
    }
    const maxDepth = Math.min(Math.max(Number(url.searchParams.get('depth')) || 4, 1), 6)
    const skip = new Set(['node_modules', '.git', '.dsh', '.cache', 'dist', 'build', '.venv', 'venv', '.idea', '.vscode', 'tmp', 'vendor', 'coverage'])
    let count = 0
    let truncated = false
    const walk = async (dir, depth) => {
      let entries
      try {
        entries = await readdir(dir, { withFileTypes: true })
      } catch {
        return []
      }
      entries.sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1
        return a.name.localeCompare(b.name)
      })
      const nodes = []
      for (const entry of entries) {
        if (count >= 400) { truncated = true; return nodes }
        if (entry.name.startsWith('.')) continue
        if (entry.isDirectory()) {
          if (skip.has(entry.name)) continue
          count += 1
          const children = depth < maxDepth ? await walk(join(dir, entry.name), depth + 1) : []
          nodes.push({ name: entry.name, path: join(dir, entry.name), dir: true, children })
        } else if (entry.isFile()) {
          if (!ASCII_DOC_SUFFIX.test(entry.name) && !/\.(md|markdown)$/i.test(entry.name)) continue
          count += 1
          nodes.push({ name: entry.name, path: join(dir, entry.name), dir: false })
        }
      }
      return nodes
    }
    const entries = await walk(root, 0)
    sendJson(res, 200, { root, entries, truncated })
  }))

  register(routePath('/api/open'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const workspace = workspaceInfo(ctx)
    const resolved = await resolveTarget2(ctx, workspace.workspaceRoot, body.path, body.root)
    if (resolved.error) {
      sendJson(res, resolved.status, { error: resolved.error })
      return
    }
    if (!ASCII_DOC_SUFFIX.test(resolved.path)) {
      sendJson(res, 400, { error: '只能打开 .adoc、.asciidoc 或 .ad 文件。' })
      return
    }
    try {
      const file = await readBoundedText(resolved.path)
      sendJson(res, 200, {
        path: resolved.path,
        content: file.text,
        size: file.size,
        mtimeMs: file.mtimeMs,
        root: resolved.root ?? resolved.workspaceRoot ?? '',
      })
    } catch (error) {
      sendJson(res, 404, { error: `无法读取文件：${String(error?.message ?? error)}` })
    }
  }))

  register(routePath('/api/save'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const workspace = workspaceInfo(ctx)
    const picked = absoluteDirOf(body.root)
    if (!workspace.writable && !picked) {
      sendJson(res, 403, { error: '当前会话是只读沙箱，不能保存文件。' })
      return
    }
    const resolved = await resolveTarget2(ctx, workspace.workspaceRoot, body.path, body.root)
    if (resolved.error) {
      sendJson(res, resolved.status, { error: resolved.error })
      return
    }
    if (!ASCII_DOC_SUFFIX.test(resolved.path)) {
      sendJson(res, 400, { error: '只能保存 .adoc、.asciidoc 或 .ad 文件。' })
      return
    }
    const content = typeof body.content === 'string' ? body.content : ''
    if (Buffer.byteLength(content, 'utf8') > MAX_FILE_BYTES) {
      sendJson(res, 413, { error: '文档过大，无法保存。' })
      return
    }

    if (resolved.project) {
      const expected = body.expectedVersion ?? null
      let version = null
      try {
        version = String((await stat(resolved.path)).mtimeMs)
      } catch {
        version = null
      }
      if (expected !== null && version !== expected) {
        sendJson(res, 409, { error: '磁盘上的文件已变化，请重新打开后再保存。', code: 'FS_STALE_VERSION' })
        return
      }
      await mkdir(dirname(resolved.path), { recursive: true })
      await writeFile(resolved.path, content, 'utf8')
      const info = await stat(resolved.path)
      sendJson(res, 200, { ok: true, path: resolved.path, version: String(info.mtimeMs), root: resolved.root })
      return
    }

    if (resolved.fs) {
      const expected = body.expectedVersion ?? null
      try {
        const outcome = await resolved.fs.writeText(
          resolved.target,
          content,
          expected === null ? undefined : { kind: 'replaceIfVersion', version: expected },
          undefined,
          resolved.policy,
        )
        sendJson(res, 200, { ok: true, path: resolved.path, version: outcome.version })
        return
      } catch (error) {
        const code = String(error?.code ?? '')
        const status = code === 'FS_STALE_VERSION' ? 409 : code === 'FS_SANDBOX_DENIED' ? 403 : 500
        sendJson(res, status, { error: String(error?.message ?? error), code: code || 'unknown' })
        return
      }
    }

    await mkdir(dirname(resolved.path), { recursive: true })
    await writeFile(resolved.path, content, 'utf8')
    const info = await stat(resolved.path)
    sendJson(res, 200, { ok: true, path: resolved.path, version: String(info.mtimeMs) })
  }))

  register(routePath('/api/pdf'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const source = typeof body.source === 'string' ? body.source : ''
    if (source.trim() === '') {
      sendJson(res, 400, { error: '文档为空，无法生成 PDF。' })
      return
    }
    const workspace = workspaceInfo(ctx)
    const picked = absoluteDirOf(body.root)
    const root = picked || workspace.workspaceRoot
    const result = await generatePdf(source, {
      krokiUrl: runtime.krokiUrl,
      drawioUrl: runtime.drawioUrl,
      root,
      assetsDir: join(here, 'assets'),
      cacheDir: runtime.cacheDir,
      drawio: body.drawio !== false,
    })
    sendJson(res, 200, {
      url: `${PREFIX}/api/pdf/view?name=${encodeURIComponent(result.name)}`,
      name: result.name,
      bytes: result.bytes,
      warnings: result.warnings,
    })
  }))

  register(routePath('/api/pdf/view'), async (req, res) => {
    const rejection = ctx.connection?.requestRejection?.(req)
    if (rejection !== undefined && rejection !== null) {
      res.statusCode = rejection
      res.end()
      return
    }
    const url = new URL(req.url ?? '', 'http://localhost')
    const name = url.searchParams.get('name') ?? ''
    if (name === '' || name.includes('/') || name.includes('..')) {
      sendJson(res, 400, { error: 'invalid name' })
      return
    }
    const file = join(runtime.cacheDir, 'pdf', name)
    if (!existsSync(file)) {
      sendJson(res, 404, { error: 'PDF 已过期，请重新生成。' })
      return
    }
    const data = await readFile(file)
    res.statusCode = 200
    res.setHeader('content-type', 'application/pdf')
    res.setHeader('content-length', String(data.length))
    res.setHeader('content-disposition', `inline; filename="${name.replace(/[^\w.-]/g, '_')}"`)
    res.setHeader('cache-control', 'no-store')
    res.end(data)
  })

  register(routePath('/api/fs/list'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const workspace = workspaceInfo(ctx)
    const url = new URL(req.url ?? '', 'http://localhost')
    let target = absoluteDirOf(url.searchParams.get('path')) || workspace.homeDir
    try {
      const info = await stat(target)
      if (!info.isDirectory()) target = dirname(target)
    } catch {
      sendJson(res, 404, { error: '目录不存在或无法访问。' })
      return
    }
    let entries = []
    try {
      entries = await readdir(target, { withFileTypes: true })
    } catch {
      sendJson(res, 403, { error: '没有权限读取这个目录。' })
      return
    }
    const dirs = []
    const files = []
    for (const entry of entries) {
      if (dirs.length >= 300) break
      if (entry.name === 'node_modules' || entry.name === '.cache') continue
      if (entry.isDirectory()) {
        dirs.push({ name: entry.name, path: join(target, entry.name), hidden: entry.name.startsWith('.') })
      } else if (entry.isFile() && ASCII_DOC_SUFFIX.test(entry.name)) {
        files.push({ name: entry.name, path: join(target, entry.name) })
      }
    }
    dirs.sort((a, b) => Number(a.hidden) - Number(b.hidden) || a.name.localeCompare(b.name))
    files.sort((a, b) => a.name.localeCompare(b.name))
    sendJson(res, 200, {
      path: target,
      parent: target === '/' ? '' : dirname(target),
      home: workspace.homeDir,
      workspaceRoot: workspace.workspaceRoot,
      dirs,
      files,
    })
  }))

  register(routePath('/api/project/new'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const parent = absoluteDirOf(body.parent)
    const name = typeof body.name === 'string' ? body.name.trim() : ''
    if (!parent) {
      sendJson(res, 400, { error: '请先选择一个绝对路径的父目录。' })
      return
    }
    if (!/^[\p{L}\p{N}][\p{L}\p{N}._-]{0,79}$/u.test(name)) {
      sendJson(res, 400, { error: '项目名需为 1–80 个字符，可使用中英文、数字、点、下划线和连字符。' })
      return
    }
    let parentInfo
    try {
      parentInfo = await stat(parent)
    } catch {
      sendJson(res, 404, { error: '父目录不存在或无法访问。' })
      return
    }
    if (!parentInfo.isDirectory()) {
      sendJson(res, 400, { error: '父路径不是目录。' })
      return
    }
    const root = join(parent, name)
    if (existsSync(root)) {
      let entries = []
      try {
        entries = await readdir(root)
      } catch {
        entries = []
      }
      if (entries.length > 0) {
        sendJson(res, 409, { error: `目录 ${root} 已存在且不为空，请换一个项目名。` })
        return
      }
    }
    try {
      await mkdir(root, { recursive: true })
      const starterPath = join(root, '未命名.adoc')
      const starter = [
        `= ${name}`,
        '',
        '== 简介',
        '',
        '在这里开始写你的 AsciiDoc 文档。左侧编辑源码，右侧实时预览。',
        '',
        '== 示例',
        '',
        'TIP: 可以插入 Mermaid / PlantUML / draw.io 架构图，导出 PDF，或用 AI 根据提示词生成整篇文档。',
        '',
      ].join('\n')
      if (!existsSync(starterPath)) await writeFile(starterPath, starter, 'utf8')
      sendJson(res, 200, { root, name: basename(root), path: starterPath, content: starter })
    } catch (error) {
      sendJson(res, 500, { error: `创建项目失败：${String(error?.message ?? error)}` })
    }
  }))

  register(routePath('/api/models'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const llm = ctx.get?.('llm')
    if (!llm) {
      sendJson(res, 200, { providers: [], default: null, error: '当前 DSH 没有可用的模型服务。' })
      return
    }
    let providers = []
    try {
      providers = await llm.listProviders()
    } catch (error) {
      sendJson(res, 200, { providers: [], default: null, error: String(error?.message ?? error) })
      return
    }
    const out = []
    for (const provider of providers.slice(0, 20)) {
      let models = []
      try {
        models = await llm.listModels(provider.id)
      } catch {
        models = []
      }
      out.push({
        id: provider.id,
        name: provider.name ?? provider.label ?? provider.id,
        models: models.slice(0, 80).map((model) => ({
          provider: model.provider ?? provider.id,
          id: model.id,
          name: model.name ?? model.id,
          description: typeof model.description === 'string' ? model.description : '',
        })),
      })
    }
    let fallback = null
    try {
      const selection = ctx.get('agentDefaultModel')?.currentSelection?.()
      if (selection?.provider && selection?.model) fallback = { provider: selection.provider, model: selection.model }
    } catch {
      fallback = null
    }
    sendJson(res, 200, { providers: out, default: fallback })
  }))

  const gitTarget = (ctx, raw) => {
    const workspace = workspaceInfo(ctx)
    const root = absoluteDirOf(raw) || workspace.workspaceRoot
    if (!existsSync(root)) throw Object.assign(new Error('项目目录不存在。'), { status: 400 })
    return root
  }

  register(routePath('/api/git/status'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const url = new URL(req.url ?? '', 'http://localhost')
    const root = gitTarget(ctx, url.searchParams.get('root'))
    const status = await gitStatus(root)
    sendJson(res, 200, { root, ...status })
  }))

  register(routePath('/api/git/init'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const root = gitTarget(ctx, body.root)
    const result = await gitInit(root)
    sendJson(res, 200, { root, ...result })
  }))

  register(routePath('/api/git/stage'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const root = gitTarget(ctx, body.root)
    const paths = Array.isArray(body.paths) ? body.paths : []
    if (paths.length > 500) {
      sendJson(res, 400, { error: '一次最多暂存 500 个文件。' })
      return
    }
    for (const path of paths) {
      if (typeof path !== 'string' || path === '' || isAbsolute(path) || path.includes('..')) {
        sendJson(res, 400, { error: '暂存路径必须是项目内的相对路径。' })
        return
      }
    }
    const result = await gitStage(root, paths)
    sendJson(res, 200, { root, ...result })
  }))

  register(routePath('/api/git/commit'), jsonRoute(ctx, async (req, res, body) => {
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const root = gitTarget(ctx, body.root)
    const message = typeof body.message === 'string' ? body.message.trim() : ''
    if (message.length > 2000) {
      sendJson(res, 400, { error: '提交信息过长。' })
      return
    }
    const result = await gitCommit(root, message)
    sendJson(res, 200, { root, ...result })
  }))

  register(routePath('/api/git/log'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const url = new URL(req.url ?? '', 'http://localhost')
    const root = gitTarget(ctx, url.searchParams.get('root'))
    const commits = await gitLog(root, Number(url.searchParams.get('n')) || 12)
    sendJson(res, 200, { root, commits })
  }))

  register(routePath('/api/git/diff'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const url = new URL(req.url ?? '', 'http://localhost')
    const root = gitTarget(ctx, url.searchParams.get('root'))
    const path = url.searchParams.get('path') ?? ''
    if (path === '' || isAbsolute(path) || path.includes('..')) {
      sendJson(res, 400, { error: '无效的文件路径。' })
      return
    }
    const result = await gitDiff(root, path, url.searchParams.get('staged') === '1')
    sendJson(res, 200, { root, path, ...result })
  }))

  register(routePath('/api/git/show'), jsonRoute(ctx, async (req, res) => {
    if (req.method !== 'GET') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    const url = new URL(req.url ?? '', 'http://localhost')
    const root = gitTarget(ctx, url.searchParams.get('root'))
    const result = await gitShowCommit(root, url.searchParams.get('hash') ?? '')
    sendJson(res, 200, { root, ...result })
  }))

  register(routePath('/api/ai'), async (req, res) => {
    const rejection = ctx.connection?.requestRejection?.(req)
    if (rejection !== undefined && rejection !== null) {
      res.statusCode = rejection
      res.end()
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    let body
    try {
      body = await readJson(req)
    } catch {
      sendJson(res, 400, { error: '请求体不是合法的 JSON。' })
      return
    }
    const prompt = typeof body.prompt === 'string' ? body.prompt.trim() : ''
    if (prompt === '') {
      sendJson(res, 400, { error: '提示词不能为空。' })
      return
    }
    const llm = ctx.get?.('llm')
    if (!llm) {
      sendJson(res, 503, { error: '当前 DSH 没有可用的模型服务。' })
      return
    }

    let selection
    try {
      if (typeof body.provider === 'string' && typeof body.model === 'string' && body.provider && body.model) {
        selection = { provider: body.provider, model: body.model }
      } else {
        const agentDefault = ctx.get?.('agentDefaultModel')
        selection = agentDefault?.currentSelection?.() ?? undefined
      }
    } catch {
      selection = undefined
    }
    if (!selection?.provider || !selection?.model) {
      sendJson(res, 503, { error: '没有可用的默认模型，请先在 DSH 里选择一个模型。' })
      return
    }

    res.statusCode = 200
    res.setHeader('content-type', 'text/event-stream; charset=utf-8')
    res.setHeader('cache-control', 'no-store, no-transform')
    res.setHeader('connection', 'keep-alive')
    res.setHeader('x-accel-buffering', 'no')
    res.write(`data: ${JSON.stringify({ type: 'start', provider: selection.provider, model: selection.model })}\n\n`)

    const abort = new AbortController()
    req.on('close', () => abort.abort())
    const system = [
      '你是 AsciiDoc 文档创作专家，输出将直接作为 .adoc 文件保存。',
      '只输出文档正文，不要用 Markdown 代码围栏包裹，不要解释你在做什么。',
      '使用 AsciiDoc 语法：= 一级标题、== 二级标题、---- 代码块、|=== 表格、* 列表。',
      '需要图示时优先用 AsciiDoc 原生图表：流程图用 [mermaid] 块加 graph TD 语法，时序图用 [mermaid] 的 sequenceDiagram，也可以用 [plantuml] 或 [graphviz]。',
      '需要手绘架构图时用 [drawio] 加 ---- 包住 <mxGraphModel> XML。',
      '中文文档请使用简体中文，排版清晰，适当使用提示块 NOTE、TIP、WARNING。',
      '如果用户给出文档标题，第一行必须是 = 标题。',
    ].join('\n')

    try {
      const stream = llm.stream({
        provider: selection.provider,
        model: selection.model,
        system,
        messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
        maxTokens: 8000,
        signal: abort.signal,
      })
      let output = ''
      for await (const chunk of stream) {
        if (abort.signal.aborted) break
        if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
          output += chunk.text
          res.write(`data: ${JSON.stringify({ type: 'delta', text: chunk.text })}\n\n`)
        }
      }
      res.write(`data: ${JSON.stringify({ type: 'done', chars: output.length })}\n\n`)
    } catch (error) {
      const message = String(error?.message ?? error)
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`)
      ctx.logger?.warn?.(`asciidoc-studio ai: ${message}`)
    }
    res.end()
  })

  register(routePath('/api/chat'), async (req, res) => {
    const rejection = ctx.connection?.requestRejection?.(req)
    if (rejection !== undefined && rejection !== null) {
      res.statusCode = rejection
      res.end()
      return
    }
    if (req.method !== 'POST') {
      sendJson(res, 405, { error: 'method not allowed' })
      return
    }
    let body
    try {
      body = await readJson(req)
    } catch {
      sendJson(res, 400, { error: '请求体不是合法的 JSON。' })
      return
    }
    const history = Array.isArray(body.messages) ? body.messages : []
    const messages = history
      .filter((item) => item && (item.role === 'user' || item.role === 'assistant') && typeof item.content === 'string')
      .slice(-16)
      .map((item) => ({ role: item.role, content: item.content.slice(0, 12000) }))
      .filter((item) => item.content.trim() !== '')
    if (messages.length === 0 || messages[messages.length - 1].role !== 'user') {
      sendJson(res, 400, { error: '最后一条消息必须是用户提问。' })
      return
    }
    const llm = ctx.get?.('llm')
    if (!llm) {
      sendJson(res, 503, { error: '当前 DSH 没有可用的模型服务。' })
      return
    }

    let selection
    try {
      if (typeof body.provider === 'string' && typeof body.model === 'string' && body.provider && body.model) {
        selection = { provider: body.provider, model: body.model }
      } else {
        const agentDefault = ctx.get?.('agentDefaultModel')
        selection = agentDefault?.currentSelection?.() ?? undefined
      }
    } catch {
      selection = undefined
    }
    if (!selection?.provider || !selection?.model) {
      sendJson(res, 503, { error: '没有可用的默认模型，请先在 DSH 里选择一个模型。' })
      return
    }

    const documentText = typeof body.source === 'string' ? body.source.slice(0, 16000) : ''
    const fileLabel = typeof body.filePath === 'string' && body.filePath ? body.filePath : '（未保存的新文档）'
    const system = [
      '你是 DeepSeek Harness 里 AsciiDoc 工作台的写作助手。回答显示在右侧聊天面板里，不会自动写入文档；只有用户点「插入到光标」或「替换全文」时，内容才会进入文档。',
      '用户可能在写需求文档、设计文档、周报或技术说明。默认用简体中文回答，简洁、直接、可以分点。',
      '当用户要文档内容时，直接输出可粘贴进 .adoc 文件的 AsciiDoc 正文：= 标题、== 节、---- 代码块、|=== 表格、* 列表，不要用 Markdown 代码围栏包住整篇，也不要在正文前后加解释性句子。',
      '需要图示时用 AsciiDoc 原生图表块：[mermaid] + ---- 包 flowchart/sequenceDiagram，或 [plantuml]、[graphviz]、[drawio]（内嵌 mxGraphModel XML）。',
      '需要给建议而不是正文时，用普通中文回答，不要输出整篇文档。',
      '',
      `当前文档：${fileLabel}`,
      documentText ? `当前文档内容（可能被截断）：\n${documentText}` : '当前文档是空的。',
    ].join('\n')

    res.statusCode = 200
    res.setHeader('content-type', 'text/event-stream; charset=utf-8')
    res.setHeader('cache-control', 'no-store, no-transform')
    res.setHeader('connection', 'keep-alive')
    res.setHeader('x-accel-buffering', 'no')
    res.write(`data: ${JSON.stringify({ type: 'start', provider: selection.provider, model: selection.model })}\n\n`)

    const abort = new AbortController()
    req.on('close', () => abort.abort())

    try {
      const stream = llm.stream({
        provider: selection.provider,
        model: selection.model,
        system,
        messages: messages.map((item) => ({ role: item.role, content: [{ type: 'text', text: item.content }] })),
        maxTokens: 8000,
        signal: abort.signal,
      })
      let output = ''
      for await (const chunk of stream) {
        if (abort.signal.aborted) break
        if (chunk?.type === 'text-delta' && typeof chunk.text === 'string' && chunk.text !== '') {
          output += chunk.text
          res.write(`data: ${JSON.stringify({ type: 'delta', text: chunk.text })}\n\n`)
        }
      }
      res.write(`data: ${JSON.stringify({ type: 'done', chars: output.length })}\n\n`)
    } catch (error) {
      const message = String(error?.message ?? error)
      res.write(`data: ${JSON.stringify({ type: 'error', message })}\n\n`)
      ctx.logger?.warn?.(`asciidoc-studio chat: ${message}`)
    }
    res.end()
  })
}


export const name = 'asciidoc-studio'
export const inject = ['webServer', 'connection']
export { apply }

export function dispose() {
  closeDrawio()
}
