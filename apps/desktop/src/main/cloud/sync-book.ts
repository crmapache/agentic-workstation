import { randomUUID } from 'node:crypto'

import type { CloudBook } from './cloud-books'
import type { PulledRecord, OutgoingRecord } from './cloud-sync'
import { EditClock } from './edit-clock'
import type { SyncRecord } from './sync-records'
import { stampsOf, sameRecords, decodeRecord, encodeRecord, mergeRecords } from './sync-records'

/**
 * Запись книги в памяти: запись, версия облака и метка «не отправлено». here - человек оставил её
 * только на этом компьютере (ADR 0276): в облако не уходит ни она, ни то, что на неё ссылается.
 */
export type SyncEntry<K extends string> = {
  record: SyncRecord<K>
  rev: number
  dirty: boolean
  here?: true
}

/** Аккаунт облака, к которому относятся версии и курсор: другой ключ - всё заново. */
export type SyncState = { account: string | null; cursor: number }

/** Чья перемена: своя правка (её надо отправить) или пришедшая из облака. */
export type SyncChange = 'local' | 'remote'

const SAVE_DELAY_MS = 300

/** Хвост отметки поля, которое перевёл convert: в отметках часов этого знака нет, и он старше всех их знаков. */
const CONVERTED = '~'

/**
 * Книга облака (ADR 0102, 0168, 0208): записи с отметками часов, версии облака, курсор забора и
 * правила синхронизации - одни на все книги. Своя правка ставит полю отметку и метку «не
 * отправлено»; запись из облака сливается по полю. Запись с тем же id другого вида пропускается:
 * вид записи не меняется, такое бывает только у битой записи. Книга-наследник держит только своё -
 * виды записей, формат файла и данные этого компьютера; снимок для диска даёт её snapshot, пишет
 * общая книга - отложенно и по очереди.
 */
export abstract class SyncBook<
  K extends string,
  S extends SyncState,
  C extends string = SyncChange,
> implements CloudBook {
  readonly clock: EditClock
  private saving: ReturnType<typeof setTimeout> | null = null
  private writing: Promise<void> = Promise.resolve()
  private readonly listeners = new Set<(change: C | SyncChange) => void>()

  protected constructor(
    protected readonly entries: Map<string, SyncEntry<K>>,
    protected readonly state: S,
    /** Виды записей книги: чужие виды аккаунта книга пропускает, а облако сверяет, что виды книг не пересекаются. */
    readonly kinds: readonly K[],
    node: string,
    now: () => number,
  ) {
    this.clock = new EditClock(node, now)

    for (const entry of entries.values()) {
      for (const stamp of stampsOf(entry.record)) this.clock.observe(stamp)
    }
  }

  /** Подписка на перемены; local - своя правка, её надо отправить. Возвращает отписку. */
  onChange(listener: (change: C | SyncChange) => void): () => void {
    this.listeners.add(listener)

    return () => this.listeners.delete(listener)
  }

  /**
   * Новая запись вида kind; возвращает её id. id - свой, когда запись называет то, что уже лежит
   * под этим id (файл комментария трекера в своей папке, ADR 0236); занятый id - ошибка.
   */
  protected add(
    kind: K,
    values: Record<string, unknown>,
    silent = false,
    id: string = randomUUID(),
  ): string {
    if (this.entries.has(id)) throw new Error(`запись ${id} уже есть`)

    this.entries.set(id, { record: { id, kind, fields: {} }, rev: 0, dirty: true })
    this.write(id, values, silent)

    return id
  }

  /**
   * Правка полей записи. Поле с тем же значением новой отметки не получает: иначе пустая правка
   * перебила бы настоящую правку другого компьютера. silent - без слушателей (пачка правок
   * заканчивается одним changed). Возвращает, поменялось ли что-то.
   */
  write(id: string, values: Record<string, unknown>, silent = false): boolean {
    const entry = this.entries.get(id)

    if (!entry) return false

    let changed = false

    for (const [name, value] of Object.entries(values)) {
      if (value === undefined) continue

      const current = entry.record.fields[name]

      if (current && JSON.stringify(current[0]) === JSON.stringify(value)) continue

      entry.record.fields[name] = [value, this.clock.tick()]
      changed = true
    }

    if (changed) {
      entry.dirty = true
      if (!silent) this.changed('local')
    }

    return changed
  }

  /** Сообщить о пачке тихих правок разом: одна перерисовка и одна отправка вместо десятка. */
  commit() {
    this.changed('local')
  }

  /**
   * Перевод записи прежней версии IDE в новый вид (ADR 0289) - не правка человека. Отметка поля -
   * прежняя с хвостом: позже неё самой, но раньше любой настоящей правки. Поэтому перевод на
   * компьютере с устаревшей копией не затирает того, что на другом уже переставили, а два
   * компьютера, переводя одну запись, пишут одно и то же. У нового поля отметка - от самой поздней
   * у записи. Слушателей не зовёт: пачка заканчивается одним changed. Возвращает, поменялось ли
   * что-то.
   */
  convert(id: string, values: Record<string, unknown>): boolean {
    const entry = this.entries.get(id)

    if (!entry) return false

    const { fields } = entry.record
    const latest = stampsOf(entry.record).reduce((last, one) => (one > last ? one : last), '')
    let changed = false

    for (const [name, value] of Object.entries(values)) {
      const current = fields[name]

      if (current && JSON.stringify(current[0]) === JSON.stringify(value)) continue

      fields[name] = [value, `${current?.[1] ?? latest}${CONVERTED}`]
      changed = true
    }

    if (changed) entry.dirty = true

    return changed
  }

  /**
   * Запись, на которую раскладывается прежняя (второй лист из одного проекта, ADR 0289): id и
   * отметки выводятся из той, откуда она взята, - два компьютера заводят одну и ту же. Уже есть -
   * не трогается. Слушателей не зовёт, как convert.
   */
  adopt(kind: K, id: string, values: Record<string, unknown>, sourceId: string) {
    const source = this.entries.get(sourceId)

    if (!source || this.entries.has(id)) return

    const stamp = stampsOf(source.record).reduce((last, one) => (one > last ? one : last), '')
    const fields = Object.fromEntries(
      Object.entries(values).map(([name, value]) => [name, [value, `${stamp}${CONVERTED}`]]),
    ) as SyncRecord['fields']

    this.entries.set(id, {
      record: { id, kind, fields },
      rev: 0,
      dirty: true,
      ...(source.here && { here: true }),
    })
  }

  /**
   * Правка, сделанная в другой записи и перенесённая в эту с её же отметкой (подзадача, ставшая
   * карточкой, ADR 0296): спорит со здешними по времени, как при слиянии, и у двух компьютеров
   * выходит одно и то же. Слушателей не зовёт, как convert. Возвращает, поменялось ли что-то.
   */
  carry(id: string, fields: SyncRecord['fields']): boolean {
    const entry = this.entries.get(id)

    if (!entry) return false

    const merged = mergeRecords(entry.record, { id, kind: entry.record.kind, fields })

    if (sameRecords(entry.record, merged)) return false

    Object.assign(entry.record.fields, merged.fields)
    entry.dirty = true

    return true
  }

  // --- облако -------------------------------------------------------------------------------

  get account(): string | null {
    return this.state.account
  }

  get cursor(): number {
    return this.state.cursor
  }

  set cursor(value: number) {
    this.state.cursor = value
    this.save()
  }

  /** Книга живёт в этом аккаунте: версии и курсор - его. */
  belongsTo(account: string): boolean {
    return this.state.account === account
  }

  /** Сколько своих правок ещё не в облаке. */
  get pending(): number {
    return this.leaving().length
  }

  /**
   * Запись остаётся на этом компьютере: она сама или то, на что она ссылается (карточка → группа →
   * проект), оставлено здесь. Считается по ссылкам, а не отметкой на каждой: перенесли карточку на
   * доску аккаунта - уехала и она, а новая карточка на оставленной доске остаётся с ней.
   */
  isLocal(id: string): boolean {
    return this.localCheck()(id)
  }

  /** То же для многих записей разом: ссылки обходятся один раз. */
  locality(): (id: string) => boolean {
    return this.localCheck()
  }

  outgoing(): OutgoingRecord[] {
    return this.leaving().map((entry) => ({
      id: entry.record.id,
      baseRev: entry.rev,
      text: encodeRecord(entry.record),
    }))
  }

  /** Облако приняло запись: новая версия; если пока шёл запрос записи не правили - отправлена. */
  acknowledge(id: string, rev: number, text: string) {
    const entry = this.entries.get(id)

    if (!entry) return

    entry.rev = rev
    if (encodeRecord(entry.record) === text) entry.dirty = false
    this.save()
  }

  /** Записи из облака: свои виды слить со своими, чужие (другой книги) пропустить. */
  absorb(pulled: readonly PulledRecord[]) {
    let changed = false

    for (const item of pulled) {
      const remote = decodeRecord(item.id, item.text, (kind): kind is K =>
        this.kinds.some((own) => own === kind),
      )

      if (!remote) continue

      const entry = this.entries.get(item.id)

      // Тот же id другим видом бывает только у битой записи: вид записи не меняется.
      if (entry && entry.record.kind !== remote.kind) continue

      for (const stamp of stampsOf(remote)) this.clock.observe(stamp)

      const merged = entry ? mergeRecords(entry.record, remote) : remote

      if (entry && sameRecords(entry.record, merged) && entry.rev === item.rev && !entry.dirty)
        continue

      // Своё новее облачного - запись снова к отправке.
      this.entries.set(item.id, {
        record: merged,
        rev: item.rev,
        dirty: !sameRecords(merged, remote),
      })
      changed = true
    }

    if (changed) this.changed('remote')
    else this.save()
  }

  /** Облако спорит о версии, которую эта машина уже видела: записать поверх неё. */
  rebase(id: string, rev: number) {
    const entry = this.entries.get(id)

    if (!entry) return

    entry.rev = rev
    this.save()
  }

  /**
   * Всё своё - к отправке заново, забор - с начала: другой аккаунт или облако, откатившееся
   * назад (поднятое из бэкапа), - иначе записи, которых там больше нет, туда не вернутся.
   */
  restart() {
    for (const entry of this.entries.values()) {
      entry.rev = 0
      entry.dirty = true
    }

    this.state.cursor = 0
    this.changed('local')
  }

  /**
   * Другой аккаунт: всё своё уйдёт в него заново, забор - с начала. keepHere - своё остаётся на этом
   * компьютере: книга живёт в новом аккаунте, а прежние записи в него не уходят.
   */
  switchAccount(account: string, keepHere?: (book: CloudBook) => boolean) {
    this.state.account = account

    if (keepHere?.(this)) for (const entry of this.entries.values()) entry.here = true

    this.restart()
  }

  /** Свои неотправленные записи - кроме тех, что остаются здесь. */
  private leaving(): SyncEntry<K>[] {
    const isLocal = this.localCheck()

    return [...this.entries.values()].filter((entry) => entry.dirty && !isLocal(entry.record.id))
  }

  private localCheck(): (id: string) => boolean {
    if (![...this.entries.values()].some((entry) => entry.here)) return () => false

    const known = new Map<string, boolean>()
    const check = (id: string): boolean => {
      const entry = this.entries.get(id)
      const memo = known.get(id)

      if (!entry || memo !== undefined) return memo ?? false

      // Круг ссылок сам по себе никого здесь не держит.
      known.set(id, false)

      const isRoot = !this.linksOf(entry).some((link) => this.entries.has(link))
      const isHere = isRoot ? entry.here === true : this.linksOf(entry).some(check)

      known.set(id, isHere)

      return isHere
    }

    return check
  }

  /**
   * На что запись ссылается: строки полей, совпавшие с id записей этой книги. Книга, где записи ссылаются
   * друг на друга по кругу, называет одного родителя сама.
   */
  protected linksOf(entry: SyncEntry<K>): string[] {
    return Object.values(entry.record.fields).flatMap(([value]) =>
      typeof value === 'string' && value !== entry.record.id ? [value] : [],
    )
  }

  // --- диск ---------------------------------------------------------------------------------

  /** Записать на диск сейчас (выход из IDE). */
  async flush() {
    if (this.saving) {
      clearTimeout(this.saving)
      this.saving = null
      this.writeOut()
    }

    await this.writing
  }

  /** Перемена: на диск отложенно и слушателям сразу. */
  protected changed(change: C | SyncChange) {
    this.save()

    for (const listener of this.listeners) listener(change)
  }

  /** Записать на диск через SAVE_DELAY_MS: пачка правок ложится одной записью. */
  protected save() {
    if (this.saving) return

    this.saving = setTimeout(() => {
      this.saving = null
      this.writeOut()
    }, SAVE_DELAY_MS)
  }

  /**
   * Снимок книги для диска, собранный сейчас, и как его записать; null - писать нельзя (нет
   * шифрования). Запись идёт по очереди после прежней.
   */
  protected abstract snapshot(): { write: () => Promise<void> | void; label: string } | null

  private writeOut() {
    const out = this.snapshot()

    if (!out) return

    this.writing = this.writing
      .then(out.write)
      .catch((error: unknown) => console.warn(`[${out.label}] книга не записалась`, error))
  }
}
