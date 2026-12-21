import { GitBranch, FolderGit2, GitCommitHorizontal } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { letterCase } from '@agentic-workstation/ui/Badge.utils'
import { Button } from '@agentic-workstation/ui/Button'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import type { RouteOf } from '../../../lib/route.types'
import { ConfirmDialog } from '../../../shell/ConfirmDialog/ConfirmDialog'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { ListGroup } from '../../../shell/ListGroup/ListGroup'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import { useChangesScreen } from './ChangesScreen.hooks'
import styles from './ChangesScreen.module.scss'
import { CommitResult } from './parts/CommitResult'
import { FileRow } from './parts/FileRow'

/**
 * Изменения проекта с последнего коммита (ADR 0261): ветка и сколько не ушло, файлы, разница
 * каждого. Commit and push внизу - та же кнопка, что в шапке окна, за «точно?»: всё одним
 * коммитом с сообщением от ИИ и push ветки.
 */
export const ChangesScreen = ({ route }: { route: RouteOf<'changes'> }) => {
  const { t } = useTranslation()
  const screen = useChangesScreen(route)
  const { changes, listed } = screen
  const place = changes.data?.place ?? null
  const branch =
    place?.branch ?? (place?.commit ? t('changes.detached', { commit: place.commit }) : '')

  return (
    <Screen
      title={t('changes.title')}
      subtitle={screen.project?.name}
      agentId={route.agentId}
      footer={
        listed && (
          <Button
            size="touch"
            variant="primary"
            icon={GitCommitHorizontal}
            disabled={!screen.canCommit}
            onClick={() => screen.setAsking(true)}>
            {screen.committing ? t('changes.committing') : t('changes.commitPush')}
          </Button>
        )
      }>
      {!changes.data && !changes.isError && (
        <LinkWait agentId={route.agentId} label={t('changes.loading')} />
      )}
      {changes.isError && !changes.data && (
        <LoadFailed error={changes.error} onRetry={() => void changes.refetch()} />
      )}
      {changes.data?.state === 'notGit' && (
        <EmptyState icon={FolderGit2} title={t('changes.notGit')} />
      )}
      {changes.data?.state === 'failed' && (
        <EmptyState
          icon={FolderGit2}
          title={t('changes.gitFailed')}
          action={
            <Button size="touch" onClick={() => void changes.refetch()}>
              {t('history.retry')}
            </Button>
          }
        />
      )}
      {screen.result && <CommitResult result={screen.result} />}
      {listed && (
        <>
          <p className={styles.place}>
            {branch && (
              <span className={styles.branch} data-case={letterCase(branch)}>
                <GitBranch className={styles.icon} aria-hidden />
                {branch}
              </span>
            )}
            {!!place?.ahead && <span>{t('changes.ahead', { count: place.ahead })}</span>}
            {listed.files.length > 0 && (
              <span className={styles.lines}>
                <span className={styles.added}>
                  {t('changes.linesAdded', { count: listed.added })}
                </span>
                <span className={styles.deleted}>
                  {t('changes.linesDeleted', { count: listed.deleted })}
                </span>
              </span>
            )}
          </p>
          {listed.files.length === 0 ? (
            <EmptyState icon={GitCommitHorizontal} title={t('changes.none')} />
          ) : (
            <ListGroup label={t('changes.files')}>
              {listed.files.map((file) => (
                <FileRow key={file.path} file={file} onOpen={screen.handleOpen} />
              ))}
            </ListGroup>
          )}
          {listed.cut && <p className={styles.note}>{t('changes.cut')}</p>}
        </>
      )}
      <ConfirmDialog
        open={screen.asking}
        title={t('changes.confirmTitle')}
        text={t('changes.confirmText', { branch: place?.branch ?? '' })}
        confirmLabel={t('changes.commitPush')}
        tone="primary"
        onConfirm={screen.handleCommit}
        onClose={() => screen.setAsking(false)}
      />
    </Screen>
  )
}
