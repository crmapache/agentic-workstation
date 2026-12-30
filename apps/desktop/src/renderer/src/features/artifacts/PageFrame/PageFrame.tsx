import clsx from 'clsx'

import { artifactPageUrl } from '@shared/artifacts'

import { MissingPage } from '../MissingPage/MissingPage'
import { usePageBridge } from './PageFrame.hooks'
import styles from './PageFrame.module.scss'
import type { PageFrameProps } from './PageFrame.types'

/**
 * Сама страница. Её отдаёт главный процесс своим адресом; цвет меняется на открытой, без
 * перезагрузки, а новая версия - новый адрес, и фрейм читает её заново. allow-forms - для поля
 * комментария: без него Chromium не даёт форме даже события, а уйти ей всё равно некуда (CSP).
 */
export const PageFrame = ({ card, version, commentsAsk, isShown }: PageFrameProps) => {
  const { frame, state } = usePageBridge({ card, version, commentsAsk, isShown })

  return (
    <div className={styles.page} hidden={!isShown}>
      <iframe
        key={version}
        ref={frame}
        className={clsx(styles.frame, state === 'ready' && styles.ready)}
        aria-label={card.title}
        src={artifactPageUrl(card.id, version)}
        sandbox="allow-scripts allow-same-origin allow-forms"
        allow="clipboard-write; fullscreen"
      />
      {state === 'missing' && <MissingPage />}
    </div>
  )
}
