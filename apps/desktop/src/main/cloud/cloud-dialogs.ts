import { dialog, clipboard } from 'electron'
import type { BrowserWindow, MessageBoxOptions } from 'electron'

import type { AccountMerge, AccountHoldings } from '@shared/account'

/**
 * Системные окна облака (ADR 0102). Ключ аккаунта показывает главный процесс, а не окно IDE:
 * окно его не видит никогда. Смена аккаунта - только после «да» человека здесь: окно, которое
 * сломали, не уведёт доски под чужой ключ. Тексты - по-английски, как весь интерфейс.
 */

/** Сколько ключ живёт в буфере обмена, если человек его не перезаписал. */
const CLIPBOARD_LIFE_MS = 60_000

const show = (window: BrowserWindow | null, options: MessageBoxOptions) =>
  window ? dialog.showMessageBox(window, options) : dialog.showMessageBox(options)

/** Стереть ключ из буфера, если человек за минуту не положил туда своё. */
const clearIfStill = async (key: string) => {
  try {
    if ((await clipboard.readText()) === key) clipboard.clear()
  } catch (error) {
    console.warn('[cloud] буфер обмена не очистился', error)
  }
}

/**
 * Показать ключ восстановления. «Copy» кладёт его в буфер на минуту и оставляет окно: сохранённым
 * ключ считается, только когда человек сам так сказал, - скопировать и забыть вставить легко. true -
 * сохранил.
 */
export const revealAccountKey = async (
  getWindow: () => BrowserWindow | null,
  key: string,
): Promise<boolean> => {
  let isCopied = false

  for (;;) {
    const { response } = await show(getWindow(), {
      type: 'info',
      message: 'Your recovery key',
      detail: `${key}\n\nWrite it down or put it in a password manager. If you lose your computers, only this key opens your boards, vault and artifacts.${isCopied ? '\n\nCopied. It leaves the clipboard in a minute.' : ''}`,
      buttons: ['I Saved It', 'Copy', 'Close'],
      defaultId: isCopied ? 0 : 1,
      cancelId: 2,
    })

    if (response !== 1) return response === 0

    await clipboard.writeText(key)
    isCopied = true
    setTimeout(() => {
      void clearIfStill(key)
    }, CLIPBOARD_LIFE_MS).unref()
  }
}

/** Новый компьютер просит ключ (ADR 0276): впустить, только если на нём это же число. */
export const confirmNewComputer = async (
  getWindow: () => BrowserWindow | null,
  computer: string,
  number: string,
  signal: AbortSignal,
): Promise<boolean> => {
  const spaced = `${number.slice(0, 3)} ${number.slice(3)}`
  const { response } = await show(getWindow(), {
    type: 'question',
    message: `${computer} wants to join your account`,
    detail: `Allow only if it shows ${spaced} right now. It will get your boards, vault, artifacts and settings.`,
    buttons: ['Allow', 'Not Mine'],
    defaultId: 1,
    cancelId: 1,
    signal,
  })

  return response === 0 && !signal.aborted
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`

/** Своё уходит в аккаунт почты: что именно и куда. */
export const confirmAccountJoin = async (
  getWindow: () => BrowserWindow | null,
  email: string,
  merge: AccountMerge,
  { boards, secrets, artifacts }: AccountHoldings,
): Promise<boolean> => {
  const what = [
    ...(boards > 0 ? [count(boards, 'board', 'boards')] : []),
    ...(merge === 'all' && secrets > 0 ? [count(secrets, 'vault entry', 'vault entries')] : []),
    ...(merge === 'all' && artifacts > 0 ? [count(artifacts, 'artifact', 'artifacts')] : []),
  ]
    .join(', ')
    .replace(/, ([^,]*)$/, ' and $1')
  const { response } = await show(getWindow(), {
    type: 'question',
    message: `Add ${what} to ${email}?`,
    detail:
      'They will appear on every computer of this account. The key this computer used before is kept on it.',
    buttons: ['Add', 'Cancel'],
    defaultId: 0,
    cancelId: 1,
  })

  return response === 0
}

/** Удалить аккаунт для всех компьютеров: последнее слово - здесь, а не в окне IDE. */
export const confirmAccountDelete = async (
  getWindow: () => BrowserWindow | null,
  email: string,
): Promise<boolean> => {
  const { response } = await show(getWindow(), {
    type: 'warning',
    message: `Delete the account ${email}?`,
    detail:
      'Cloud data is erased and public links stop working. Your other computers stop syncing and do not bring it back. Copies already on your computers stay there. Backups are erased within 30 days.',
    buttons: ['Delete Account', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  })

  return response === 0
}

/** Спросить, переходить ли на другой аккаунт облака. from null - прежнего ключа нет. */
export const confirmAccountSwitch = async (
  getWindow: () => BrowserWindow | null,
  from: string | null,
  to: string,
): Promise<boolean> => {
  const { response } = await show(getWindow(), {
    type: 'warning',
    message: from ? 'Switch to another cloud account?' : 'Start a new cloud account?',
    detail: from
      ? `Boards, vault and artifacts on this computer will join account ${to} and sync with it. Account ${from} stays in the cloud; its key is kept on this computer.`
      : `Boards, vault and artifacts on this computer will be uploaded to the new account ${to}. Save its key afterwards.`,
    buttons: [from ? 'Switch' : 'Start', 'Cancel'],
    defaultId: 1,
    cancelId: 1,
  })

  return response === 0
}
