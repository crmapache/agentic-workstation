import { createContext } from 'react'

/**
 * Определения ссылок-сносок документа («[1]: https://…»). Блок, который их читает,
 * перерисовывается, когда определение дописалось ниже по потоку: сам его текст не
 * менялся, а ссылка в нём появилась.
 */
export const MarkdownLinksContext = createContext('')

/**
 * Адрес IDE на самом конце ответа, который ещё печатается (unfinishedAddress): ссылкой он встаёт, когда
 * допечатан. Пусто - такого нет.
 */
export const UnfinishedAddressContext = createContext('')
