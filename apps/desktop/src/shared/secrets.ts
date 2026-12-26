/**
 * Хранилище секретов (ADR 0168): логины, заметки и ключи API проекта и общие на все проекты.
 * Окно получает записи без секретных значений - пароль, код 2FA, заметку, скрытые поля и
 * значения переменных оно видит только по нажатию человека («глаз»), а ИИ - никогда: он
 * подставляет их ссылкой, и значение вставляет главный процесс.
 */

/** login - вход на сайт; note - защищённая заметка; env - ключи API переменными окружения. */
export type SecretKind = 'login' | 'note' | 'env'

export const SECRET_KINDS: readonly SecretKind[] = ['login', 'note', 'env']

/** Что ИИ может с записью: пользоваться без вопроса, спрашивать каждый раз, ничего. */
export type SecretAccess = 'allow' | 'ask' | 'deny'

export const SECRET_ACCESS: readonly SecretAccess[] = ['allow', 'ask', 'deny']

/** Новая запись - без вопроса: так решил владелец (ИИ работает, пока его нет рядом). */
export const DEFAULT_SECRET_ACCESS: SecretAccess = 'allow'

/** Где запись видна: в своём проекте или во всех (живёт в Home). */
export type SecretScope = 'project' | 'everywhere'

/**
 * Своё поле записи. Скрытое - секрет, как пароль; открытое видят окно и ИИ. filled - есть ли
 * значение: у скрытого его не видно, а телефону надо сказать «заполнено» (ADR 0260).
 */
export type SecretFieldView = {
  id: string
  name: string
  hidden: boolean
  value: string
  filled?: boolean | undefined
}

/** Переменная окружения записи ключей: имя видно, значение - нет. */
export type SecretVarView = { id: string; name: string; filled: boolean }

/**
 * Папка записей - своя у проекта и своя у общих (Home). Плоская: папок в папке нет. Запись лежит
 * в папке своего места; удалили папку - её записи остаются, без папки.
 */
export type SecretFolderView = { id: string; scope: SecretScope; name: string }

export type SecretEntryView = {
  id: string
  scope: SecretScope
  /** Папка записи (id); null - без папки, и когда её папку удалили на другом компьютере. */
  folder: string | null
  kind: SecretKind
  /** Выбранный значок (secret-icons.ts); null - подбирается сам по имени и сайту. */
  icon: string | null
  title: string
  urls: string[]
  username: string
  hasPassword: boolean
  hasTotp: boolean
  hasNote: boolean
  /** Значение скрытого поля - пусто: его открывает только «глаз». */
  fields: SecretFieldView[]
  vars: SecretVarView[]
  access: SecretAccess
  /** Отмечена звездой: на плитке она горит всегда. */
  favorite: boolean
  createdAt: number
  updatedAt: number
  /** Когда ИИ последний раз подставлял её; 0 - не подставлял на этом компьютере. */
  usedAt: number
}

/**
 * Запись ждёт человека (ADR 0260): ИИ завёл её без значений (vault_prepare) - у входа нет пароля,
 * у ключей пуста переменная. Такие телефон ставит первыми, а уведомление «впиши значения»
 * закрывается само, когда ждать больше нечего.
 */
export const awaitsValues = (
  entry: Pick<SecretEntryView, 'kind' | 'hasPassword' | 'vars'>,
): boolean =>
  (entry.kind === 'login' && !entry.hasPassword) || entry.vars.some((one) => !one.filled)

/** Чем секрет ушёл: в страницу браузера, на экран, в команду, в буфер человеком. */
export type SecretUsePurpose = 'browser' | 'screen' | 'command' | 'copy'

/** Одно использование записи - только на этом компьютере, без значения. */
export type SecretUse = {
  at: number
  /** Что подставлено словами: password, username, 2FA code, имя поля или переменной. */
  field: string
  purpose: SecretUsePurpose
  /** Куда: адрес страницы, приложение, первое слово команды. */
  where: string
  /** Кто: провайдер и вкладка разговора, или «You». */
  who: string
  /** Человек отказал в карточке или запись закрыта для ИИ. */
  refused: boolean
}

export type SecretsView = {
  projectPath: string
  /** Нет шифрования (связки ключей) - хранилище не пишет на диск ни строки. */
  available: boolean
  /** Открыт Home: его записи и есть общие на все проекты. */
  isHome: boolean
  /**
   * Записи проекта и общие; у Home - только общие. Порядок внутри папки и раздела - как их
   * расставили, остальное по алфавиту (ADR 0292): окно его не пересортировывает.
   */
  entries: SecretEntryView[]
  /** Папки проекта и общие по алфавиту; у Home - только общие. */
  folders: SecretFolderView[]
}

/**
 * Запись из формы окна. Секретное значение: undefined - оставить как есть (окно его не знает),
 * строка - заменить, пустая - стереть.
 */
export type SecretDraft = {
  /** null - новая запись. */
  id: string | null
  scope: SecretScope
  /** Папка того же места, что и запись (scope); null - без папки. */
  folder: string | null
  kind: SecretKind
  /** Значок; null - подбирать самому. */
  icon: string | null
  title: string
  urls: string[]
  username: string
  password?: string | undefined
  totp?: string | undefined
  note?: string | undefined
  fields: { id: string; name: string; hidden: boolean; value?: string | undefined }[]
  vars: { id: string; name: string; value?: string | undefined }[]
  access: SecretAccess
}

/** Новая папка (id null) или новое имя папки; место папки после создания не меняется. */
export type SecretFolderDraft = { id: string | null; scope: SecretScope; name: string }

/**
 * Что открыть или скопировать: пароль, код 2FA (сейчас), заметка, своё поле (`field:<id>`) или
 * переменная (`var:<id>`). Логин и открытое поле окно и так знает - копирует их само.
 */
export type SecretTarget = 'password' | 'totp' | 'note' | `field:${string}` | `var:${string}`

/** Отказ словом, на которое у окна есть текст. */
export type SecretsCode =
  | 'noKeychain'
  | 'notFound'
  | 'badTitle'
  | 'badName'
  | 'badUrl'
  | 'badTotp'
  | 'tooLong'
  | 'notWritten'
  | 'badFolder'
  | 'folderName'
  | 'folderExists'

export type SecretsOutcome =
  { ok: true; view: SecretsView; id: string | null } | { ok: false; code: SecretsCode }

/** Открытое значение; у кода 2FA - до какого момента он верен. */
export type SecretRevealOutcome =
  { ok: true; value: string; validUntil: number | null } | { ok: false; code: SecretsCode }

/** Скопировано главным процессом: буфер очистится в clearsAt, если в нём ещё это значение. */
export type SecretCopyOutcome = { ok: true; clearsAt: number } | { ok: false; code: SecretsCode }

/** Сколько живёт скопированный секрет в буфере. */
export const SECRET_CLIPBOARD_MS = 30_000

/**
 * Пределы одного значения записи. Сколько в записи сайтов, своих полей и переменных, не считается
 * (ADR 0172): всю запись главный процесс меряет в байтах под потолок шифра облака
 * (secret-drafts.ts), иначе - tooLong.
 */
export const SECRET_LIMITS = {
  title: 200,
  icon: 50,
  url: 2_000,
  username: 500,
  password: 4_096,
  totp: 500,
  note: 20_000,
  fieldName: 100,
  fieldValue: 4_096,
  folderName: 100,
} as const

/** Имя переменной окружения: как в оболочке. */
export const ENV_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/
