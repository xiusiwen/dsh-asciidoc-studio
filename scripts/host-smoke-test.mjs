/**
 * Host-half smoke test: exercises every HTTP route through a mocked Cordis
 * context (no DSH runtime needed). Run with `node scripts/host-smoke-test.mjs`.
 */
import { EventEmitter } from 'node:events'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { apply } from '../index.js'

const routes = new Map()
const services = {
  sandboxPolicy: {
    resolve: () => ({ workspaceRoot: workspaceRoot, mode: 'workspace-write' }),
  },
}

const ctx = {
  effect(fn) {
    const disposer = fn()
    if (typeof disposer === 'function') ctx.disposers.push(disposer)
  },
  disposers: [],
  webServer: {
    register(route) {
      routes.set(route.path, route.handler)
      return () => routes.delete(route.path)
    },
  },
  connection: { requestRejection: () => undefined },
  logger: { info: () => {}, warn: () => {}, error: () => {} },
  get(name) {
    return services[name]
  },
}

const workspaceRoot = await mkdtemp(join(tmpdir(), 'adstudio-ws-'))
await mkdir(join(workspaceRoot, 'docs'), { recursive: true })

function request(method, url, body) {
  const req = new EventEmitter()
  req.method = method
  req.url = url
  req.headers = { 'content-type': 'application/json' }
  const res = {
    statusCode: 200,
    headers: {},
    chunks: [],
    setHeader(name, value) {
      this.headers[name.toLowerCase()] = value
    },
    write(chunk) {
      this.chunks.push(Buffer.from(chunk))
      return true
    },
    end(chunk) {
      if (chunk !== undefined) this.chunks.push(Buffer.from(chunk))
      this.finished = true
      this.resolve(this)
    },
  }
  res.body = () => Buffer.concat(res.chunks).toString('utf8')
  res.done = new Promise((resolve) => {
    res.resolve = resolve
  })
  queueMicrotask(() => {
    if (body !== undefined) req.emit('data', Buffer.from(JSON.stringify(body)))
    req.emit('end')
  })
  return { req, res }
}

async function call(route, method, body) {
  const key = route.split('?')[0]
  const handler = routes.get(key)
  if (!handler) throw new Error(`route not registered: ${key}`)
  const { req, res } = request(method, route, body)
  await handler(req, res)
  await res.done
  return res
}

function assert(ok, message) {
  if (!ok) throw new Error(`FAIL: ${message}`)
  console.log(`  ok  ${message}`)
}

apply(ctx, { cacheDir: join(workspaceRoot, '.cache') })
assert(routes.size >= 9, `registered ${routes.size} routes`)

// 1. state
let res = await call('/asciidoc-studio/api/state', 'GET')
let state = JSON.parse(res.body())
assert(res.statusCode === 200 && state.asciidoctor, `state: asciidoctor ${state.asciidoctor}`)
assert(typeof state.krokiUrl === 'string' && state.krokiUrl.length > 0, `state: kroki ${state.krokiUrl}`)
assert(state.chromium !== undefined, `state: chromium ${state.chromium ? 'present' : 'missing'}`)

// 2. render with Chinese + mermaid + drawio
const source = [
  '= 中文冒烟测试',
  '',
  '中文段落，检查预览。',
  '',
  '[mermaid]',
  '----',
  'graph TD',
  '  A[开始] --> B[结束]',
  '----',
  '',
  '[drawio]',
  '----',
  '<mxGraphModel dx="400" dy="300"><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="节点" vertex="1" parent="1"><mxGeometry x="20" y="20" width="120" height="60" as="geometry"/></mxCell></root></mxGraphModel>',
  '----',
].join('\n')
res = await call('/asciidoc-studio/api/render', 'POST', { source })
const rendered = JSON.parse(res.body())
assert(res.statusCode === 200, 'render: HTTP 200')
assert(rendered.html.includes('中文段落'), 'render: Chinese text preserved')
assert(rendered.html.includes('<div class="drawio"') && rendered.html.includes('<svg'), 'render: draw.io SVG inlined')
assert(!rendered.html.includes('asciidoctor.css"'), 'render: stylesheet inlined')
assert(!rendered.html.includes('id="footer"'), 'render: footer removed')

// 3. save + open round-trip inside the workspace
const target = 'docs/smoke.adoc'
res = await call('/asciidoc-studio/api/save', 'POST', { path: target, content: source })
assert(res.statusCode === 200 && JSON.parse(res.body()).ok, 'save: wrote docs/smoke.adoc')
res = await call('/asciidoc-studio/api/open', 'POST', { path: target })
const opened = JSON.parse(res.body())
assert(res.statusCode === 200 && opened.content === source, 'open: content round-trips')

// 3.5 workspace file listing
res = await call('/asciidoc-studio/api/files', 'GET')
const listing = JSON.parse(res.body())
assert(res.statusCode === 200 && listing.files.some((file) => file.path === 'docs/smoke.adoc'), 'files: lists docs/smoke.adoc')

// 4. path escape is refused
res = await call('/asciidoc-studio/api/open', 'POST', { path: '../../../etc/passwd' })
assert(res.statusCode === 403, 'open: rejects path outside the workspace')

// 5. PDF
res = await call('/asciidoc-studio/api/pdf', 'POST', { source })
const pdf = JSON.parse(res.body())
if (state.chromium) {
  assert(res.statusCode === 200 && pdf.bytes > 1024, `pdf: ${pdf.name} (${pdf.bytes} bytes)`)
  res = await call(pdf.url, 'GET')
  assert(res.statusCode === 200 && res.headers['content-type'] === 'application/pdf', 'pdf: served as application/pdf')
} else {
  assert(res.statusCode === 500, 'pdf: reports missing Chromium')
}

// 6. AI stream with a mocked llm service
const fakeStream = (async function* () {
  yield { type: 'text-delta', text: '= 生成的文档\n\n' }
  yield { type: 'text-delta', text: '正文中文。' }
})()
services.llm = { stream: () => fakeStream }
services.agentDefaultModel = { currentSelection: () => ({ provider: 'p', model: 'm' }) }
res = await call('/asciidoc-studio/api/ai', 'POST', { prompt: '写一份中文文档' })
const sse = res.body()
assert(res.statusCode === 200 && sse.includes('"type":"delta"') && sse.includes('"type":"done"'), 'ai: SSE delta + done')
assert(sse.includes('= 生成的文档'), 'ai: streamed text present')

// 7. empty prompt is rejected
res = await call('/asciidoc-studio/api/ai', 'POST', { prompt: '  ' })
assert(res.statusCode === 400, 'ai: empty prompt rejected')

// 8. directory browsing for the folder picker
res = await call('/asciidoc-studio/api/fs/list', 'GET', undefined)
assert(res.statusCode === 200, 'fs/list: lists home directory')
res = await call(`/asciidoc-studio/api/fs/list?path=${encodeURIComponent(workspaceRoot)}`, 'GET')
const browse = JSON.parse(res.body())
assert(res.statusCode === 200 && browse.path === workspaceRoot && browse.dirs.some((dir) => dir.name === 'docs'), 'fs/list: lists workspace subdirectories')
res = await call(`/asciidoc-studio/api/tree?root=${encodeURIComponent(workspaceRoot)}&depth=2`, 'GET')
const tree = JSON.parse(res.body())
assert(res.statusCode === 200 && tree.root === workspaceRoot && Array.isArray(tree.entries), 'tree: lists workspace entries')
assert(tree.entries.some((entry) => entry.dir && entry.name === 'docs'), 'tree: shows directories')

// 9. project creation, project-scoped open/save
const projectParent = await mkdtemp(join(tmpdir(), 'adstudio-proj-'))
const projectName = '我的项目'
res = await call('/asciidoc-studio/api/project/new', 'POST', { parent: projectParent, name: projectName })
const created = JSON.parse(res.body())
assert(res.statusCode === 200 && created.root === join(projectParent, projectName), `project: created ${created.root}`)
assert(created.content.includes(`= ${projectName}`), 'project: starter document written')
const projectRoot = created.root
res = await call('/asciidoc-studio/api/project/new', 'POST', { parent: projectParent, name: projectName })
assert(res.statusCode === 409, 'project: refuses an existing non-empty folder')
res = await call('/asciidoc-studio/api/project/new', 'POST', { parent: projectParent, name: '../evil' })
assert(res.statusCode === 400, 'project: rejects unsafe names')
res = await call('/asciidoc-studio/api/save', 'POST', { path: 'notes/项目笔记.adoc', content: '= 项目笔记\n\n中文正文。', root: projectRoot })
const savedProject = JSON.parse(res.body())
assert(res.statusCode === 200 && savedProject.root === projectRoot, 'project save: absolute project root respected')
res = await call('/asciidoc-studio/api/open', 'POST', { path: 'notes/项目笔记.adoc', root: projectRoot })
const openedProject = JSON.parse(res.body())
assert(res.statusCode === 200 && openedProject.content.includes('中文正文'), 'project open: relative path inside project')
res = await call('/asciidoc-studio/api/open', 'POST', { path: '/etc/passwd', root: projectRoot })
assert(res.statusCode === 403, 'project open: rejects absolute escape')
res = await call(`/asciidoc-studio/api/files?root=${encodeURIComponent(projectRoot)}`, 'GET')
const projectListing = JSON.parse(res.body())
assert(res.statusCode === 200 && projectListing.files.some((file) => file.path === 'notes/项目笔记.adoc'), 'project files: lists project adoc files')
res = await call(`/asciidoc-studio/api/tree?root=${encodeURIComponent(projectRoot)}&depth=3`, 'GET')
const projectTree = JSON.parse(res.body())
const notesDir = projectTree.entries.find((entry) => entry.dir && entry.name === 'notes')
assert(res.statusCode === 200 && notesDir && notesDir.children.some((child) => child.name === '项目笔记.adoc'), 'tree: project tree nests adoc files')

// 10. model catalogue for the AI dialog
services.llm = Object.assign(services.llm || {}, {
  listProviders: async () => [{ id: 'fake', name: 'Fake Provider' }],
  listModels: async () => [{ provider: 'fake', id: 'fake-model', name: 'Fake Model', description: 'for tests' }],
})
services.agentDefaultModel = { currentSelection: () => ({ provider: 'fake', model: 'fake-model' }) }
res = await call('/asciidoc-studio/api/models', 'GET')
const catalogue = JSON.parse(res.body())
assert(res.statusCode === 200 && catalogue.providers[0].models[0].id === 'fake-model', 'models: lists provider models')
assert(catalogue.default && catalogue.default.provider === 'fake', 'models: default selection included')

// 11. git workflow on the new project
res = await call(`/asciidoc-studio/api/git/status?root=${encodeURIComponent(projectRoot)}`, 'GET')
const gitBefore = JSON.parse(res.body())
if (gitBefore.available) {
  assert(gitBefore.repo === false, 'git: fresh project is not a repository')
  res = await call('/asciidoc-studio/api/git/init', 'POST', { root: projectRoot })
  assert(res.statusCode === 200, 'git: init succeeds')
  res = await call(`/asciidoc-studio/api/git/status?root=${encodeURIComponent(projectRoot)}`, 'GET')
  const gitAfter = JSON.parse(res.body())
  assert(gitAfter.repo === true && Array.isArray(gitAfter.changes) && gitAfter.changes.length >= 2, 'git: status shows untracked project files')
  res = await call('/asciidoc-studio/api/git/commit', 'POST', { root: projectRoot, message: 'initial commit' })
  const committed = JSON.parse(res.body())
  assert(res.statusCode === 200 && committed.hash, 'git: commit succeeds')
  res = await call(`/asciidoc-studio/api/git/log?root=${encodeURIComponent(projectRoot)}`, 'GET')
  const log = JSON.parse(res.body())
  assert(res.statusCode === 200 && log.commits[0].subject === 'initial commit', 'git: log shows the commit')
} else {
  assert(true, 'git: binary unavailable, workflow skipped')
}

// 12. drawioUrl setting validation
res = await call('/asciidoc-studio/api/settings', 'POST', { drawioUrl: 'bundled' })
assert(res.statusCode === 200 && JSON.parse(res.body()).drawioUrl === '', 'settings: bundled draw.io viewer resets to built-in')
res = await call('/asciidoc-studio/api/settings', 'POST', { drawioUrl: 'not-a-url' })
assert(res.statusCode === 400, 'settings: rejects invalid draw.io server URL')
res = await call('/asciidoc-studio/api/settings', 'POST', { drawioUrl: 'https://drawio.example.com' })
assert(res.statusCode === 200 && JSON.parse(res.body()).drawioUrl === 'https://drawio.example.com', 'settings: accepts draw.io server URL')
res = await call('/asciidoc-studio/api/state', 'GET')
assert(JSON.parse(res.body()).drawioUrl === 'https://drawio.example.com', 'state: exposes configured draw.io server')
res = await call('/asciidoc-studio/api/settings', 'POST', { drawioUrl: '' })
assert(res.statusCode === 200 && JSON.parse(res.body()).drawioUrl === '', 'settings: empty draw.io server uses bundled viewer')

res = await call('/asciidoc-studio/api/state', 'GET')
assert(JSON.parse(res.body()).autosaveSeconds === 20, 'state: exposes autosave interval (default 20)')
res = await call('/asciidoc-studio/api/settings', 'POST', { autosaveSeconds: 3601 })
assert(res.statusCode === 400, 'settings: rejects autosave interval above 3600')
res = await call('/asciidoc-studio/api/settings', 'POST', { autosaveSeconds: -1 })
assert(res.statusCode === 400, 'settings: rejects negative autosave interval')
res = await call('/asciidoc-studio/api/settings', 'POST', { autosaveSeconds: 5 })
assert(res.statusCode === 200 && JSON.parse(res.body()).autosaveSeconds === 5, 'settings: accepts autosave interval')
res = await call('/asciidoc-studio/api/state', 'GET')
assert(JSON.parse(res.body()).autosaveSeconds === 5, 'state: reflects autosave interval')
res = await call('/asciidoc-studio/api/settings', 'POST', { autosaveSeconds: 20 })
assert(res.statusCode === 200 && JSON.parse(res.body()).autosaveSeconds === 20, 'settings: autosave restored')

// 13. AI with an explicit model selection reports it in the start event
res = await call('/asciidoc-studio/api/ai', 'POST', { prompt: '写文档', provider: 'fake', model: 'fake-model' })
const explicit = res.body()
assert(explicit.includes('"type":"start"') && explicit.includes('"provider":"fake"'), 'ai: honours explicit provider/model')

console.log('\nHOST SMOKE TEST PASSED')
await rm(projectParent, { recursive: true, force: true })
await rm(workspaceRoot, { recursive: true, force: true })
process.exit(0)
