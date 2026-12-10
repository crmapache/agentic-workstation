import type { CalendarSource } from '@shared/calendar'
import type { InboxItem } from '@shared/inbox'

import { blankItem } from '../../inbox/inbox-items'

/**
 * Куда IDE кладёт свои карточки календаря, как их гасит и находит свою ещё открытую по началу id
 * (часы после перезапуска IDE).
 */
export type CalendarNotices = {
  post: (item: InboxItem) => void
  close: (itemId: string, outcome: string) => void
  openId: (prefix: string) => string | null
}

/**
 * «ИИ входит в календарь»: текст пишет IDE, а не модель - страница не может подсунуть человеку
 * ссылку от имени IDE. Вход по телефону без человека не пройдёт, поэтому карточка - внимание.
 */
const signingInCard = (source: CalendarSource, entry: string): InboxItem =>
  blankItem({
    kind: 'message',
    tone: 'attention',
    title: `Signing in to ${source.name}`,
    body: [
      `AI is signing in to this calendar in Chrome with the Vault entry "${entry}".`,
      'If your phone asks you to approve the sign-in, approve it. A number to enter, if any, is on the sign-in tab in the "AW · Calendar" tab group.',
    ].join('\n\n'),
    source: 'Calendar',
  })

/**
 * Карточка входа одного прогона (ADR 0177): встаёт с первым набранным секретом, один раз, и
 * гаснет, когда прогон кончился, - висящая карточка звала бы подтверждать вход, которого уже нет.
 */
export class SignInNotice {
  private itemId: string | null = null

  constructor(
    private readonly notices: CalendarNotices,
    private readonly source: CalendarSource,
    private readonly entry: string,
  ) {}

  show(): void {
    if (this.itemId) return

    const item = signingInCard(this.source, this.entry)

    this.itemId = item.id
    this.notices.post(item)
  }

  close(): void {
    if (this.itemId) this.notices.close(this.itemId, 'done')
  }
}
