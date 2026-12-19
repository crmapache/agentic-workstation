import type { LucideIcon } from 'lucide-react'

/** Номер цвета значка: --color-avatar-0 ... --color-avatar-5. */
export type AvatarTone = 0 | 1 | 2 | 3 | 4 | 5

/**
 * xs - у строки мелкого текста (чьё уведомление: в углу окна, в ленте); sm - у имени в шапке,
 * меню и плашках; md - ростом с кнопку-значок, в ряду с ними (капсула Computer Use, ADR 0253); lg -
 * на месте крупной плашки иконки в шапке окна (Modal).
 */
export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg'

/** Значок без размера: цвет и буквы или знак. Размер ставит тот, кто его рисует. */
export type AvatarLook = { tone: AvatarTone } & (
  | {
      /** Одна-две буквы. Считает их тот, кто знает, чей это значок. */
      initials: string
      icon?: undefined
    }
  | {
      /** Знак вместо букв: у предмета без своего имени-аббревиатуры (домашний проект). */
      icon: LucideIcon
      initials?: undefined
    }
)

export type AvatarProps = AvatarLook & { size?: AvatarSize | undefined }

/**
 * Чей предмет (проект уведомления, прогона): значок встаёт на место значка или точки предмета,
 * имя - первым словом строки «от кого». ADR 0238.
 */
export type AvatarOwner = {
  avatar: AvatarLook
  name: string
}
