import { hostOfUrl } from '@shared/secret-sites'

import { ArgumentError } from '../native-tools'
import type { NativeCall } from '../native-tools'
import { BrowserError } from '../../../browser/browser-error'
import type { Page } from '../../../browser/page'
import { typeText } from '../../../browser/page-actions'
import { callOn } from '../../../browser/page-nodes'
import { SecretError } from '../../../secrets/secret-access'
import type { SecretRef } from '../../../secrets/secret-access'

/**
 * Секрет хранилища в поле страницы по ссылке (ADR 0168): значение берёт главный процесс и
 * печатает его рукой агента, модель получает только «набрано». Поле - только однострочное:
 * редактор чата повторил бы набранное текстом и картинкой, а многострочное - текстом. Обычное
 * поле (не пароль) после набора показывает точки - снимок экрана страницы значения не покажет.
 * Пока вкладка на той же странице, скрипт (evaluate) на ней не запускается: он прочёл бы поле.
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

// Точки вместо букв: и на снимке экрана, и на экране человека - это его секрет.
const MASK = `function () { this.style.setProperty('-webkit-text-security', 'disc'); this.dataset.awSecret = '1' }`

/** Вкладки, где набран секрет: адрес страницы в момент набора. */
const typedOn = new WeakMap<Page, string>()

const urlOf = async (page: Page) => (await page.info())?.url ?? ''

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

  if (field.tag !== 'input' || field.editable || !TEXT_INPUTS.includes(field.type))
    throw new BrowserError(
      'bad-request',
      'A secret goes only into a one-line text or password field, not an editor or a text area.',
    )

  const pageUrl = await urlOf(page)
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

  await typeText(page, { ref, text: resolved.value })

  if (resolved.secret) {
    if (field.type !== 'password') await callOn(page, ref, MASK)

    typedOn.set(page, pageUrl)
    pin?.signIn?.typed?.()
  }

  return `${resolved.label} of "${resolved.entry.title}"`
}

/** Скрипт на странице с набранным секретом - отказ, пока вкладка не ушла с неё. */
export const refuseScriptAfterSecret = async (page: Page) => {
  const typed = typedOn.get(page)

  if (typed === undefined) return

  if (typed !== (await urlOf(page))) {
    typedOn.delete(page)

    return
  }

  throw new BrowserError(
    'bad-request',
    'A vault secret was typed on this page, so scripts are off here until the tab leaves it. Read the page with snapshot or screenshot.',
  )
}
