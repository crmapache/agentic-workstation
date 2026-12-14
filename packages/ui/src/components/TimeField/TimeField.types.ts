/** Подписи 12-часового поля: с ними час идёт 12, 1…11 и рядом выбор половины дня. */
export type TimeFieldMeridiem = {
  /** Имя поля AM/PM для скринридера. */
  label: string
  am: string
  pm: string
}

export type TimeFieldProps = {
  /** Подпись над полями: «At», «Time». */
  label: string
  /** Имена полей для скринридера: час и минуты. */
  hourLabel: string
  minuteLabel: string
  /** Минуты от полуночи. */
  value: number
  onChange: (value: number) => void
  /** Шаг минут в списке; по умолчанию 5 - договор с утром, а не будильник. */
  minuteStep?: number | undefined
  /** Только минуты часа - «каждый час в :15»: поля часа нет. */
  minutesOnly?: boolean | undefined
  /** Строка справа от полей: когда это наступит («Tomorrow, in 14 h»). */
  note?: string | undefined
  /** 12-часовое поле (формат часов человека): час 12, 1…11 и выбор AM/PM; без него - 00…23. */
  meridiem?: TimeFieldMeridiem | undefined
}

export type TimeMenuProps = {
  /** Имя списка для скринридера. */
  label: string
  options: readonly number[]
  checked: number
  /** Что стоит в самом поле. */
  value: string
  /** Как пункт называется в списке. */
  optionLabel: (option: number) => string
  onSelect: (option: number) => void
}
