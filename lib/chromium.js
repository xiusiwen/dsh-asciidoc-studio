/**
 * Chromium resolution and process execution.
 *
 * Both the draw.io renderer and the PDF exporter need a real headless
 * Chromium. The first existing candidate wins; the DSH_CHROMIUM environment
 * variable overrides everything, so a deployment can pin its own build.
 */
import { spawn, execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

function fallbackCandidates() {
  const home = homedir()
  return [
    join(home, '.local', 'bin', 'chromium'),
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/opt/google/chrome/chrome',
    '/snap/bin/chromium',
  ]
}

const CANDIDATES = [process.env.DSH_CHROMIUM, process.env.CHROME_PATH, ...fallbackCandidates()]

/** Resolve the Chromium binary once; null when none is installed. */
export function resolveChromium() {
  for (const candidate of CANDIDATES) {
    if (!candidate) continue
    try {
      if (existsSync(candidate)) return candidate
    } catch {
      /* ignore */
    }
  }
  for (const name of ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable']) {
    try {
      const found = execFileSync('command', ['-v', name], { shell: '/bin/bash', encoding: 'utf8' }).trim()
      if (found) return found
    } catch {
      /* not on PATH */
    }
  }
  return null
}

/**
 * Run Chromium with the harness's safe headless flags and collect its output.
 * @param {string} bin - Chromium binary.
 * @param {string[]} args - arguments after the common flags.
 * @param {{ timeout?: number }} [options] - kill after `timeout` ms (default 60s).
 * @returns {Promise<{ ok: boolean, stdout: string, stderr: string, status: number | null }>}
 */
export function runChromium(bin, args, options = {}) {
  const timeout = options.timeout ?? 60_000
  const flags = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--mute-audio',
    '--no-first-run',
    '--no-default-browser-check',
    '--disable-extensions',
    '--disable-background-networking',
    '--disable-sync',
    '--metrics-recording-only',
    '--run-all-compositor-stages-before-draw',
  ]
  return new Promise((done) => {
    let settled = false
    const child = spawn(bin, [...flags, ...args], { stdio: ['ignore', 'pipe', 'pipe'] })
    const out = []
    const err = []
    child.stdout.on('data', (chunk) => out.push(chunk))
    child.stderr.on('data', (chunk) => err.push(chunk))
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      try {
        child.kill('SIGKILL')
      } catch {
        /* already gone */
      }
      done({
        ok: false,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: `chromium timed out after ${timeout}ms\n${Buffer.concat(err).toString('utf8')}`,
        status: null,
      })
    }, timeout)
    child.on('error', (error) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      done({ ok: false, stdout: '', stderr: String(error?.message ?? error), status: null })
    })
    child.on('close', (status) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      done({
        ok: status === 0,
        stdout: Buffer.concat(out).toString('utf8'),
        stderr: Buffer.concat(err).toString('utf8'),
        status,
      })
    })
  })
}
