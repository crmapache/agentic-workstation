/**
 * Куда пойдут клавиши (ADR 0173): приложение впереди и что поле с фокусом делает с набранным.
 * Нужно секрету хранилища на экране: в поле пароля он идёт сразу, в поле, которое покажет его
 * модели на следующем снимке, - только после «да» человека.
 */

/** Приложение, которому идёт клавиатура: pid, id (bundle id мака, путь программы Windows), имя. */
export type KeyApp = { pid: number; id: string; name: string }

/**
 * Что поле с фокусом делает с набранным: прячет (поле пароля), показывает (обычное поле) или
 * не узнать - приложение не рассказывает о своих полях (iPhone Mirroring, удалённый стол, Windows).
 */
export type FieldKind = 'hides' | 'shows' | 'unknown'

export type KeyTarget = { app: KeyApp | null; field: FieldKind }

/**
 * Что о поле с фокусом сказала доступность: поле пароля, поле с видимым текстом или другое -
 * не поле, картинка, фокус не узнать.
 */
export type AxField = 'secure' | 'text' | 'other'

/** Клавиатура системы для секрета: куда она идёт сейчас и как вернуть вперёд приложение. */
export type KeyPort = {
  target: () => KeyTarget
  /** Вывести приложение вперёд (человек ответил в окне IDE). Система отказала - false. */
  activate: (app: KeyApp) => boolean
}

/**
 * Поле по доступности, а где она поля не видит - по Secure Event Input (ADR 0173). Поле пароля
 * включает его само, и на маке его держит процесс приложения: так iPhone Mirroring прячет поле
 * пароля телефона, которое для доступности - часть картинки. Видимое поле по доступности
 * главнее: Терминал с безопасным вводом держит Secure Input и у открытой строки.
 */
export const fieldOf = (ax: AxField, securePid: number | null, app: KeyApp | null): FieldKind => {
  if (ax === 'secure') return 'hides'
  if (ax === 'text') return 'shows'

  return app !== null && securePid === app.pid ? 'hides' : 'unknown'
}

const RISK: Record<FieldKind, number> = { hides: 0, unknown: 1, shows: 2 }

/** Поле сейчас не опаснее того, по которому решали: поле пароля не сменилось открытым. */
export const isAsSafe = (now: FieldKind, decided: FieldKind): boolean => RISK[now] <= RISK[decided]
