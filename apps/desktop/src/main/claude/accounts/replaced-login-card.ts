import type { InboxItem } from '@shared/inbox'

import { blankItem } from '../../inbox/inbox-items'
import type { ReplacedLogin } from './account-upkeep'

/**
 * Вход аккаунта подменили (ADR 0318): чаты, сценарии и задания на нём встали, и сами не пойдут.
 * Уведомлением, а не только экраном входа в панели: человек мог смотреть в другое место.
 */
export const replacedLoginCard = ({ name, email }: ReplacedLogin): InboxItem =>
  blankItem({
    kind: 'message',
    tone: 'attention',
    title: `${name} was signed in as another account`,
    body:
      `Its work stopped, so nothing runs on ${email}. Sign in again or switch the account in the ` +
      'Claude panel.',
    source: 'Claude accounts',
  })
