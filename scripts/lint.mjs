#!/usr/bin/env node
import { fork } from 'node:child_process'
import { availableParallelism } from 'node:os'
import { join } from 'node:path'

import { ROOT, jobsOf, allFiles, namedFiles, touchedFiles } from './lint/files.mjs'

/**
 * Линтеры репозитория: ESLint, stylelint и формат (ADR 0281).
 *
 *   pnpm lint                 затронутое: правки ветки от main вместе с незакоммиченным
 *   pnpm lint apps/cloud ...  названные файлы и папки
 *   pnpm lint --all           весь репозиторий
 *
 * Работа режется на части, у каждой свой процесс. Не уложились в срок - это поломка линтера, а не повод ждать:
 * процессы гаснут, и сказано, на чём он встал.
 */
const LIMIT_MS = 60_000
/** Треть ядер: на этой же машине работают люди и другие агенты. */
const PROCESSES = Math.max(2, Math.min(6, Math.floor(availableParallelism() / 3)))

const args = process.argv.slice(2)
const names = args.filter((arg) => !arg.startsWith('-'))
const isWhole = args.includes('--all')
const startedAt = Date.now()
const seconds = (from) => `${((Date.now() - from) / 1000).toFixed(1)} с`

const files = isWhole ? allFiles() : names.length > 0 ? namedFiles(names) : touchedFiles()
if (files.length === 0) {
  console.log(names.length > 0 ? `Таких файлов нет: ${names.join(', ')}` : 'Затронутых файлов нет')
  process.exit(names.length > 0 ? 1 : 0)
}

/** Файл с типами проверяется в десятки раз дольше, чем читается его формат. */
const weightOf = ({ tool, files }) => files.length * (tool === 'eslint' ? 20 : 1)
// Долгие части - первыми: иначе одна такая осталась бы в хвосте и держала всех.
const queue = jobsOf(files, { isWhole }).sort((a, b) => weightOf(b) - weightOf(a))
const running = new Map()
let failures = 0

const run = (job) =>
  new Promise((done) => {
    const from = Date.now()
    const child = fork(join(ROOT, 'scripts/lint/worker.mjs'), {
      cwd: ROOT,
      execArgv: ['--max-old-space-size=6144'],
      // Разовый прогон: typescript-eslint не держит файлы под наблюдением.
      env: { ...process.env, TSESTREE_SINGLE_RUN: 'true' },
    })
    let report = null

    running.set(job, child)
    child.on('message', (message) => (report = message.report))
    child.on('exit', (code) => {
      running.delete(job)
      if (report === null) report = `процесс кончился без ответа, код ${code}\n`
      if (report) failures += 1
      console.log(`${report ? '✗' : '✓'} ${job.name}, файлов ${job.files.length}, ${seconds(from)}`)
      if (report) console.log(report)
      done()
    })
    child.send({ tool: job.tool, files: job.files })
  })

const lane = async () => {
  for (let job = queue.shift(); job; job = queue.shift()) await run(job)
}

const limit = setTimeout(() => {
  const stuck = [...running.keys(), ...queue].map((job) => job.name).join('; ')

  for (const child of running.values()) child.kill('SIGKILL')
  console.error(
    `✗ не уложился в ${LIMIT_MS / 1000} с, остановлен. Не проверено: ${stuck}.\n` +
      'Ждать и запускать снова незачем: сломан сам линтер (scripts/lint.mjs, ADR 0281) или занята машина.',
  )
  process.exit(2)
}, LIMIT_MS)

await Promise.all(Array.from({ length: PROCESSES }, lane))
clearTimeout(limit)
console.log(
  failures > 0
    ? `Нарушения в ${failures} из частей, ${seconds(startedAt)}`
    : `Чисто: файлов ${files.length}, ${seconds(startedAt)}`,
)
process.exitCode = failures > 0 ? 1 : 0
