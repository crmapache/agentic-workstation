import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { useQuery, useQueryClient } from '@tanstack/react-query'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Button } from '@agentic-workstation/ui/Button'
import { ChoiceMark } from '@agentic-workstation/ui/ChoiceMark'
import { ConfirmDialog } from '@agentic-workstation/ui/ConfirmDialog'

import styles from '../AccountPane.module.scss'
import { monthDayLabel } from '../../../../lib/dates.utils'
import { invoke } from '../../../../lib/ipc'
import { spaceLabel } from '../../../../state/account-space.utils'
import { useAccountActions } from '../../../../state/account.queries'
import { QUERY_KEYS } from '../../../../state/query-keys'

/** Где страница сейчас: на полке, открыта всем или уже в корзине. */
const PAGE_KEYS = {
  private: 'account.big.artifact',
  public: 'account.big.publicArtifact',
  trash: 'account.big.trashedArtifact',
} as const

/**
 * Крупное в аккаунте (ADR 0277): отметить и удалить навсегда. Заранее ничего не выбрано; что именно уйдёт и
 * сколько освободится, говорит вопрос.
 */
export const BigItems = () => {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { freeUp } = useAccountActions()
  const [marked, setMarked] = useState<ReadonlySet<string>>(new Set())
  const [isAsking, setIsAsking] = useState(false)
  const [isDeleting, setIsDeleting] = useState(false)
  const { data: items = [] } = useQuery({
    queryKey: QUERY_KEYS.bigItems,
    queryFn: () => invoke('account:bigItems'),
    staleTime: 0,
  })
  const picked = items.filter((item) => marked.has(item.id))
  const total = picked.reduce((sum, item) => sum + item.size, 0)

  const toggle = (id: string) =>
    setMarked((known) => {
      const next = new Set(known)
      if (!next.delete(id)) next.add(id)

      return next
    })
  const handleDelete = async () => {
    setIsAsking(false)
    setIsDeleting(true)
    await freeUp(picked.map((item) => item.id)).finally(() => setIsDeleting(false))
    setMarked(new Set())
    await queryClient.invalidateQueries({ queryKey: QUERY_KEYS.bigItems })
  }

  if (items.length === 0) return <p className={styles.quiet}>{t('account.big.none')}</p>

  return (
    <>
      <ul className={styles.big}>
        {items.map((item) => (
          <li key={item.id}>
            <label className={styles.bigRow} data-case={letterCase(item.title)}>
              <ChoiceMark shape="square" checked={marked.has(item.id)} />
              <input
                type="checkbox"
                className={styles.bigCheck}
                checked={marked.has(item.id)}
                onChange={() => toggle(item.id)}
              />
              <span className={styles.bigName}>{item.title}</span>
              <span className={styles.bigFact}>
                {item.kind === 'file'
                  ? t('account.big.file', { card: item.card ?? '' })
                  : t(PAGE_KEYS[item.isTrashed ? 'trash' : item.isPublic ? 'public' : 'private'])}
              </span>
              <span className={styles.bigFact}>{monthDayLabel(item.at)}</span>
              <b className={styles.bigSize}>{spaceLabel(item.size)}</b>
            </label>
          </li>
        ))}
      </ul>
      <div className={styles.bigFoot}>
        <span className={styles.quiet}>
          {picked.length > 0
            ? t('account.big.frees', { size: spaceLabel(total) })
            : t('account.big.pick')}
        </span>
        <Button
          size="sm"
          variant="danger"
          icon={Trash2}
          disabled={picked.length === 0 || isDeleting}
          onClick={() => setIsAsking(true)}>
          {t('account.big.delete')}
        </Button>
      </div>
      <ConfirmDialog
        open={isAsking}
        title={t('account.big.askTitle', { count: picked.length })}
        subject={picked.map((item) => item.title).join(', ')}
        note={[
          t('account.big.frees', { size: spaceLabel(total) }) + '.',
          picked.some((item) => item.kind === 'artifact') && t('account.big.askArtifacts'),
          picked.some((item) => item.kind === 'file') && t('account.big.askFiles'),
        ]
          .filter(Boolean)
          .join(' ')}
        cancelLabel={t('common.cancel')}
        confirmLabel={t('account.big.delete')}
        onClose={() => setIsAsking(false)}
        onConfirm={() => void handleDelete()}
      />
    </>
  )
}
