import { MonitorCog } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { ComputerButtons } from '../ComputerButtons/ComputerButtons'
import { useRouter } from '../../lib/router.store'
import { useDesk } from '../../state/desk.queries'
import { useLiveWindowStore } from '../../state/live-window.store'
import { BAR_ICON_SIZE, TWO_ROW_ALIGN_IGNORE } from './ComputerBar.constants'
import { useConversationRoute } from './ComputerBar.hooks'
import styles from './ComputerBar.module.scss'
import { computerWho, computerNote } from './ComputerBar.utils'

/**
 * ИИ занимает экран компьютера (Computer Use, ADR 0259): чья работа, что делает и кнопки капсулы -
 * узкой полосой под шапкой на каждом экране этой IDE. Нажатие на слова открывает тот разговор: там
 * живая картинка (ADR 0310). Экран свободен или уже стоит картинкой на этой странице - полосы нет.
 */
export const ComputerBar = ({ agentId }: { agentId: string }) => {
  const { t } = useTranslation()
  const navigate = useRouter((state) => state.navigate)
  const screenOf = useLiveWindowStore((state) => state.screenOf)
  const computer = useDesk(agentId)?.computer ?? null
  const chat = useConversationRoute(agentId, computer?.conversationId ?? null)

  if (!computer) return null

  // Тот же экран уже живой картинкой на этой странице - с теми же кнопками.
  if (computer.conversationId && computer.conversationId === screenOf) return null

  const note = computerNote(t, computer)
  const words = (
    <>
      <MonitorCog
        className={styles.icon}
        size={BAR_ICON_SIZE}
        data-align-ignore={TWO_ROW_ALIGN_IGNORE}
        aria-hidden
      />
      <span className={styles.words}>
        <span className={styles.who}>{computerWho(t, computer)}</span>
        {note && <span className={styles.said}>{note}</span>}
      </span>
    </>
  )

  return (
    <div className={styles.bar} role="status">
      {chat ? (
        <button type="button" className={styles.open} onClick={() => navigate(chat)}>
          {words}
        </button>
      ) : (
        <span className={styles.open}>{words}</span>
      )}
      <ComputerButtons agentId={agentId} computer={computer} />
    </div>
  )
}
