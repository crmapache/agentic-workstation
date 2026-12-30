import { join } from 'node:path'

import { isWorking } from '@shared/conversation'
import type { FeedPatch } from '@shared/conversation-feed'
import { PROVIDER_IDS } from '@shared/providers'

import type { ConnectorsService } from '../connectors/connectors-service'
import { broadcast } from '../ipc/broadcast'
import { RecordingDesk } from '../recordings/recording-desk'
import type { RecordedChat } from '../recordings/recording-desk'
import { RECORDING_WIDTH } from '../recordings/recording-session'
import { RecordingStore } from '../recordings/recording-store'
import type { PanelRegistry } from '../agents/panel/panel-registry'
import { LiveDesk } from './live-desk'
import { shrinkPicture } from './shrink-picture'
import { WindowLive } from './window-live'

/** Живая картинка работы ИИ (ADR 0310) и её записи (ADR 0311). */
export type LiveRuntime = {
  desk: LiveDesk
  window: WindowLive
  recordings: RecordingStore
  /** Состояние какой-то панели поменялось: ход мог кончиться. */
  conversationsChanged: () => void
  heard: (patch: FeedPatch) => void
  shutdown: () => Promise<void>
}

export const startLiveView = async (setup: {
  dataDir: string
  panels: PanelRegistry
  connectors: ConnectorsService
  isRecording: () => boolean
  /** Записи поменялись - телефону. */
  onRecordings: () => void
}): Promise<LiveRuntime> => {
  const { panels, connectors } = setup
  const chat = (conversationId: string): RecordedChat | null => {
    for (const provider of PROVIDER_IDS) {
      const conversation = panels
        .find(provider)
        ?.getState()
        .conversations.find(({ id }) => id === conversationId)

      if (conversation) {
        const { projectPath, sessionId } = conversation

        return { projectPath, sessionId, isWorking: isWorking(conversation) }
      }
    }

    return null
  }
  // Экран главнее вкладки: взялся за мышь - смотреть надо туда.
  const sources = [connectors.computer.live, connectors.browserBridge.live]
  const desk = new LiveDesk(sources, (id) => chat(id)?.isWorking ?? false)
  const recordings = await RecordingStore.open(join(setup.dataDir, 'recordings'))
  const recorder = new RecordingDesk({
    live: desk,
    sources,
    store: recordings,
    chat,
    isOn: setup.isRecording,
    shrink: (jpeg) => shrinkPicture(jpeg, { width: RECORDING_WIDTH, quality: 55 }),
  })

  recordings.onChange = (projectPath) => {
    broadcast('recordings:changed', { projectPath, recordings: recordings.of(projectPath) })
    setup.onRecordings()
  }

  return {
    desk,
    recordings,
    window: new WindowLive(desk, {
      view: (conversationId, view) => broadcast('live:changed', { conversationId, view }),
      picture: (conversationId, picture) => broadcast('live:picture', { conversationId, picture }),
    }),
    conversationsChanged: () => {
      desk.conversationsChanged()
      recorder.conversationsChanged()
    },
    heard: (patch) => recorder.heard(patch),
    shutdown: () => recorder.shutdown(),
  }
}
