import { useCallback } from 'react'
import type { ReactNode } from 'react'

import { useOpenFile } from '../../actions/open-file'
import { useShowCardOnBoard } from '../../actions/show-card'
import { showMeetingInCalendar } from '../../actions/show-meeting'
import { useRunInTerminal } from '../../actions/terminal-dock'
import { ARTIFACT_CARD } from '../../views/artifact-card'
import { AccountLinkContext } from '../../../state/account-link.context'
import { ArtifactCardContext } from '../../../state/artifact-card.context'
import { OpenCalendarSettingsContext } from '../../../state/calendar-settings-link.context'
import { OpenFileContext } from '../../../state/open-file.context'
import { ShowCardContext } from '../../../state/show-card.context'
import { ShowMeetingContext } from '../../../state/show-meeting.context'
import { RunInTerminalContext } from '../../../state/terminal-run.context'
import { useSettingsStore } from '../../../features/settings/settings.store'

/**
 * Действия раскладки, которые нужны фичам, не видящим друг друга: открыть файл (дерево и
 * редактор), показать карточку на доске трекера и встречу в календаре, набрать команду в терминале, открыть настройки
 * календаря и аккаунт, карточка страницы в ленте чата. Workbench кладёт их в контексты над всеми зонами.
 */
export const WorkbenchActions = ({ children }: { children: ReactNode }) => {
  const openFile = useOpenFile()
  const showCard = useShowCardOnBoard()
  const runInTerminal = useRunInTerminal()
  const openSection = useSettingsStore((state) => state.openSection)
  const openAccount = useCallback(() => openSection('account'), [openSection])
  const openCalendarSettings = useCallback(() => openSection('calendar'), [openSection])

  return (
    <OpenFileContext value={openFile}>
      <ShowCardContext value={showCard}>
        <RunInTerminalContext value={runInTerminal}>
          <OpenCalendarSettingsContext value={openCalendarSettings}>
            <AccountLinkContext value={openAccount}>
              <ArtifactCardContext value={ARTIFACT_CARD}>
                <ShowMeetingContext value={showMeetingInCalendar}>{children}</ShowMeetingContext>
              </ArtifactCardContext>
            </AccountLinkContext>
          </OpenCalendarSettingsContext>
        </RunInTerminalContext>
      </ShowCardContext>
    </OpenFileContext>
  )
}
