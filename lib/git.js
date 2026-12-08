/**
 * Git integration for the studio.
 *
 * Every command runs with the project directory as its working directory (the
 * host's git can be old enough to lack `git -C`, e.g. Kylin's 1.8.3), with a
 * hard timeout, no pager and no interactive prompts, so a missing identity or a
 * hung hook can never freeze a browser request.
 */
import { execFile } from 'node:child_process'

const TIMEOUT_MS = 20_000

function run(cwd, args, options = {}) {
  return new Promise((resolvePromise) => {
    execFile(
      'git',
      ['-c', 'core.quotepath=false', '-c', 'color.ui=false', ...args],
      {
        cwd,
        timeout: options.timeout ?? TIMEOUT_MS,
        maxBuffer: 8 * 1024 * 1024,
        env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_PAGER: 'cat', PAGER: 'cat', LC_ALL: 'C' },
      },
      (error, stdout, stderr) => {
        resolvePromise({
          code: typeof error?.code === 'number' ? error.code : error ? 1 : 0,
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
        })
      },
    )
  })
}

/** @returns {Promise<boolean>} whether a usable git binary is on PATH. */
export async function gitAvailable() {
  const result = await run(process.cwd(), ['--version'], { timeout: 5_000 })
  return result.code === 0 && /git version/i.test(result.stdout)
}

function parseBranchLine(line) {
  // "## main...origin/main [ahead 1, behind 2]"
  const text = line.replace(/^##\s*/, '')
  const match = /^([^.\s]+)(?:\.{3}(\S+))?(?:\s*\[([^\]]+)\])?/.exec(text)
  if (!match) return { branch: text, upstream: '', ahead: 0, behind: 0 }
  const counts = { ahead: 0, behind: 0 }
  if (match[3]) {
    for (const part of match[3].split(',')) {
      const m = /(ahead|behind)\s+(\d+)/.exec(part)
      if (m) counts[m[1]] = Number(m[2])
    }
  }
  return { branch: match[1] === 'HEAD' ? '(detached)' : match[1], upstream: match[2] ?? '', ...counts }
}

function parseStatus(stdout) {
  const lines = stdout.split('\n').filter((line) => line !== '')
  let branch = ''
  let upstream = ''
  let ahead = 0
  let behind = 0
  const changes = []
  for (const line of lines) {
    if (line.startsWith('## ')) {
      const parsed = parseBranchLine(line)
      branch = parsed.branch
      upstream = parsed.upstream
      ahead = parsed.ahead
      behind = parsed.behind
      continue
    }
    if (line.length < 3) continue
    const x = line[0]
    const y = line[1]
    let path = line.slice(3)
    // Renames are reported as "old -> new"; surface the new path.
    const arrow = path.indexOf(' -> ')
    if (arrow >= 0) path = path.slice(arrow + 4)
    path = path.replace(/^"|"$/g, '')
    changes.push({ path, index: x, worktree: y, status: statusLabel(x, y) })
  }
  return { branch, upstream, ahead, behind, changes }
}

function statusLabel(x, y) {
  const pair = `${x}${y}`
  if (pair === '??') return '未跟踪'
  if (pair.includes('U') || pair === 'AA' || pair === 'DD') return '冲突'
  if (pair === '!!') return '忽略'
  if (x === 'A' || y === 'A') return '新增'
  if (x === 'D' || y === 'D') return '删除'
  if (x === 'R' || y === 'R') return '重命名'
  if (x === 'M' || y === 'M') return '修改'
  return '变更'
}

/** @returns {Promise<{ available: boolean, repo: boolean, branch?: string, upstream?: string, ahead?: number, behind?: number, changes?: Array<{path:string,index:string,worktree:string,status:string}>, error?: string }>} */
export async function gitStatus(root) {
  if (!(await gitAvailable())) return { available: false, repo: false, error: '系统里没有找到 git。' }
  const inside = await run(root, ['rev-parse', '--is-inside-work-tree'])
  if (inside.code !== 0) {
    return { available: true, repo: false, error: inside.stderr.trim() || '当前目录不在 Git 仓库里。' }
  }
  const top = await run(root, ['rev-parse', '--show-toplevel'])
  const status = await run(root, ['status', '--porcelain', '-b'])
  const parsed = parseStatus(status.stdout)
  return {
    available: true,
    repo: true,
    toplevel: top.stdout.trim(),
    branch: parsed.branch,
    upstream: parsed.upstream,
    ahead: parsed.ahead,
    behind: parsed.behind,
    changes: parsed.changes,
  }
}

export async function gitInit(root) {
  const result = await run(root, ['init'])
  if (result.code !== 0) throw new Error(result.stderr.trim() || 'git init 失败')
  return { ok: true, output: (result.stdout + result.stderr).trim() }
}

export async function gitStage(root, paths) {
  const result = await run(root, ['add', '--all', '--', ...(paths.length > 0 ? paths : ['.'])])
  if (result.code !== 0) throw new Error(result.stderr.trim() || 'git add 失败')
  return { ok: true }
}

async function identityArgs(root) {
  const name = await run(root, ['config', 'user.name'])
  const email = await run(root, ['config', 'user.email'])
  const args = []
  if (name.code !== 0 || name.stdout.trim() === '') args.push('-c', 'user.name=AsciiDoc Studio')
  if (email.code !== 0 || email.stdout.trim() === '') args.push('-c', 'user.email=asciidoc-studio@localhost')
  return args
}

export async function gitCommit(root, message) {
  const text = String(message ?? '').trim()
  if (text === '') throw new Error('提交信息不能为空。')
  await gitStage(root, [])
  const identity = await identityArgs(root)
  const result = await run(root, [...identity, 'commit', '-m', text])
  if (result.code !== 0) {
    const detail = (result.stdout + result.stderr).trim()
    if (/nothing to commit|没有要提交/i.test(detail)) throw new Error('没有需要提交的改动。')
    throw new Error(detail || 'git commit 失败')
  }
  const output = (result.stdout + result.stderr).trim()
  const match = /\[[^\]]*?\b([0-9a-f]{7,40})\]/i.exec(output)
  return { ok: true, hash: match ? match[1] : '', output }
}

export async function gitLog(root, limit = 12) {
  const count = Math.min(Math.max(Number(limit) || 12, 1), 50)
  const result = await run(root, ['log', `-n${count}`, '--pretty=format:%h%x00%ad%x00%s%x00%an', '--date=short'])
  if (result.code !== 0) {
    if (/does not have any commits|unknown revision/i.test(result.stderr)) return []
    throw new Error(result.stderr.trim() || 'git log 失败')
  }
  return result.stdout
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const [hash, date, subject, author] = line.split('\u0000')
      return { hash, date, subject, author }
    })
}

export async function gitDiff(root, path, staged) {
  const args = ['diff', '--no-color', '--no-ext-diff', ...(staged ? ['--cached'] : []), '--', path]
  const result = await run(root, args)
  if (result.code !== 0) throw new Error(result.stderr.trim() || 'git diff 失败')
  const text = result.stdout
  return { text: text.length > 400_000 ? `${text.slice(0, 400_000)}\n…（差异过长，已截断）` : text, truncated: text.length > 400_000 }
}

export async function gitShowCommit(root, hash) {
  const safe = String(hash ?? '').trim()
  if (!/^[0-9a-f]{4,40}$/i.test(safe)) throw new Error('无效的提交号。')
  const result = await run(root, ['show', '--stat', '--no-color', '--no-ext-diff', safe])
  if (result.code !== 0) throw new Error(result.stderr.trim() || 'git show 失败')
  return { text: result.stdout.slice(0, 400_000) }
}
