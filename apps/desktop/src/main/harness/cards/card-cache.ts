import type { HarnessCard, HarnessKind, HarnessLanguage } from '@shared/harness'
import { isRecord } from '@shared/records'

import { CARD_FORMAT, CARD_KEEP_MS } from '../harness.constants'
import { hashOf } from '../scan/harness-files'
import { JsonFile } from '../../storage/json-file'
import { parseCard } from './card-prompt'

type StoredCard = { card: HarnessCard; usedAt: number }

/** Файл кэша: карточки по ключу и последняя карточка каждого элемента на каждом языке. */
type CacheFile = {
  cards: Record<string, StoredCard>
  /** `id элемента|язык` → ключ карточки: прежняя карточка изменённого элемента. */
  lastByItem: Record<string, string>
}

/**
 * Ключ карточки - содержимое, а не путь (ADR 0185): переименованный или перенесённый файл,
 * одинаковый скилл у двух провайдеров и откат правки берут уже готовую карточку. Язык и версия
 * формата - в ключе: сменили их - карточки ждут Sync, а не показываются как свежие.
 */
export const cardKey = (kind: HarnessKind, hash: string, language: HarnessLanguage): string =>
  hashOf(String(CARD_FORMAT), language, kind, hash)

const itemKey = (itemId: string, language: HarnessLanguage) => `${itemId}|${language}`

const parseFile = (value: unknown, now: number): CacheFile => {
  const raw = isRecord(value) ? value : {}
  const cards: Record<string, StoredCard> = {}

  if (isRecord(raw['cards'])) {
    for (const [key, stored] of Object.entries(raw['cards'])) {
      const card = isRecord(stored) ? parseCard(stored['card']) : null
      const usedAt = isRecord(stored) && typeof stored['usedAt'] === 'number' ? stored['usedAt'] : 0

      // Давно не нужная никому карточка уходит: файл не растёт годами.
      if (card && now - usedAt < CARD_KEEP_MS) cards[key] = { card, usedAt }
    }
  }

  const lastByItem: Record<string, string> = {}

  if (isRecord(raw['lastByItem'])) {
    for (const [item, key] of Object.entries(raw['lastByItem'])) {
      if (typeof key === 'string' && cards[key]) lastByItem[item] = key
    }
  }

  return { cards, lastByItem }
}

/**
 * Кэш карточек харнесса на диске (userData): один на машину, для всех проектов. Запись - по
 * очереди и не на каждое чтение: отметки «пользовались» копятся в памяти и уходят с ближайшей
 * записью новой карточки или раз за открытие вида.
 */
export class CardCache {
  private writing: Promise<void> = Promise.resolve()
  private dirty = false

  private constructor(
    private readonly file: JsonFile<CacheFile>,
    private readonly data: CacheFile,
  ) {}

  static async open(path: string, now = Date.now()): Promise<CardCache> {
    const file = new JsonFile<CacheFile>(path)

    return new CardCache(file, parseFile(await file.read(), now))
  }

  /** Карточка по ключу; найденная помечается нужной. */
  get(key: string, now = Date.now()): HarnessCard | null {
    const stored = this.data.cards[key]

    if (!stored) return null

    if (now - stored.usedAt > CARD_KEEP_MS / 4) {
      stored.usedAt = now
      this.dirty = true
    }

    return stored.card
  }

  /** Ключ последней карточки элемента на этом языке: она видна, пока изменённый ждёт Sync. */
  lastOf(itemId: string, language: HarnessLanguage): string | null {
    return this.data.lastByItem[itemKey(itemId, language)] ?? null
  }

  /** Новая карточка и элементы, которым она теперь принадлежит. */
  put(key: string, card: HarnessCard, itemIds: readonly string[], language: HarnessLanguage): void {
    this.data.cards[key] = { card, usedAt: Date.now() }

    for (const id of itemIds) this.data.lastByItem[itemKey(id, language)] = key

    this.dirty = true
  }

  /** Записать накопленное; ничего не менялось - файл не трогается. */
  flush(): Promise<void> {
    if (!this.dirty) return this.writing

    this.dirty = false
    this.writing = this.writing
      .catch(() => undefined)
      .then(() => this.file.write(this.data))
      .catch((error: unknown) => console.warn('[harness] cards were not saved:', error))

    return this.writing
  }
}
