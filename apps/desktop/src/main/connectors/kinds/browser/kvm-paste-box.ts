import type { Page } from '../../../browser/page'
import { callOn } from '../../../browser/page-nodes'
import { MARK, UNMARK } from '../../../browser/secret-fields'

/**
 * Панель Clipboard страницы KVM GL.iNet (GLKVM) - единственное большое поле, куда идёт секрет
 * хранилища (ADR 0306). Набранное в ней KVM печатает клавиатурой на своём компьютере: так вводится
 * пароль на экране входа. Людям это поле ничего не публикует, а комментарий, чат или письмо на
 * другом сайте опубликовали бы - поэтому страница узнаётся и по адресу, и по разметке панели.
 */

/** Облако GL.iNet: страница KVM живёт на его поддоменах (r12.glkvm.com/access/…). */
const KVM_CLOUD = 'glkvm.com'

/** Адреса домашней сети: 10/8, 172.16/12, 192.168/16 и сам компьютер. */
const PRIVATE_IPV4 =
  /^(?:(?:10|127)(?:\.\d{1,3}){3}|(?:192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2})$/

/** Может ли по этому адресу стоять страница KVM: облако GL.iNet или домашняя сеть. */
export const isKvmAddress = (pageUrl: string): boolean => {
  let url: URL

  try {
    url = new URL(pageUrl)
  } catch {
    return false
  }

  if (url.protocol !== 'https:' && url.protocol !== 'http:') return false

  const host = url.hostname.toLowerCase()

  return (
    host === KVM_CLOUD ||
    host.endsWith(`.${KVM_CLOUD}`) ||
    host.endsWith('.local') ||
    PRIVATE_IPV4.test(host)
  )
}

/** Функция страницы: это поле панели Clipboard, и стоит оно в самой странице, а не во фрейме. */
const IS_BOX = `function () {
  const view = this.ownerDocument.defaultView
  return view !== null && view.top === view && this.tagName === 'TEXTAREA' &&
    this.matches('.paste-board .input-box > textarea') &&
    this.closest('.paste-board').querySelector('button') !== null
}`

/**
 * Функция страницы: положить значение в панель одним действием. По знаку нельзя: набор обрывается
 * посередине, а щелчок человека по картинке ноутбука увёл бы остаток пароля туда. Метка и точки
 * встают до значения. autocomplete=off - чтобы Chrome не вернул пароль в поле по кнопке «назад».
 *
 * Отправив текст, KVM чистит поле сам и без события, а отметка осталась бы на следующем, обычном
 * тексте. Её снимает ввод в пустое поле или поверх всего прежнего - чей бы он ни был. Отмена (⌘Z)
 * может вернуть стёртый секрет - она ставит отметку обратно.
 */
const PUT = `function (value, isSecret) {
  if (!(${IS_BOX}).call(this)) return false
  if (isSecret) {
    this.setAttribute('autocomplete', 'off')
    ;(${MARK})(this)
    if (!this.dataset.awFresh) {
      this.dataset.awFresh = '0'
      this.addEventListener('beforeinput', () => {
        const isWhole = this.selectionStart === 0 && this.selectionEnd === this.value.length
        this.dataset.awFresh = isWhole ? '1' : '0'
      }, true)
      this.addEventListener('input', (event) => {
        if (/^history/.test(event.inputType)) (${MARK})(this)
        else if (event.isTrusted && this.dataset.awFresh === '1') (${UNMARK})(this)
      }, true)
    }
  }
  const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set
  setter.call(this, value)
  this.dispatchEvent(new Event('input', { bubbles: true }))
  return true
}`

export const isKvmPasteBox = async (page: Page, ref: string, pageUrl: string): Promise<boolean> =>
  isKvmAddress(pageUrl) && (await callOn<boolean>(page, ref, IS_BOX))

/** Положить значение в панель; панели на этом месте уже нет - false, и не введено ничего. */
export const putInKvmBox = (
  page: Page,
  ref: string,
  value: string,
  isSecret: boolean,
): Promise<boolean> => callOn<boolean>(page, ref, PUT, [value, isSecret])
