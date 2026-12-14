/**
 * Подписи 12-часового поля времени: имя поля AM/PM для скринридера и сами половины дня. По
 * форме совпадает с `meridiem` у TimeField - state не видит пакет ui, сверяет компилятор в фиче.
 */
export type MeridiemWords = {
  label: string
  am: string
  pm: string
}
