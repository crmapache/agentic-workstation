import { realpath } from 'node:fs/promises'

import { gt, valid } from 'semver'

import type { CliUpdate, CliUpdates } from '@shared/cli-updates'
import { FAILURE_PREFIX } from '@shared/cli-updates'
import type { ProviderId } from '@shared/providers'
import { HOUR_MS, SECOND_MS } from '@shared/time-units'

import { IS_WINDOWS } from '../platform'
import { versionIn } from '../acp/acp-locator'
import { runQuiet, findCommand } from '../process/binary-locator'
import type { FoundCli, CliSource, FetchText, CliSubject } from './cli-subjects'
import type { UpdaterEnd, UpdaterTarget } from './updater-run'
import { runUpdater } from './updater-run'

/** Первая проверка - не на старте: IDE и так поднимает процессы, сеть подождёт. */
const FIRST_CHECK_MS = 30 * SECOND_MS

/** Новые версии CLI выходят раз в несколько дней: чаще раза в шесть часов спрашивать нечего. */
const CHECK_EVERY_MS = 6 * HOUR_MS

/** Строки установщика окну - не чаще этого: полоса загрузки перерисовывает строку часто. */
const LINE_EVERY_MS = 250

/**
 * Первый запуск после обновления у Kimi проверяет и ставит новую программу (до 15 с, на Windows -
 * 30 с): версию тогда спрашиваем с запасом, а не обычным пробным сроком.
 */
const SETTLE_VERSION_MS = 60 * SECOND_MS

/**
 * Homebrew перед `brew upgrade` обновляет свой список не чаще раза в сутки: версию из его API он бы
 * не увидел и ответил «уже стоит». Ноль - обновить список сейчас.
 */
const BREW_ENV = { HOMEBREW_AUTO_UPDATE_SECS: '0', HOMEBREW_NO_ENV_HINTS: '1' }

/** Что сервису нужно снаружи: сеть, запуск установщика и событие окну. */
export type CliUpdatesHost = {
  fetchText: FetchText
  onChange: (updates: CliUpdates) => void
  run?: (target: UpdaterTarget, onLine: (line: string) => void) => Promise<UpdaterEnd>
  /** Версия найденного CLI; по умолчанию - его `--version`. settles - с запасом по времени. */
  versionOf?: (cli: FoundCli, settles: boolean) => Promise<string>
}

const versionOfCli = async (cli: FoundCli, settles: boolean) =>
  versionIn(
    await runQuiet(cli.binary, ['--version'], cli.env, settles ? SETTLE_VERSION_MS : undefined),
  )

/** Чем запустить установщик: сам CLI или brew из того же PATH; brew нет - null. */
const updaterTarget = async (cli: FoundCli, source: CliSource): Promise<UpdaterTarget | null> => {
  const { via, args } = source.updater

  if (via === 'cli') return { ...cli, args }

  const brew = IS_WINDOWS ? null : await findCommand('brew', cli.env)

  return brew ? { binary: brew, env: { ...cli.env, ...BREW_ENV }, args } : null
}

/**
 * Почему не встало, словами для плашки: последняя строка установщика (она называет причину -
 * «другой процесс Claude держит обновление», ошибка npm), а молчал - код причины.
 */
const failureLine = (end: UpdaterEnd): string => {
  if (end.timedOut) return `${FAILURE_PREFIX}timeout`
  if (end.last) return end.last

  return `${FAILURE_PREFIX}${end.code === null ? 'spawn' : 'unchanged'}`
}

/** Версия новее другой; не версия с той или другой стороны - не новее. */
const isNewer = (next: string, current: string) =>
  Boolean(valid(next) && valid(current) && gt(next, current))

/**
 * Новые версии CLI провайдеров (ADR 0251): раз в шесть часов спрашивает источник каждого CLI о
 * последней версии и по просьбе окна запускает собственный установщик CLI. Владелец состояния -
 * здесь, окну - событием после каждой перемены. Пока установщик идёт, проверка этого CLI молчит;
 * встала новая версия - «готово» держится до крестика или перезапуска IDE.
 */
export class CliUpdatesService {
  private updates: CliUpdates = {}
  private timers: NodeJS.Timeout[] = []
  private lineAt = 0

  constructor(
    private readonly subjects: readonly CliSubject[],
    private readonly host: CliUpdatesHost,
  ) {}

  get(): CliUpdates {
    return this.updates
  }

  /** Проверки по расписанию: первая чуть погодя, дальше - раз в шесть часов. */
  start(): void {
    this.timers.push(
      setTimeout(() => void this.check(), FIRST_CHECK_MS),
      setInterval(() => void this.check(), CHECK_EVERY_MS),
    )
  }

  stop(): void {
    for (const timer of this.timers) clearTimeout(timer)
    this.timers = []
  }

  /** Спросить про все CLI разом; сбой одного не мешает остальным. */
  async check(): Promise<void> {
    await Promise.allSettled(this.subjects.map((subject) => this.checkOne(subject)))
  }

  /** Обновить CLI провайдера: только если есть что ставить, и не второй раз поверх идущего. */
  run(provider: ProviderId): CliUpdates {
    const update = this.updates[provider]
    const subject = this.subjects.find((one) => one.provider === provider)

    if (!update || !subject || (update.phase !== 'available' && update.phase !== 'failed')) {
      return this.updates
    }

    this.put({ ...update, phase: 'updating', line: '' })
    void this.install(subject, update)

    return this.updates
  }

  /** Убрать «готово»: остальное плашка держит, пока оно правда. */
  dismiss(provider: ProviderId): CliUpdates {
    if (this.updates[provider]?.phase === 'done') this.drop(provider)

    return this.updates
  }

  private async checkOne(subject: CliSubject): Promise<void> {
    const { provider } = subject
    const shown = this.updates[provider]

    if (shown?.phase === 'updating') return

    const found = await this.found(subject)
    const latest = found ? await found.source.latest(this.host.fetchText, found.installed) : null

    // Свежий ответ не пришёл (CLI нет, сеть) - «готово» и сбой остаются, старое «есть версия» - нет.
    if (!found || !latest || this.updates[provider]?.phase === 'updating') {
      if (shown?.phase === 'available') this.drop(provider)

      return
    }

    if (!isNewer(latest, found.installed)) {
      if (shown?.phase === 'available' || shown?.phase === 'failed') this.drop(provider)

      return
    }

    if (shown?.phase === 'failed' && shown.latest === latest) return

    this.put({
      provider,
      installed: found.installed,
      latest,
      phase: 'available',
      line: '',
      command: found.source.command,
    })
  }

  /** CLI провайдера, его источник и версия; чего-то нет - null. */
  private async found(subject: CliSubject) {
    const cli = await subject.locate().catch(() => null)
    const real = cli ? await realpath(cli.binary).catch(() => cli.binary) : ''
    const source = cli ? subject.sourceFor(real) : null
    const installed = cli && source ? await this.versionOf(cli, false) : ''

    return cli && source && installed ? { cli, source, installed } : null
  }

  private async install(subject: CliSubject, update: CliUpdate): Promise<void> {
    const { provider } = update
    const found = await this.found(subject)

    if (!found) return this.put({ ...update, phase: 'failed', line: `${FAILURE_PREFIX}missing` })

    const target = await updaterTarget(found.cli, found.source)

    if (!target) return this.put({ ...update, phase: 'failed', line: `${FAILURE_PREFIX}spawn` })

    const run = this.host.run ?? runUpdater
    const end = await run(target, (line) => this.said(provider, line))
    // Итог решает версия, а не код выхода: Claude выходит с 0 и тогда, когда обновление держит
    // другой его процесс или его выключил администратор.
    const after = await this.versionOf(found.cli, Boolean(found.source.settles))

    if (isNewer(after, found.installed)) {
      const latest = isNewer(after, update.latest) ? after : update.latest

      return this.put({ ...update, installed: after, latest, phase: 'done', line: '' })
    }

    this.put({ ...update, phase: 'failed', line: failureLine(end) })
  }

  /** Строка установщика - окну, не чаще LINE_EVERY_MS: остальные всё равно не успели бы прочесть. */
  private said(provider: ProviderId, line: string) {
    const update = this.updates[provider]
    const now = Date.now()

    if (update?.phase !== 'updating' || now - this.lineAt < LINE_EVERY_MS) return

    this.lineAt = now
    this.put({ ...update, line })
  }

  private versionOf(cli: FoundCli, settles: boolean): Promise<string> {
    return (this.host.versionOf ?? versionOfCli)(cli, settles).catch(() => '')
  }

  private put(update: CliUpdate) {
    this.updates = { ...this.updates, [update.provider]: update }
    this.host.onChange(this.updates)
  }

  private drop(provider: ProviderId) {
    const { [provider]: _, ...rest } = this.updates

    this.updates = rest
    this.host.onChange(this.updates)
  }
}
