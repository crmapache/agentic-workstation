import type { TFunction } from 'i18next'

import type { CommitPushResult } from '@shared/commit-push'

import type { ActionNotice } from '../../state/action-notice.store'

/**
 * Итог Commit and push для угла окна - только когда что-то пошло не так (ADR 0179). Ушло - молча:
 * кнопка и счёт строк пропадают сами, этого видно и так. Лёг, а push отказал - коммит есть, и
 * слова git; не вышло - на каком шаге и почему.
 */
export const commitPushNotice = (result: CommitPushResult, t: TFunction): ActionNotice | null => {
  switch (result.outcome) {
    case 'pushed':
      return null
    case 'committed':
      return {
        tone: 'danger',
        title: t('git.commitPush.pushFailed'),
        details: `${result.details}\n\n${t('git.commitPush.committedAs', { message: result.message.split('\n')[0] })}`,
      }
    case 'failed':
      return {
        tone: 'danger',
        title: t(`git.commitPush.failed.${result.stage}`),
        details: result.details,
      }
  }
}
