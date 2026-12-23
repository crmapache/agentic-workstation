import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { AccountMerge } from '@shared/account'

import { Button } from '@agentic-workstation/ui/Button'
import { Card } from '@agentic-workstation/ui/Card'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import styles from '../AccountPane.module.scss'
import type { StepCardProps } from '../AccountPane.types'
import { refusalText } from '../AccountPane.utils'
import type { AccountRefusal } from '../../../../state/account.queries'
import { useAccountActions } from '../../../../state/account.queries'

/**
 * Ключ получен, но на этом компьютере есть своё: сложить всё, только доски или оставить здесь.
 * Часть файлов прежнего аккаунта не скачалась - отдельный вопрос: дальше их не достать.
 */
export const MergeCard = ({ step }: StepCardProps<'merge'>) => {
  const { t } = useTranslation()
  const { merge } = useAccountActions()
  const [chosen, setChosen] = useState<AccountMerge | null>(null)
  const [refusal, setRefusal] = useState<AccountRefusal>(null)
  const [asked, setAsked] = useState<AccountMerge>('all')
  const { boards, secrets, artifacts } = step.holdings
  const isMixed = boards > 0 && secrets + artifacts > 0
  const has = [
    ...(boards > 0 ? [t('account.merge.boards', { count: boards })] : []),
    ...(secrets > 0 ? [t('account.merge.secrets', { count: secrets })] : []),
    ...(artifacts > 0 ? [t('account.merge.artifacts', { count: artifacts })] : []),
  ]
    .join(', ')
    .replace(/, ([^,]*)$/, `${t('account.merge.and')}$1`)
  const failure = refusalText(t, refusal)

  const handleChoose = async (choice: AccountMerge, force = false) => {
    setChosen(choice)
    setAsked(choice)
    setRefusal(await merge(choice, force))
    setChosen(null)
  }

  return (
    <Card>
      <div className={styles.step}>
        <h3 className={styles.title}>{t('account.merge.title', { has })}</h3>
        <p className={styles.text}>{t('account.merge.text', { email: step.email })}</p>
        <div className={styles.choices}>
          <Button disabled={chosen !== null} onClick={() => void handleChoose('all')}>
            {t(
              isMixed || (secrets > 0 && artifacts > 0)
                ? 'account.merge.addBoth'
                : 'account.merge.addAll',
            )}
          </Button>
          {isMixed && (
            <Button disabled={chosen !== null} onClick={() => void handleChoose('boards')}>
              {t('account.merge.addBoards')}
            </Button>
          )}
          <Button
            variant="ghost"
            disabled={chosen !== null}
            onClick={() => void handleChoose('none')}>
            {t('account.merge.keep')}
          </Button>
        </div>
        {failure && (
          <p role="alert" className={styles.bad}>
            {failure}
          </p>
        )}
      </div>
      <ConfirmDialog
        open={refusal?.code === 'filesMissing'}
        title={t('account.merge.missingTitle', { count: refusal?.count ?? 0 })}
        note={t('account.merge.missingNote')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('account.merge.missingConfirm')}
        onClose={() => setRefusal(null)}
        onConfirm={() => void handleChoose(asked, true)}
      />
    </Card>
  )
}
