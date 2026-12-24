import clsx from 'clsx'
import { CloudDownload } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { artifactPageUrl } from '@shared/artifacts'

import { EmptyState } from '@agentic-workstation/ui/EmptyState'

import { usePageBridge } from './PageFrame.hooks'
import styles from './PageFrame.module.scss'
import type { PageFrameProps } from './PageFrame.types'

/**
 * Сама страница. Её отдаёт главный процесс своим адресом; цвет меняется на открытой, без
 * перезагрузки, а новая версия - новый адрес, и фрейм читает её заново. allow-forms - для поля
 * комментария: без него Chromium не даёт форме даже события, а уйти ей всё равно некуда (CSP).
 */
export const PageFrame = ({ card, commentsAsk, isShown }: PageFrameProps) => {
  const { t } = useTranslation()
  const { frame, state } = usePageBridge({ card, commentsAsk, isShown })

  return (
    <div className={styles.page} hidden={!isShown}>
      <iframe
        key={card.version}
        ref={frame}
        className={clsx(styles.frame, state === 'ready' && styles.ready)}
        aria-label={card.title}
        src={artifactPageUrl(card.id, card.version)}
        sandbox="allow-scripts allow-same-origin allow-forms"
        allow="clipboard-write; fullscreen"
      />
      {state === 'missing' && (
        <div className={styles.missing}>
          <EmptyState
            icon={CloudDownload}
            title={t('artifacts.missing.title')}
            description={t('artifacts.missing.text')}
          />
        </div>
      )}
    </div>
  )
}
