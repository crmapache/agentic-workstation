import type { SyncGroup, ElsewhereProject, SettingsSyncState } from '@shared/settings-sync'
import { SYNC_GROUPS } from '@shared/settings-sync'

import type { JsonFile } from '../storage/json-file'
import type { SettingValue, SettingSource } from './setting-source'
import { keyOf, NOTHING, storedOf } from './settings-agreement'
import type { StoredSettingsSync } from './settings-agreement'
import type { AccountValue, SettingsBook } from './settings-book'
import { accountValues, writeAccountValue } from './settings-book'

export type SettingsSyncOptions = {
  book: SettingsBook
  file: JsonFile<StoredSettingsSync>
  onState: (state: SettingsSyncState) => void
}

/** Что синхронизировать: службы IDE поднимаются позже облака. */
export type SettingsSources = {
  sources: readonly SettingSource[]
  /** Перед сверкой: узнать то, что меняется не настройкой (origin проектов). */
  prepare: () => Promise<void>
  /** Проекты аккаунта, которых здесь нет. */
  elsewhere: (values: ReadonlyMap<string, SettingValue>) => ElsewhereProject[]
}

/** Пачка правок (потянули ползунок) уходит одной сверкой. */
const TOUCH_DELAY_MS = 400

/**
 * Настройки между компьютерами аккаунта (ADR 0280). Сверка одна на все случаи - своя правка, правка с
 * другого компьютера, запуск, вход, включённая группа: у каждого имени сравниваются здешнее значение, значение
 * аккаунта и то, на чём они сошлись в прошлый раз. Изменилось здесь - уходит в аккаунт, в аккаунте -
 * ставится здесь. Ещё ни разу не сходились (вход, включили группу) - прав аккаунт, а здешнее помнится и
 * возвращается кнопкой.
 */
export class SettingsSync {
  private account: string | null = null
  private isFresh = false
  private running: Promise<void> = Promise.resolve()
  private timer: ReturnType<typeof setTimeout> | null = null
  private setup: SettingsSources | null = null
  private elsewhere: ElsewhereProject[] = []
  private hasNews = false
  private told = ''
  /**
   * Значения аккаунта, которых эта IDE не приняла: настройка из версии новее. Соглашения о них нет - иначе
   * после обновления здешнее «по умолчанию» сошло бы за правку. Помнится до перезапуска.
   */
  private readonly refused = new Map<string, string>()

  private constructor(
    private readonly options: SettingsSyncOptions,
    private readonly stored: StoredSettingsSync,
  ) {
    options.book.onChange((change) => {
      if (change === 'remote') this.touch()
    })
  }

  static async load(options: SettingsSyncOptions): Promise<SettingsSync> {
    return new SettingsSync(options, storedOf(await options.file.read()))
  }

  state(): SettingsSyncState {
    return {
      isActive: this.isJoined,
      groups: Object.fromEntries(
        SYNC_GROUPS.map((group) => [group, this.isOn(group)]),
      ) as SettingsSyncState['groups'],
      replaced: Object.keys(this.stored.replaced).length,
      elsewhere: this.elsewhere,
    }
  }

  /** Службы IDE готовы: с этого момента настройки ездят. */
  connect(setup: SettingsSources) {
    this.setup = setup
    this.touch()
  }

  /** Аккаунт, с которым синхронизируется этот компьютер; null - вышли или синхронизация выключена. */
  setAccount(account: string | null) {
    if (account === this.account) return

    this.account = account
    this.isFresh = false
    // Вышли или вошли в другой: сошедшееся с прежним аккаунтом больше ничего не значит.
    if (this.stored.joined !== account) this.forget(null)

    this.touch()
  }

  /** Книги сверены с облаком: видно всё, что в аккаунте есть. До этого новое имя могло быть и его. */
  synced() {
    this.isFresh = true
    this.touch()
  }

  /** Что-то поменялось здесь или пришло: сверить чуть погодя, пачкой. */
  touch() {
    // Не «когда стихнут»: пока тянут ползунок или идёт звонок, сверка всё равно идёт своим шагом.
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = null
      void this.settle()
    }, TOUCH_DELAY_MS)
  }

  /** Сверить сейчас; параллельные просьбы идут по очереди. */
  settle(): Promise<void> {
    this.running = this.running
      .then(() => this.run())
      .catch((error: unknown) => console.warn('[settings-sync] сверка не удалась:', error))

    return this.running
  }

  async setGroup(group: SyncGroup, isOn: boolean) {
    this.stored.groups[group] = isOn
    // Выключенная группа живёт своей жизнью: включат снова - она сойдётся с аккаунтом заново.
    if (!isOn) this.forget(group)
    await this.settle()
    this.tell()
  }

  /** Вернуть здешние настройки, которые заменил аккаунт: они уйдут в него и на другие компьютеры. */
  async restore() {
    const { replaced } = this.stored
    this.stored.replaced = {}
    for (const source of this.sources) {
      const mine = Object.entries(replaced).filter(([name]) => name.startsWith(source.prefix))
      if (mine.length > 0) await source.apply(new Map(mine))
    }
    await this.settle()
    this.tell()
  }

  /** Настройки аккаунта подошли: прежние здешние больше не нужны. */
  async keep() {
    this.stored.replaced = {}
    await this.save()
    this.tell()
  }

  /** Убрать имя из аккаунта (проект с другого компьютера больше не предлагать). */
  async drop(name: string) {
    writeAccountValue(
      this.options.book,
      name,
      accountValues(this.options.book).get(name),
      undefined,
    )
    this.options.book.commit()
    await this.settle()
  }

  /** Выход из IDE: последняя правка доходит до книги. */
  async close() {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = null
      void this.settle()
    }
    await this.running
  }

  private get sources(): readonly SettingSource[] {
    return this.setup?.sources ?? []
  }

  private get isJoined(): boolean {
    return this.account !== null && this.stored.joined === this.account
  }

  private isOn(group: SyncGroup): boolean {
    return this.stored.groups[group] ?? true
  }

  /** Забыть, на чём сошлись: по группе или, когда сменился аккаунт, целиком. */
  private forget(group: SyncGroup | null) {
    if (!group) {
      // Заменённые здешние остаются: вернуть их можно и после выхода.
      Object.assign(this.stored, { joined: null, agreed: {} })
      this.refused.clear()

      return
    }
    const names = this.sources
      .filter((source) => source.group === group)
      .map((source) => source.prefix)

    for (const name of Object.keys(this.stored.agreed)) {
      if (names.some((prefix) => name.startsWith(prefix))) delete this.stored.agreed[name]
    }
  }

  private async run() {
    // Аккаунта за этим компьютером нет: что приехало с прежним и своим не стало, в другой не поедет.
    if (this.stored.joined === null) for (const source of this.sources) await source.leave?.()
    if (!this.setup || this.account === null || (!this.isJoined && !this.isFresh))
      return this.tell()

    await this.setup.prepare()
    const before = JSON.stringify(this.stored)
    const values = accountValues(this.options.book)

    for (const source of this.sources) {
      if (this.isOn(source.group)) await this.reconcile(source, values)
    }
    this.stored.joined = this.account
    if (this.hasNews) {
      this.options.book.commit()
      // Книга на диске раньше соглашения: упади IDE между ними - правка дойдёт, а не пропадёт.
      await this.options.book.flush()
    }
    this.hasNews = false
    if (JSON.stringify(this.stored) !== before) await this.save()
    if (this.options.book.keepsOwn) this.options.book.settleOwn()
    this.tell()
  }

  private async reconcile(source: SettingSource, values: ReadonlyMap<string, AccountValue>) {
    const here = await source.read()
    const names = new Set(
      [...Object.keys(here), ...values.keys(), ...Object.keys(this.stored.agreed)].filter(
        (name) => name.startsWith(source.prefix) && (source.knows?.(name) ?? true),
      ),
    )
    const incoming = new Map<string, SettingValue | undefined>()
    const firsts = new Set<string>()

    for (const name of names) {
      const known = values.get(name)
      const own = keyOf(here[name])
      const theirs = keyOf(known?.value)
      const place = source.place?.(name)
      const past = this.stored.agreed[name]
      const agreed = past?.place === place ? past : undefined
      const agree = (here: string, account: string) => {
        this.stored.agreed[name] = { here, account, ...(place !== undefined && { place }) }
      }
      if (this.refused.get(name) === theirs && own === NOTHING) continue
      // Ни разу не сходились: имени в аккаунте нет или его удалили без нас - оно наше, есть - прав аккаунт.
      const isOnlyHere = theirs === NOTHING && own !== NOTHING
      if (!agreed && isOnlyHere && this.options.book.keepsOwn) agree(own, theirs)
      else if (agreed ? own !== agreed.here : isOnlyHere) {
        if (own !== theirs) {
          writeAccountValue(this.options.book, name, known, here[name])
          this.hasNews = true
        }
        agree(own, own)
      } else if (known && theirs !== (agreed?.account ?? own)) {
        incoming.set(name, known.value)
        if (!agreed || agreed.account === NOTHING) firsts.add(name)
      } else if (known && !agreed) agree(own, theirs)
    }
    if (incoming.size === 0) return

    await source.apply(incoming)
    // Разбор мог принять не всё (IDE другой версии): сошлись на том, что вышло, - иначе две версии
    // правили бы друг за другом без конца.
    const after = await source.read()
    for (const [name, value] of incoming) {
      const mine = here[name]
      const place = source.place?.(name)
      if (value !== undefined && after[name] === undefined) {
        this.refused.set(name, keyOf(value))
        delete this.stored.agreed[name]
        continue
      }
      this.stored.agreed[name] = {
        here: keyOf(after[name]),
        account: keyOf(value),
        ...(place !== undefined && { place }),
      }
      // Самое первое здешнее: второй вход подряд его не затирает.
      if (firsts.has(name) && mine !== undefined && keyOf(after[name]) !== keyOf(mine))
        this.stored.replaced[name] ??= mine
    }
  }

  private tell() {
    const values = new Map<string, SettingValue>()
    if (this.isJoined && this.isOn('projects')) {
      for (const [name, { value }] of accountValues(this.options.book))
        if (value !== undefined) values.set(name, value)
    }
    this.elsewhere = this.setup?.elsewhere(values) ?? []
    const state = this.state()
    const text = JSON.stringify(state)
    if (text === this.told) return

    this.told = text
    this.options.onState(state)
  }

  private save(): Promise<void> {
    return this.options.file
      .write(this.stored)
      .catch((error: unknown) => console.warn('[settings-sync] не записалось:', error))
  }
}
