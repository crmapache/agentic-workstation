import { hostOfUrl } from '@shared/secret-sites'

import { ArgumentError } from '../native-tools'
import type { NativeCall } from '../native-tools'
import { BrowserError } from '../../../browser/browser-error'
import type { Page } from '../../../browser/page'
import { click, typeText } from '../../../browser/page-actions'
import { callOn } from '../../../browser/page-nodes'
import { markField, whileTyping } from '../../../browser/secret-fields'
import { SecretError } from '../../../secrets/secret-access'
import type { SecretRef } from '../../../secrets/secret-access'
import type { PickedField } from '../../../secrets/secret-views'
import { putInKvmBox, isKvmPasteBox } from './kvm-paste-box'

/**
 * Секрет хранилища в поле страницы по ссылке (ADR 0168): значение берёт главный процесс и
 * печатает его рукой агента, модель получает только «набрано». Поле - однострочное: большое
 * поле и редактор на сайтах публикуют текст людям и повторяют его модели. Исключение - панель
 * Clipboard страницы KVM (kvm-paste-box.ts, ADR 0306). Обычное поле (не пароль) показывает точки
 * с первого знака - снимок экрана страницы значения не покажет. Пока секрет лежит в поле, скрипт
 * (evaluate) на странице не запускается, а снимок его не печатает (secret-fields.ts).
 */

/** Ссылка на секрет из аргументов: { entry, field }; нет - null. */
export const secretArg = (value: unknown): SecretRef | null => {
  if (value === undefined || value === null) return null

  const raw = value as Record<string, unknown>

  if (
    typeof value !== 'object' ||
    typeof raw['entry'] !== 'string' ||
    typeof raw['field'] !== 'string'
  )
    throw new ArgumentError('"secret" is { entry, field } from vault_list.')

  return { entry: raw['entry'], field: raw['field'] }
}

/** Свойство схемы инструмента: ссылка на секрет хранилища. */
export const SECRET_PROPERTY = {
  secret: {
    type: 'object',
    description:
      'Instead of text: a vault reference { entry, field } (vault_list). The IDE types the value; you never see it.',
    properties: { entry: { type: 'string' }, field: { type: 'string' } },
    required: ['entry', 'field'],
  },
} as const

/** Поля, куда секрет можно набрать: однострочные, текстом. */
const TEXT_INPUTS = ['', 'text', 'password', 'email', 'tel', 'number', 'search', 'url']

const DESCRIBE = `function () {
  return { tag: this.tagName.toLowerCase(), type: String(this.type || '').toLowerCase(), editable: this.isContentEditable === true }
}`

const urlOf = async (page: Page) => (await page.info())?.url ?? ''

/** Панель KVM: рука подходит и нажимает, как всегда, а значение ложится разом. */
const typeInBox = async (page: Page, ref: string, value: string, isSecret: boolean) => {
  await click(page, { ref })

  if (!(await putInKvmBox(page, ref, value, isSecret)))
    throw new BrowserError(
      'bad-request',
      'The Clipboard box is not there any more. Nothing was typed: take a new snapshot.',
    )
}

/** Однострочное поле: по знаку; точки и метка обычного поля - до первого из них. */
const typeInLine = async (
  page: Page,
  ref: string,
  { value, secret }: PickedField,
  type: string,
) => {
  const isOpen = secret && type !== 'password'

  if (isOpen) await markField(page, ref)

  await typeText(page, { ref, text: value })

  // Страница могла перерисовать поле на вводе и потерять точки. А могла, взяв последний знак кода,
  // уйти дальше сама - поля уже нет, и метить нечего.
  if (isOpen) {
    await markField(page, ref).catch((error: unknown) => {
      if (!(error instanceof BrowserError && error.code === 'bad-request')) throw error
    })
  }
}

/** Набрать секрет в поле ref; ответ - что набрано словами («password of "GitHub"»). */
export const typeSecret = async (
  page: Page,
  ref: string | null,
  secret: SecretRef,
  call: NativeCall,
): Promise<string> => {
  const access = call.secrets?.access

  if (!access) throw new SecretError('The vault is not available in this conversation.')
  if (!call.launch) throw new SecretError('The vault works only in conversations of the IDE.')
  if (!ref) throw new ArgumentError('A secret goes only into a field named by ref.')

  const { pin } = call.launch

  // Процесс с допуском (чтение календаря) входит только записями, которые выдала ему IDE.
  if (pin && !pin.signIn) throw new SecretError('This run has no access to the vault.')

  const field = await callOn<{ tag: string; type: string; editable: boolean }>(page, ref, DESCRIBE)

  const pageUrl = await urlOf(page)
  const isBox = field.tag === 'textarea' && (await isKvmPasteBox(page, ref, pageUrl))
  const isLine = field.tag === 'input' && !field.editable && TEXT_INPUTS.includes(field.type)

  if (!isLine && !isBox)
    throw new BrowserError(
      'bad-request',
      'A secret goes only into a one-line text or password field, or into the Clipboard box of a GLKVM remote console page - not an editor or another text area.',
    )

  const resolved = await access.resolve(
    {
      projectPath: call.launch.projectPath,
      conversationId: call.launch.conversationId,
      ...(pin?.signIn && { only: pin.signIn.entries, who: pin.signIn.who }),
    },
    secret,
    { purpose: 'browser', where: hostOfUrl(pageUrl) ?? pageUrl, pageUrl },
    call.signal ?? new AbortController().signal,
  )

  if (/[\r\n]/.test(resolved.value))
    throw new SecretError(`The ${resolved.label} has several lines; it cannot go into a field.`)

  const { value, secret: isSecret } = resolved
  const type = () =>
    isBox ? typeInBox(page, ref, value, isSecret) : typeInLine(page, ref, resolved, field.type)

  await (isSecret ? whileTyping(page, ref, type) : type())

  if (isSecret) pin?.signIn?.typed?.()

  return `${resolved.label} of "${resolved.entry.title}"`
}
