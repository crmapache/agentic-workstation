import clsx from 'clsx'
import { FileX } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import type { DiffLineWire } from '@agentic-workstation/remote-protocol/git-wire-types'
import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { splitPath } from '../changes.utils'
import type { RouteOf } from '../../../lib/route.types'
import { useDiff } from '../../../state/desk-data.queries'
import { LinkWait } from '../../../shell/LinkWait/LinkWait'
import { LoadFailed } from '../../../shell/LoadFailed/LoadFailed'
import { Screen } from '../../../shell/Screen/Screen'
import styles from './DiffScreen.module.scss'

const SIGNS: Readonly<Record<DiffLineWire['kind'], string>> = {
  add: '+',
  del: '-',
  ctx: ' ',
  gap: '',
}

/** Строка разницы: номер в своей версии (у удалённой - в прежней), знак и текст как есть. */
const DiffRow = ({ line, gap }: { line: DiffLineWire; gap: string }) =>
  line.kind === 'gap' ? (
    <div className={styles.gap}>{gap}</div>
  ) : (
    <div
      className={clsx(
        styles.row,
        line.kind === 'add' && styles.add,
        line.kind === 'del' && styles.del,
      )}>
      <span className={styles.number}>{line.new ?? line.old}</span>
      <span className={styles.sign}>{SIGNS[line.kind]}</span>
      <span className={styles.text}>{line.text}</span>
    </div>
  )

/**
 * Разница файла с последним коммитом (ADR 0261) - строками, как разница окна: добавленное и
 * удалённое своим тоном, между кусками правок - пропуск. Длинное - началом, целиком - в IDE.
 */
export const DiffScreen = ({ route }: { route: RouteOf<'diff'> }) => {
  const { t } = useTranslation()
  const diff = useDiff(route.agentId, route.projectKey, route.path)
  const { name, folder } = splitPath(route.path)
  const data = diff.data

  return (
    <Screen title={name} subtitle={folder || undefined} agentId={route.agentId}>
      {!data && !diff.isError && (
        <LinkWait agentId={route.agentId} label={t('changes.loadingDiff')} />
      )}
      {diff.isError && !data && (
        <LoadFailed error={diff.error} onRetry={() => void diff.refetch()} />
      )}
      {data && data.state !== 'text' && (
        <EmptyState icon={FileX} title={t(`changes.diffStates.${data.state}`)} />
      )}
      {data?.state === 'text' && data.lines.length === 0 && (
        <EmptyState icon={FileX} title={t('changes.diffStates.same')} />
      )}
      {data?.state === 'text' && data.lines.length > 0 && (
        <div className={styles.diff}>
          <div className={styles.scroller}>
            <div
              className={styles.lines}
              data-align-ignore="строки кода, как в редакторе: номер, знак и текст строки - на одной базовой линии, а подложка правки - вся строка, а не капсула вокруг подписи">
              {data.lines.map((line, index) => (
                <DiffRow key={index} line={line} gap={t('changes.gap')} />
              ))}
            </div>
          </div>
        </div>
      )}
      {data?.cut && <p className={styles.note}>{t('changes.diffCut')}</p>}
    </Screen>
  )
}
