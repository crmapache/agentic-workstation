import { useTranslation } from 'react-i18next'

import { clockLabel, weekdayDayLabel } from '../../../lib/dates.utils'
import { invoke } from '../../../lib/ipc'
import { useArtifacts, useOpenArtifact } from '../../../state/artifacts.queries'
import { useMeetingSpot } from '../../../state/calendar.queries'
import { useClockFormat } from '../../../state/ide-prefs.queries'
import { useInboxUiStore } from '../../../state/inbox-ui.store'
import { useInbox } from '../../../state/inbox.queries'
import { useLayoutStore } from '../../../state/layout.store'
import { useShowMeeting } from '../../../state/show-meeting.context'
import { useTrackerSpot } from '../../../state/tracker.queries'
import { useActiveProject } from '../../../state/workspace.queries'
import type { LinkPlace } from './IdeLink.types'

/** Страница или холст - на виде Artifacts, чужого проекта - в его вкладке. */
export const useArtifactPlace = (id: string): LinkPlace | null => {
  const { t } = useTranslation()
  const { data } = useArtifacts()
  const open = useOpenArtifact()

  if (!data?.isReady) return null

  const card = data.items.find((item) => item.id === id)

  if (!card) return { state: 'gone', title: t('artifacts.card.gone') }
  if (card.trashedAt !== null) return { state: 'gone', title: t('artifacts.card.trashed') }

  return {
    state: 'open',
    title: card.title,
    action: t('artifacts.openNamed', { title: card.title }),
    open: () => open(card),
  }
}

/** Карточка, колонка или день - на доске своего проекта, обводкой и без окна, как номер «#702». */
export const useTrackerPlace = (id: string): LinkPlace | null => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const { data: spot } = useTrackerSpot(project, id)

  if (!project || spot === undefined) return null
  if (spot === null) return { state: 'gone', title: t('agentPanel.links.trackerGone') }
  if (spot.projectPath === null)
    return { state: 'away', title: t('agentPanel.links.projectAway', { title: spot.title }) }

  return {
    state: 'open',
    title: spot.title,
    action: t('agentPanel.cards.show'),
    open: () => void invoke('tracker:pointOut', { projectId: project.id, id }),
  }
}

/** Встреча - карточкой на сетке календаря; её календарь спрятан - открывается их список. */
export const useMeetingPlace = (key: string): LinkPlace | null => {
  const { t } = useTranslation()
  const { data: meeting } = useMeetingSpot(key)
  const showMeeting = useShowMeeting()
  const clockFormat = useClockFormat()

  if (!showMeeting || meeting === undefined) return null
  if (meeting === null) return { state: 'gone', title: t('agentPanel.links.meetingGone') }

  const day = meeting.allDay ? new Date(`${meeting.allDay}T00:00`).getTime() : meeting.start
  const when = [
    weekdayDayLabel(day),
    ...(meeting.allDay ? [] : [clockLabel(meeting.start, clockFormat)]),
  ].join(', ')
  const named = `${meeting.title || t('calendar.event.noTitle')} · ${when}`

  return {
    state: 'open',
    title: meeting.isVisible ? named : t('agentPanel.links.meetingHidden', { title: named }),
    action: t('agentPanel.links.showMeeting'),
    open: () => showMeeting(meeting),
  }
}

/** Уведомление - раскрытым на своей вкладке, и закрытое тоже. */
export const useNoticePlace = (id: string): LinkPlace | null => {
  const { t } = useTranslation()
  const { data } = useInbox()

  if (!data) return null

  const item = data.items.find((one) => one.id === id)

  if (!item) return { state: 'gone', title: t('agentPanel.links.noticeGone') }

  return {
    state: 'open',
    title: item.title || t(`inbox.kinds.${item.kind}`),
    action: t('agentPanel.links.showNotice'),
    open: () => {
      useInboxUiStore.getState().reveal(id)
      useLayoutStore.getState().showMainView('inbox')
    },
  }
}
