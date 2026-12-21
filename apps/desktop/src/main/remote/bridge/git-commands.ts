import type { CommitPushResult } from '@shared/commit-push'
import type { FileRead } from '@shared/fs'
import type { GitChange, GitHeadFile } from '@shared/git'

import type { Command } from '@agentic-workstation/remote-protocol/commands'
import type {
  GitDiffWire,
  CommitPushWire,
  GitChangesWire,
} from '@agentic-workstation/remote-protocol/git-wire-types'

import type { BridgePorts } from './bridge-ports'
import type { Outcome } from './command-ledger'
import type { GitSources } from './desk-ports'
import type { Redact } from './fit'
import { sizeOf, redactStrings } from './fit'
import { fitDiff, diffLines } from './git-diff-wire'
import { done, fail } from './outcomes'
import type { ProjectKeys } from './project-keys'
import { READ_BUDGET } from './reads-fit'

export type GitCommand = Extract<Command, { name: `git.${string}` }>

/** Отказ IDE, у которой стола ещё нет. */
const NOT_READY = 'notSupported'

/** Сторона разницы: текст, пустая (файла в ней нет) или почему её не показать. */
type Side = { text: string } | 'binary' | 'tooBig' | 'failed'

const headSide = (file: GitHeadFile): Side =>
  file.kind === 'text'
    ? { text: file.text }
    : file.kind === 'missing'
      ? { text: '' }
      : file.kind === 'binary'
        ? 'binary'
        : file.kind === 'tooLarge'
          ? 'tooBig'
          : 'failed'

const workSide = (file: FileRead): Side =>
  file.kind === 'text'
    ? { text: file.text }
    : file.kind === 'missing'
      ? { text: '' }
      : file.kind === 'binary'
        ? 'binary'
        : file.kind === 'tooLarge'
          ? 'tooBig'
          : 'failed'

/** Итог Commit and push окна - формой провода; сообщение и слова git - без папок машины. */
const commitWire = (result: CommitPushResult, redact: Redact): CommitPushWire => {
  const wire: CommitPushWire =
    result.outcome === 'failed'
      ? { outcome: 'failed', stage: result.stage, message: '', details: result.details }
      : {
          outcome: result.outcome,
          stage: '',
          message: result.message,
          details: result.outcome === 'pushed' ? result.summary : result.details,
        }

  return redactStrings(wire, redact) as CommitPushWire
}

/**
 * Изменения проекта с телефона (ADR 0261): список с последнего коммита, разница одного файла и
 * Commit and push - тем же сервисом статуса и той же кнопкой, что у окна. Файл разницы ищется в
 * свежем списке изменений, а не открывается по присланному пути: телефон видит только изменённое.
 */
export class GitCommands {
  constructor(
    private readonly ports: BridgePorts,
    private readonly keys: () => ProjectKeys,
    private readonly redact: () => Redact,
  ) {}

  async run(command: GitCommand): Promise<Outcome> {
    const git = this.ports.desk?.sources?.git

    if (!git) return fail('refused', NOT_READY)

    const keys = this.keys()
    const path = keys.openPathOf(command.args.projectKey)

    // Изменения - вид открытого проекта, как у окна: закрытый не читается.
    if (!path) return fail(keys.pathOf(command.args.projectKey) ? 'notOpen' : 'notFound')

    switch (command.name) {
      case 'git.changes':
        return done(await this.changes(git, path))
      case 'git.diff':
        return this.diff(git, path, command.args.path)
      case 'git.commitPush':
        return done(commitWire(await git.commitPush(path), this.redact()))
    }
  }

  /** Список: ветка и сколько не ушло, файлы, счёт строк проекта; не влезло в кадр - cut. */
  private async changes(git: GitSources, rootPath: string): Promise<GitChangesWire> {
    const [changes, stats, head, push] = await Promise.all([
      git.changes(rootPath),
      git.lineStats(rootPath),
      git.head(rootPath),
      git.pushInfo(rootPath),
    ])
    const place = head
      ? {
          branch: head.kind === 'branch' ? head.name : null,
          commit: head.kind === 'detached' ? head.commit : null,
          ahead: push?.ahead ?? null,
        }
      : null

    if (changes.kind !== 'listed') {
      return { state: changes.kind, place, files: [], added: 0, deleted: 0, cut: false }
    }

    // Строки по файлам git отдельно не считает (счёт шапки - по проекту целиком): у файла их нет.
    const files = changes.files.map(({ path, kind, origin }) => ({
      path,
      kind,
      origin,
      added: null,
      deleted: null,
    }))
    const wire: GitChangesWire = {
      state: 'listed',
      place,
      files: redactStrings(files, this.redact()) as GitChangesWire['files'],
      added: stats?.added ?? 0,
      deleted: stats?.deleted ?? 0,
      cut: changes.truncated,
    }
    const kept = [...wire.files]

    while (kept.length > 0 && sizeOf({ ...wire, files: kept }) > READ_BUDGET) kept.pop()

    return { ...wire, files: kept, cut: wire.cut || kept.length < wire.files.length }
  }

  private async diff(git: GitSources, rootPath: string, path: string): Promise<Outcome> {
    const changes = await git.changes(rootPath)
    const change: GitChange | undefined =
      changes.kind === 'listed' ? changes.files.find((one) => one.path === path) : undefined

    if (!change) return done(this.gone(path))

    const [head, work] = await Promise.all([
      change.kind === 'added' || change.kind === 'untracked'
        ? Promise.resolve<Side>({ text: '' })
        : git.headFile(rootPath, change.origin ?? change.path).then(headSide),
      change.kind === 'deleted'
        ? Promise.resolve<Side>({ text: '' })
        : git.workingFile(rootPath, change.path).then(workSide),
    ])

    if (head === 'failed' || work === 'failed') return fail('failed')

    if (typeof head === 'string' || typeof work === 'string') {
      const state = head === 'binary' || work === 'binary' ? 'binary' : 'tooBig'

      return done({ path, state, lines: [], cut: false } satisfies GitDiffWire)
    }

    const lines = diffLines(head.text, work.text)

    if (!lines) return done({ path, state: 'tooBig', lines: [], cut: false } satisfies GitDiffWire)

    return done(fitDiff({ path, state: 'text', lines, cut: false }, READ_BUDGET, this.redact()))
  }

  /** Файла уже нет в изменениях (закоммитили, откатили): телефон скажет, а не покажет пустоту. */
  private gone(path: string): GitDiffWire {
    return { path, state: 'gone', lines: [], cut: false }
  }
}
