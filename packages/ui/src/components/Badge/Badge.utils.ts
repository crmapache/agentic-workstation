import { Children, Fragment, isValidElement } from 'react'
import type { ReactNode } from 'react'

/** Текст подписи из детей: строки и числа, в том числе во фрагментах; значки - без текста. */
const textOf = (node: ReactNode): string => {
  let text = ''
  Children.forEach(node, (child) => {
    if (typeof child === 'string' || typeof child === 'number') text += String(child)
    else if (isValidElement<{ children?: ReactNode }>(child) && child.type === Fragment)
      text += textOf(child.props.children)
  })
  return text
}

/**
 * Значение атрибута data-case для миксина cap-centered. «lower» - в подписи одни строчные, ни
 * заглавной, ни цифры («app.notion.com», «/rr-plan», «index.ts»): её центруют по полосе
 * строчных, по заглавным она читалась на пиксель ниже середины (ADR 0184). Заглавная или цифра
 * где угодно («Done», «app.notion.com +11») - «cap»: цифры стоят на высоте заглавных. То же
 * правило у замера ui-align (цель auto). Значение есть всегда: подпись со своим data-case
 * решает за себя и не идёт за строкой, на которой стоит признак (капсула в строке ленты).
 */
export const letterCase = (node: ReactNode): 'cap' | 'lower' => {
  const text = textOf(node)

  return /\p{Ll}/u.test(text) && !/[\p{Lu}\p{Lt}\p{Nd}]/u.test(text) ? 'lower' : 'cap'
}
