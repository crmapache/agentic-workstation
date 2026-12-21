/** Знак клавиши без букв и цифр (⌘, ⇧, ↵) - рисунок, а не подпись. */
export const isSymbolKey = (key: string): boolean => !/[\p{L}\p{N}]/u.test(key)
