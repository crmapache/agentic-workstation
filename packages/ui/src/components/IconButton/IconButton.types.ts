import type { ButtonHTMLAttributes } from 'react'
import type { LucideIcon } from 'lucide-react'

import type { CallLightTone } from '../CallLight/CallLight.types'
import type { TooltipPlacement } from '../Tooltip/Tooltip.types'

/**
 * Размер - по месту, где кнопка стоит (ADR 0227), а не по тому, насколько она важна: md - полосы
 * окна и шапка вида, sm - строка, поле и шапки на листе (раздел, карточка, группа; «⋯» плитки и
 * строки), xs - только знак внутри плотной плашки (крестик на чипе): в него не попасть мышью как в
 * отдельную кнопку. touch - под палец (телефон): квадрат --size-touch-target.
 */
export type IconButtonSize = 'xs' | 'sm' | 'md' | 'touch'

/**
 * ghost - тихая кнопка в полосе или строке; primary - главное действие (отправить); danger -
 * необратимое (остановить ИИ в капсуле Computer Use), красным, как Button danger; tinted - внутри
 * цветной плашки (крестик Notice), в её тоне, как Button tinted; favorite - звезда избранного:
 * включённая (active) залита жёлтым без серой плашки, выключенная - тихий контур.
 */
export type IconButtonVariant = 'ghost' | 'primary' | 'danger' | 'tinted' | 'favorite'

/**
 * Число того, что ждёт человека, на углу кнопки (ADR 0217): мягкая капля в правом верхнем углу,
 * значок под ней вырезан. Только у кнопки md - полосы окна и кнопка «вниз» в ленте: капля и вырез
 * рассчитаны на её квадрат, у мелкой кнопки капля закрыла бы значок. 0 - капли нет, больше
 * COUNT_MAX - «9+». Скринридеру капля числа не говорит: где оно важно, его несёт подпись кнопки, как
 * у полосы («Notifications - 5 waiting for you»).
 */
type IconButtonCount =
  | { size?: 'md' | undefined; count?: number | undefined; mark?: IconButtonMark | undefined }
  | { size: Exclude<IconButtonSize, 'md'>; count?: undefined; mark?: undefined }

/**
 * Точка «здесь что-то ждёт» без числа во внутреннем углу кнопки md (ADR 0251): accent - новое
 * (вышла версия CLI провайдера), danger - сбой. Как точка шестерёнки обновления IDE в полосе (ADR
 * 0239). С числом не ставится - число главнее. Что ждёт, говорит подпись кнопки.
 */
export type IconButtonMark = 'accent' | 'danger'

export type IconButtonProps = Omit<
  ButtonHTMLAttributes<HTMLButtonElement>,
  'className' | 'children' | 'aria-label'
> &
  IconButtonCount & {
    icon: LucideIcon
    /** Подпись для подсказки и скринридера: у кнопки без текста других имён нет. */
    label: string
    variant?: IconButtonVariant
    /**
     * Состояние переключателя: активный вид в боковой полосе и подобное. Не задано -
     * обычная кнопка, без aria-pressed.
     */
    active?: boolean
    /** Где встаёт подсказка. В боковых полосах - сбоку, чтобы не закрыть соседние кнопки. */
    tooltipPlacement?: TooltipPlacement | undefined
    /**
     * Свет позвавшего (CallLight) цветом повода: вид в полосе иконок, где кто-то позвал человека.
     * null - гаснет; не задано - света у кнопки не бывает вовсе.
     */
    call?: CallLightTone | null | undefined
    /** Момент зова: от него фаза света. */
    callSince?: number | undefined
    /**
     * Идёт работа по нажатию (готовится звук, ждём ответа): вместо иконки - Spinner того же
     * размера. Кнопка остаётся нажимаемой - решает хозяин, отменять ли ожидание.
     */
    busy?: boolean | undefined
    /**
     * Круглая, а не скруглённый квадрат: крестик в кольце отсчёта у Toast - подложка наведения
     * ложится ровно внутрь кольца.
     */
    round?: boolean | undefined
    /**
     * Подсказка при наведении. false - подпись и так видна рядом (кнопка с подписью под значком в
     * узком накладном окне): подсказка закрыла бы её. Имя для скринридера остаётся.
     */
    tooltip?: boolean | undefined
  }
