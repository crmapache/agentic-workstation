import { randomInt, randomUUID } from 'node:crypto'

import { generatePassword, DEFAULT_PASSWORD_RECIPE } from '@shared/secret-password'
import { siteMatches } from '@shared/secret-sites'
import type { SecretUsePurpose } from '@shared/secrets'

import type { FieldKind } from '../computer/key-target'
import { draftValues } from './secret-drafts'
import { folderViewOf, folderOfEntry } from './secret-folders'
import type { SecretEntry } from './secret-records'
import { aiEntryOf, pickField, fieldNamesOf } from './secret-views'
import type { PickedField } from './secret-views'
import type { SecretsService } from './secrets-service'

/** Отказ, понятный модели: текст уходит ей как есть. Значений секретов в нём нет никогда. */
export class SecretError extends Error {}

/**
 * Кто зовёт: проект и разговор процесса шлюза. only - процесс с допуском (чтение календаря,
 * ADR 0177): ему открыты только эти записи, по id, и мимо проекта; who - его имя для журнала и
 * карточки, у разговора без вкладки имени нет.
 */
export type SecretCaller = {
  projectPath: string
  conversationId: string | null
  only?: readonly string[] | undefined
  who?: string | undefined
}

/**
 * Поле на экране, куда идёт секрет (Computer Use, ADR 0173): что оно делает с набранным, id
 * приложения (bundle id мака, путь программы Windows; null - не узнать) и его имя для людей.
 */
export type ScreenField = { field: FieldKind; app: string | null; appName: string }

/** Куда секрет пойдёт: страница (её адрес - для проверки сайта), экран, команда. */
export type SecretUseRequest = {
  purpose: Exclude<SecretUsePurpose, 'copy'>
  where: string
  /** Адрес страницы, куда идёт секрет: пароль входа - только на сайт записи. */
  pageUrl?: string | undefined
  /**
   * Поле на экране. Не прячет набранное или IDE его не прочла - секрет только после «да»
   * человека, одной карточкой с вопросом доступа: иначе модель увидит его на следующем снимке.
   */
  screen?: ScreenField | undefined
}

/** Почему спрашиваем про поле на экране, которое может показать секрет модели. */
const reasonOf = (screen: ScreenField): string =>
  screen.field === 'shows'
    ? 'The field on screen does not hide what is typed, so the AI would see the value on its next screenshot.'
    : `The IDE cannot tell whether this field in ${screen.appName || 'this app'} hides what is typed. ` +
      'If it shows the value, the AI sees it on its next screenshot.'

export type SecretRef = { entry: string; field: string }

/**
 * Вопрос человеку карточкой уведомлений; ответ - value нажатой «разрешить» или null. reason -
 * почему спрашиваем, если не по доступу записи (поле на экране может показать набранное);
 * remember - можно ли ответить «в этом чате» (ADR 0173).
 */
export type SecretAsk = (
  ask: {
    caller: SecretCaller
    who: string
    title: string
    detail: string
    reason?: string
    remember: boolean
  },
  signal: AbortSignal,
) => Promise<string | null>

/** Значение для подстановки; asked - человека спрашивали карточкой (его нажатия - ответ). */
export type ResolvedSecret = PickedField & { entry: SecretEntry; asked: boolean }

/**
 * Что ИИ может с хранилищем (ADR 0168): список без значений, подстановка по ссылке (значение
 * уходит в страницу, на экран или в команду, но не модели), новый аккаунт с паролем, которого он
 * не видит. Доступ записи: allow - сразу, ask - карточкой (ответ «на этот чат» помнится до
 * выхода), deny - отказ. Поле на экране, которое IDE не прочла, «в этом чате» разрешается для
 * своего приложения, поле с видимым текстом - каждый раз (ADR 0173). Каждое использование и отказ -
 * в журнал записи.
 */
export class SecretAccess {
  /** Ставит связка, когда поднимутся уведомления; до этого «спросить» отказывает. */
  ask: SecretAsk | null = null
  /** Имя разговора для журнала и карточки (вкладка, провайдер); ставит связка. */
  conversationName: ((conversationId: string) => string | null) | null = null
  /** Уведомление человеку «допиши запись»; ставит связка, когда поднимутся уведомления. */
  announce:
    ((caller: SecretCaller, who: string, entry: { id: string; title: string }) => void) | null =
    null
  private readonly allowedChats = new Set<string>()
  /** «В этом чате» для поля, которое IDE не прочла: разговор, запись и приложение (ADR 0173). */
  private readonly allowedPlaces = new Set<string>()

  constructor(
    private readonly service: SecretsService,
    private readonly now: () => number = Date.now,
  ) {}

  /** Записи без значений и папки проекта и общие: в папку ИИ кладёт новую запись по имени. */
  async list(caller: SecretCaller) {
    const folders = await this.service.folders(caller.projectPath)
    const entries = await this.service.visible(caller.projectPath)

    return {
      entries: entries.map((entry) => aiEntryOf(entry, folderOfEntry(entry, folders)?.name)),
      folders: [...folders.values()].map(folderViewOf).map(({ name, scope }) => ({ name, scope })),
    }
  }

  /** Значение поля записи для подстановки - после всех проверок доступа. */
  async resolve(
    caller: SecretCaller,
    ref: SecretRef,
    use: SecretUseRequest,
    signal: AbortSignal,
  ): Promise<ResolvedSecret> {
    const entry = await this.entryOf(caller, ref.entry)
    const picked = pickField(entry, ref.field, this.now())

    if (!picked) {
      const names = fieldNamesOf(entry)

      throw new SecretError(
        `"${entry.title}" has no filled field "${ref.field}". It has: ${names.join(', ') || 'nothing filled yet'}.`,
      )
    }

    const asked = await this.allow(caller, entry, picked, use, signal)

    return { ...picked, entry, asked }
  }

  /** Все заполненные переменные записи разом - одной проверкой доступа (команда с ключами). */
  async resolveVars(
    caller: SecretCaller,
    wanted: string,
    use: SecretUseRequest,
    signal: AbortSignal,
  ): Promise<Record<string, string>> {
    const entry = await this.entryOf(caller, wanted)
    const vars = entry.vars.filter((one) => one.value)

    if (!vars.length)
      throw new SecretError(`"${entry.title}" has no filled variables. Name the field to use.`)

    const label = vars.map((one) => one.name).join(', ')

    await this.allow(caller, entry, { value: '', label, secret: true }, use, signal)

    return Object.fromEntries(vars.map((one) => [one.name, one.value]))
  }

  /**
   * Новый вход с паролем от генератора: ИИ заводит аккаунт на сайте и вводит пароль ссылкой, не
   * видя его. Запись - в проект разговора или общая.
   */
  async generate(
    caller: SecretCaller,
    request: {
      title: string
      urls: string[]
      username: string
      length: number
      everywhere: boolean
      folder: string | null
    },
  ): Promise<{ id: string; title: string }> {
    const password = generatePassword(
      { ...DEFAULT_PASSWORD_RECIPE, length: request.length },
      randomInt,
    )

    return this.create(caller, { ...request, kind: 'login', password, vars: [] })
  }

  /**
   * Заготовка записи без значений: ИИ просит человека дописать ключ, а не прислать его в чат.
   * Значения человек вписывает в Vault; список покажет их имена, когда они появятся.
   */
  async prepare(
    caller: SecretCaller,
    request: {
      title: string
      kind: 'login' | 'env'
      urls: string[]
      username: string
      vars: string[]
      everywhere: boolean
      folder: string | null
    },
  ): Promise<{ id: string; title: string }> {
    const created = await this.create(caller, {
      ...request,
      password: undefined,
      vars: request.vars.map((name) => ({ id: randomUUID(), name, value: '' })),
    })

    this.announce?.(caller, this.whoOf(caller), created)

    return created
  }

  /** Кто зовёт словами журнала и карточки: процесс с допуском, вкладка разговора или «AI». */
  whoOf(caller: SecretCaller): string {
    return (
      caller.who ||
      (caller.conversationId && this.conversationName?.(caller.conversationId)) ||
      'AI'
    )
  }

  private async create(
    caller: SecretCaller,
    request: {
      title: string
      kind: 'login' | 'env'
      urls: string[]
      username: string
      password: string | undefined
      vars: { id: string; name: string; value: string }[]
      everywhere: boolean
      folder: string | null
    },
  ): Promise<{ id: string; title: string }> {
    const { book } = this.service

    if (!book.available)
      throw new SecretError('The vault cannot store anything: the system keychain is unavailable.')

    const scope = request.everywhere ? 'everywhere' : 'project'
    const place = await this.service.places.keyOf(caller.projectPath)
    const folder = request.folder
      ? await this.service.folderNamed(caller.projectPath, scope, request.folder)
      : null

    if (request.folder && !folder)
      throw new SecretError(
        `No ${scope === 'everywhere' ? 'shared' : 'project'} folder "${request.folder}". Call vault_list to see the folders, or leave "folder" out.`,
      )

    const values = draftValues(
      {
        id: null,
        scope,
        folder: folder?.id ?? null,
        kind: request.kind,
        icon: null,
        title: request.title,
        urls: request.urls,
        username: request.username,
        password: request.password,
        fields: [],
        vars: request.vars,
        access: 'allow',
      },
      null,
      place,
      this.now(),
    )

    if (!values.ok) throw new SecretError(`The entry was not saved: ${values.code}.`)

    return { id: book.create(values.values), title: request.title.trim() }
  }

  /**
   * Запись по id или названию среди видных в проекте; два с одним названием - отказ со списком.
   * Процессу с допуском видны только его записи (only), где бы они ни жили.
   */
  async entryOf(caller: SecretCaller, wanted: string): Promise<SecretEntry> {
    const { only } = caller
    const visible = only
      ? this.service.book.all().filter((entry) => !entry.deleted && only.includes(entry.id))
      : await this.service.visible(caller.projectPath)
    const byId = visible.find((entry) => entry.id === wanted)

    if (byId) return byId

    const name = wanted.trim().toLowerCase()
    const byTitle = visible.filter((entry) => entry.title.toLowerCase() === name)

    if (byTitle.length === 1 && byTitle[0]) return byTitle[0]

    if (byTitle.length > 1)
      throw new SecretError(
        `Several entries are titled "${wanted}": ${byTitle.map((entry) => entry.id).join(', ')}. Use the id.`,
      )

    throw new SecretError(
      `No vault entry "${wanted}" in this project. Call vault_list to see them.`,
    )
  }

  /** Пускает ли доступ записи и поле секрет; спрашивали человека - true. Нет - SecretError. */
  private async allow(
    caller: SecretCaller,
    entry: SecretEntry,
    picked: PickedField,
    use: SecretUseRequest,
    signal: AbortSignal,
  ): Promise<boolean> {
    const who = this.whoOf(caller)
    const log = (refused: boolean) =>
      this.service.book.addUse(entry.id, {
        at: this.now(),
        field: picked.label,
        purpose: use.purpose,
        where: use.where,
        who,
        refused,
      })
    const refuse = (text: string): never => {
      log(true)

      throw new SecretError(text)
    }

    if (entry.access === 'deny') refuse(`The person closed "${entry.title}" to AI.`)

    // Секрет входа - только на страницу сайта записи (логин и так виден модели).
    if (picked.secret && use.purpose === 'browser' && !siteMatches(entry.urls, use.pageUrl ?? ''))
      refuse(
        `"${entry.title}" belongs to ${entry.urls.join(', ')}; this page is ${use.where}. Its secrets go only to its own sites.`,
      )

    const chatKey = `${caller.conversationId ?? ''}\n${entry.id}`
    const asks = entry.access === 'ask' && !this.allowedChats.has(chatKey)
    const screen = picked.secret && use.screen?.field !== 'hides' ? use.screen : undefined
    // «В этом чате» помнится только у поля, которое IDE не прочла, и только в том же приложении:
    // поле с видимым текстом покажет секрет модели наверняка, и каждый такой раз решает человек.
    const placeKey =
      screen?.field === 'unknown' && screen.app && caller.conversationId
        ? `${chatKey}\n${screen.app}`
        : null
    const shown = screen !== undefined && !(placeKey && this.allowedPlaces.has(placeKey))

    // Доступ «спрашивать» и поле, которое может показать секрет, - один вопрос, а не две карточки.
    if (!asks && !shown) {
      log(false)

      return false
    }

    const ask =
      this.ask ?? refuse('The person must confirm this, but the IDE cannot ask right now.')
    const remember = caller.conversationId !== null && (!shown || placeKey !== null)
    const answer = await ask(
      {
        caller,
        who,
        title: `${entry.title} · ${picked.label}`,
        detail: `${use.purpose}: ${use.where}`,
        ...(shown && screen ? { reason: reasonOf(screen) } : {}),
        remember,
      },
      signal,
    )

    if (!answer)
      refuse(
        !shown
          ? `The person did not allow using "${entry.title}".`
          : screen?.field === 'shows'
            ? `The focused field shows what is typed, and the person did not allow the ${picked.label} of "${entry.title}" there. Focus the password field and try again.`
            : `The person did not allow the ${picked.label} of "${entry.title}" in a field the IDE cannot read.`,
      )

    if (answer === 'chat' && remember) {
      if (asks) this.allowedChats.add(chatKey)
      if (shown && placeKey) this.allowedPlaces.add(placeKey)
    }

    log(false)

    return true
  }
}
