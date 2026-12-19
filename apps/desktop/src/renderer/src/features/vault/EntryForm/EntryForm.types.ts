import type {
  SecretKind,
  SecretsCode,
  SecretScope,
  SecretAccess,
  SecretTarget,
  SecretFolderView,
} from '@shared/secrets'

/**
 * Секрет в форме: набранное и «стереть сохранённое». Пустой набор у сохранённого значения -
 * «оставить как есть»: окно его не знает, и стирает его только явное Remove.
 */
export type SecretState = { text: string; removed: boolean }

/** Секреты записи, у которых своё поле формы. */
export type SecretKey = 'password' | 'totp' | 'note'

/**
 * Своё поле записи в форме. filled - у скрытого поля есть сохранённое значение, которого окно
 * не знает: пустой набор его не трогает.
 */
export type FieldDraft = {
  id: string
  name: string
  hidden: boolean
  text: string
  filled: boolean
}

/** Переменная окружения в форме; filled - как у скрытого поля. */
export type VarDraft = { id: string; name: string; text: string; filled: boolean }

/** Вся форма записи - новой (id null) или правки. */
export type EntryFormState = {
  id: string | null
  kind: SecretKind
  scope: SecretScope
  /** Папка раздела scope; смена раздела её снимает - папка у каждого раздела своя. */
  folder: string | null
  /** Выбранный значок; null - подбирается сам по тому, что набрано в форме. */
  icon: string | null
  title: string
  /** Сайты строкой - по одному на строку. */
  sites: string
  username: string
  password: SecretState
  totp: SecretState
  note: SecretState
  /** Какие секреты уже сохранены в записи (их значения окно не знает). */
  saved: Record<SecretKey, boolean>
  fields: FieldDraft[]
  vars: VarDraft[]
  access: SecretAccess
}

/** Что не так в форме до отправки: пустое имя, строки сайтов не адресом, плохие имена. */
export type FormProblems = {
  title: boolean
  badSites: string[]
  fields: Record<string, 'nameRequired'>
  vars: Record<string, 'nameRequired' | 'envName'>
}

/** Какие части формы показаны: у новой - по виду, у правки - ещё и всё, что в записи уже есть. */
export type FormParts = { login: boolean; fields: boolean; vars: boolean }

/** Форма записи целиком: состояние, правки, проверка и отправка (useEntryForm). */
export type EntryForm = {
  state: EntryFormState
  parts: FormParts
  problems: FormProblems
  error: SecretsCode | null
  canSave: boolean
  patch: (change: Partial<EntryFormState>) => void
  setSecret: (key: SecretKey, value: SecretState) => void
  setField: (id: string, change: Partial<FieldDraft>) => void
  addField: () => void
  removeField: (id: string) => void
  setVar: (id: string, change: Partial<VarDraft>) => void
  addVar: () => void
  removeVar: (id: string) => void
  /** Сохранённое значение для правки («глаз» у нетронутого секрета); не вышло - null. */
  load: (target: SecretTarget) => Promise<string | null>
  /** Отправить; удалось ли. Отказ встаёт в error. */
  save: () => Promise<boolean>
  /** Вернуть форму к записи, как она есть: набранные секреты забываются. */
  reset: () => void
}

export type EntryFormProps = {
  form: EntryForm
  isHome: boolean
  /** Папки проекта и общие: выбор папки - из папок раздела записи. */
  folders: SecretFolderView[]
}

export type EntryFormPartProps = { form: EntryForm }

/** Поле секрета формы: пароль, 2FA, скрытое поле, значение переменной. */
export type SecretInputProps = {
  label: string
  /** Подпись только для скринридера: в строке списка над полем стоит заголовок раздела. */
  hideLabel?: boolean | undefined
  state: SecretState
  /** Сохранённое значение есть, но окно его не знает: пустое поле - «Unchanged». */
  filled: boolean
  placeholder?: string | undefined
  maxLength: number
  /** Кнопка с кубиками - новый пароль генератором хранилища. */
  generate?: boolean | undefined
  /** Remove у сохранённого: стереть его при сохранении. */
  removable?: boolean | undefined
  /** «Глаз» у нетронутого сохранённого - достать его для правки; нет - значение не достать. */
  onLoad?: (() => Promise<string | null>) | undefined
  onChange: (state: SecretState) => void
}

/** Заметка формы: сохранённую можно достать для правки или стереть. */
export type NoteInputProps = {
  state: SecretState
  filled: boolean
  onLoad: () => Promise<string | null>
  onChange: (state: SecretState) => void
}
