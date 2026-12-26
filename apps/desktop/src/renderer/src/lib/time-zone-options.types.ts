/**
 * Строка выбора пояса. clock - сам пояс, как его называют вслух («Central Time», CST); city - город,
 * чей это пояс. За строкой в любом случае пояс IANA: он знает и летнее время.
 */
export type TimeZoneOption = {
  kind: 'clock' | 'city'
  timeZone: string
  label: string
  /** Чем строка поясняется: сокращения и город у пояса, страна у города. */
  note: string
  /** Стоит в пустом поиске и первой среди равных. */
  isMajor: boolean
  /** Слова поиска, свёрнутые, без повторов. */
  words: readonly string[]
}

/** Вариант поля выбора: форма та же, что у ChoiceOption дизайн-системы. */
export type ZoneChoice = { value: string; label: string; description: string }
