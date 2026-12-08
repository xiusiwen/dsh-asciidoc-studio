import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const here = dirname(fileURLToPath(import.meta.url))
for (const script of ['client-smoke-test.mjs', 'host-smoke-test.mjs']) {
  const result = spawnSync(process.execPath, [join(here, script)], { stdio: 'inherit' })
  if (result.status !== 0) process.exit(result.status ?? 1)
}
console.log('\nALL SMOKE TESTS PASSED')
