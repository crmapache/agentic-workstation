import type { ReactNode, RefObject } from 'react'

import type { AvatarOwner } from '../Avatar/Avatar.types'

export type ToastTone = 'neutral' | 'danger'

/** Крестик карточки: подпись, закрытие и, по желанию, самозакрытие с отсчётом. */
export type ToastClose = {
  /** Подпись крестика: подсказка и имя для скринридера («Close», «Later»). */
  label: string
  onClose: () => void
  /**
   * Через сколько миллисекунд карточка закроется сама (onClose): вокруг крестика тает кольцо,
   * мышь над карточкой ставит отсчёт на паузу. Нет - висит, пока не закроют: ошибка, вопрос,
   * предложение обновиться.
   */
  autoCloseMs?: number | undefined
}

/**
 * Значок у крестика: открыть то же самое целиком там, где ему хватает места (уведомление - на
 * виде уведомлений). Значком, а не кнопкой в ряду: ряд остаётся действиям над сутью.
 */
export type ToastExpand = {
  /** Подпись значка: подсказка и имя для скринридера («Open notifications»). */
  label: string
  onExpand: () => void
}

/**
 * Подписи стрелки у крестика, которая раскрывает длинное пояснение на месте. Свёрнутое стоит в
 * несколько строк с многоточием, раскрытое - целиком, но не выше потолка: дальше прокрутка
 * внутри карточки. Стрелка видна, только когда пояснение правда обрезано.
 */
export type ToastMore = {
  /** Подпись у свёрнутого («Show more»): подсказка и имя для скринридера. */
  showLabel: string
  /** Подпись у раскрытого («Show less»). */
  hideLabel: string
}

export type ToastProps = {
  title: string
  /**
   * От кого или о чём (календарь, задание): тихая строка над заголовком. Так заголовок
   * остаётся сутью, а не склейкой «Источник: тема».
   */
  eyebrow?: string | undefined
  /**
   * Чьё уведомление (проект, ADR 0238): значок встаёт на место точки тона, имя - первым словом
   * строки над заголовком, перед eyebrow. У ошибки на углу значка - красная точка.
   */
  owner?: AvatarOwner | undefined
  description?: string | undefined
  /**
   * Сворачивать длинное пояснение (ответ git, сообщение коммита, ошибка): без этого оно растёт
   * карточкой во всю высоту окна. Нет - пояснение стоит целиком (телефон: там короткие ошибки и
   * нет места под мелкую стрелку).
   */
  more?: ToastMore | undefined
  tone?: ToastTone | undefined
  /** Доля готового от 0 до 1: под текстом встаёт полоса прогресса. */
  progress?: number | undefined
  /** Кнопки действий (Button). Рисуются в ряд под текстом и переносятся, если не влезли. */
  actions?: ReactNode | undefined
  /**
   * Значки про само уведомление у крестика (IconButton sm): ссылка на него, «в новый чат». Действия
   * над сутью - в actions: ряд под текстом значки не занимают. Меню, открытое отсюда, держит отсчёт.
   */
  tools?: ReactNode | undefined
  expand?: ToastExpand | undefined
  /** Крестик справа от заголовка. Нет - закрыть нельзя: идёт работа (скачивание обновления). */
  close?: ToastClose | undefined
}

/** Стрелка раскрытия длинного пояснения: подписи, состояние и чьё пояснение она раскрывает. */
export type ToastFold = {
  more: ToastMore
  isExpanded: boolean
  /** id блока пояснения - для aria-controls стрелки. */
  textId: string
  onToggle: () => void
}

export type ToastToolsProps = {
  /** Нет - пояснение короткое или не сворачивается, стрелки нет. */
  fold?: ToastFold | undefined
  tools?: ReactNode | undefined
  expand?: ToastExpand | undefined
  close?: ToastClose | undefined
  arcRef: RefObject<SVGCircleElement | null>
}

export type ToastCloseButtonProps = {
  close: ToastClose
  /** Дуга кольца отсчёта: её анимацию ведёт useCountdown карточки. */
  arcRef: RefObject<SVGCircleElement | null>
}
