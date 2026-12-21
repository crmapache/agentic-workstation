import { app } from 'electron'

import { PROFILE_DIR_ENV } from '../app-profile'
import type { ComputerRuntime } from '../computer/computer-runtime'
import { desktopEndpoint, microphoneAllowed } from '../voice/desktop-endpoint'
import type { VoiceRuntime } from '../voice/voice-setup'
import type { PanelsPort } from '../remote/bridge/bridge-ports'
import { ownerOf } from '../remote/bridge/panels'
import { walkthroughCallOf } from './walkthrough-call'
import { dialWalkthrough } from './walkthrough-dial'
import { skillPlaces, installWalkthroughSkill } from './walkthrough-skill'

/**
 * Связка голоса, показа Walkthrough и Computer Use (ADR 0134, 0135, 0140, 0142, 0150): пауза и
 * микрофон звонка - кнопки капсулы, показу - звонок его разговора, звонку по скиллу - те же
 * проверки и тот же звонок, что у кнопки звонка в поле ввода, скилл - в папки скиллов человека.
 * Голос поднимается после коннекторов, поэтому связку ставит сборка сразу после него.
 */
export const wireWalkthrough = (parts: {
  computer: ComputerRuntime
  voice: VoiceRuntime
  panels: () => Pick<PanelsPort, 'list'>
  /** Готов ли в проекте показ: Walkthrough, Computer Use и Browser видны ему. */
  isReady: (projectPath: string) => boolean
}): void => {
  const { computer, voice } = parts

  computer.callButtons = {
    pause: (callId, on) => voice.service.pause(callId, on),
    mute: (callId, on) => voice.service.call(callId)?.mute(on),
  }

  // Подсветка, вопросы и действия Computer Use - в такт голосу звонка, кнопки пульта - ему же.
  computer.walkthrough.call = (conversationId) => {
    const call = voice.service.callIn(conversationId)

    return call && walkthroughCallOf(call)
  }

  // Скилл walkthrough (ADR 0142) - только из собранной IDE: dev, копия окна и проверки со своим
  // профилем их не трогают - иначе dev и установленная переписывали бы текст друг друга.
  if (app.isPackaged && !process.env[PROFILE_DIR_ENV]) {
    void skillPlaces()
      .then(installWalkthroughSkill)
      .catch((error: unknown) => console.warn('[walkthrough] the skill was not written:', error))
  }

  // Звонок с экраном по скиллу: то же, что кнопка звонка в поле ввода этого чата.
  computer.dial.start = (conversationId) =>
    dialWalkthrough(conversationId, {
      ownerOf: (id) => {
        const owner = ownerOf(parts.panels(), id)

        return (
          owner && { provider: owner.panel.provider, projectPath: owner.conversation.projectPath }
        )
      },
      isReady: parts.isReady,
      voice: () => voice.service.view(),
      microphone: microphoneAllowed,
      start: (request) => voice.service.start(desktopEndpoint, request),
    })
}
