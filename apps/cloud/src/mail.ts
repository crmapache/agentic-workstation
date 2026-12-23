/**
 * Письмо с кодом входа (ADR 0276) - через Courier, как у остальных проектов владельца: своё
 * пространство «Agentic Workstation», отправитель - его ящик. Текст письма живёт здесь, а не в
 * кабинете Courier. Нет ключа (разработка, тесты) - письмо пишется в журнал.
 */
export type Mailer = {
  /** Отправить код; ошибка - письмо не ушло. */
  code: (to: string, code: string, deviceName: string) => Promise<void>
  /** Жалоба на публичную страницу (ADR 0279) - тому, кто держит сервер. */
  report: (to: string, link: string, reason: string) => Promise<void>
}

const COURIER_URL = 'https://api.courier.com/send'
const TIMEOUT_MS = 10_000

/** 482916 -> 482 916: так код читают и диктуют. */
const spaced = (code: string) => `${code.slice(0, 3)} ${code.slice(3)}`

/**
 * Имя компьютера в письме. Его присылает тот, кто просит код, а получает письмо хозяин адреса:
 * оставляем буквы, цифры и простые знаки, чтобы чужая ссылка или разметка в письмо не попала.
 */
export const plainName = (name: string): string =>
  name
    .replace(/[^\p{L}\p{N} '’()-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .slice(0, 40)
    .trim() || 'a computer'

const letter = (code: string, deviceName: string) => [
  { type: 'meta', title: `Your code: ${spaced(code)}` },
  { type: 'text', content: 'Sign in to your account', text_style: 'h2' },
  { type: 'text', content: 'Enter this code in the IDE. It works for 10 minutes.' },
  { type: 'text', content: spaced(code), text_style: 'h1', align: 'center' },
  {
    type: 'text',
    content: `Requested from a computer named ${plainName(deviceName)}. If it was not you, ignore this email: nobody can sign in without the code.`,
    text_style: 'subtext',
  },
]

const reportLetter = (link: string, reason: string) => [
  { type: 'meta', title: `A page was reported: ${reason}` },
  { type: 'text', content: 'Someone reported a public page', text_style: 'h2' },
  { type: 'text', content: `Reason: ${reason}` },
  { type: 'text', content: link },
]

export const courierMailer = (key: string): Mailer => {
  const send = async (to: string, elements: object[]) => {
    const response = await fetch(COURIER_URL, {
      method: 'POST',
      signal: AbortSignal.timeout(TIMEOUT_MS),
      headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
      body: JSON.stringify({
        message: {
          to: { email: to },
          content: { version: '2022-01-01', elements },
          routing: { method: 'single', channels: ['email'] },
        },
      }),
    })

    if (!response.ok)
      throw new Error(`courier ${response.status}: ${(await response.text()).slice(0, 200)}`)
  }

  return {
    code: (to, code, deviceName) => send(to, letter(code, deviceName)),
    report: (to, link, reason) => send(to, reportLetter(link, reason)),
  }
}

/** Без ключа почты: код - в журнал сервера. Только разработка и проверки. */
export const logMailer = (log: (line: string) => void): Mailer => ({
  code: (_to, code, deviceName) => {
    log(`письмо не отправлено (нет ключа почты): код ${code} для «${plainName(deviceName)}»`)

    return Promise.resolve()
  },
  report: (_to, link, reason) => {
    log(`жалоба (${reason}): ${link}`)

    return Promise.resolve()
  },
})
