/**
 * Подписи лога карточки: кто (с тем, откуда агент) и когда - словами телефона, час - в формате
 * IDE. Собираются один раз на лог: комментарию и строке решения пункта нужны одни и те же.
 */
export type CommentWords = {
  author: (author: string, via: string | null | undefined) => string
  moment: (at: number) => string
}
