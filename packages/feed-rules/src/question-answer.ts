/**
 * Ответ на один вопрос с вариантами (AskUserQuestion) - одной строкой, как его ждёт CLI; одно
 * правило у карточки окна и у телефона.
 *
 * Один из многих - свой текст или выбранный вариант: свой текст и есть выбор «Other». Несколько -
 * отмеченные варианты и свой текст через запятую: свой ответ - ещё одна галочка, а не замена
 * остальным. Раньше свой текст вытеснял отмеченное, и модель молча не узнавала о галочках.
 */
export const questionAnswer = (
  multiSelect: boolean,
  picks: readonly string[],
  own: string,
): string => {
  const text = own.trim()

  if (!multiSelect) return text || picks.join(', ')

  return (text ? [...picks, text] : picks).join(', ')
}
