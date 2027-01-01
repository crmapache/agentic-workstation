import { app } from 'electron'

import { PROFILE_DIR_ENV } from '../app-profile'
import { canvasSkill, artifactSkill } from '../artifacts/artifact-skill'
import type { ComputerRuntime } from '../computer/computer-runtime'
import { skillPlaces, keepIdeSkill, installIdeSkill } from '../skills/ide-skill'
import { desktopEndpoint, microphoneAllowed } from '../voice/desktop-endpoint'
import type { VoiceRuntime } from '../voice/voice-setup'
import type { PanelsPort } from '../remote/bridge/bridge-ports'
import { ownerOf } from '../remote/bridge/panels'
import { walkthroughCallOf } from './walkthrough-call'
import { dialWalkthrough } from './walkthrough-dial'
import { WALKTHROUGH_SKILL } from './walkthrough-skill'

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

  const skills = [WALKTHROUGH_SKILL, artifactSkill(), canvasSkill()]

  // В данные IDE - всегда: проектам «только проектный харнес» (ADR 0319) она отдаёт их оттуда.
  void Promise.all(skills.map((skill) => keepIdeSkill(skill, app.getPath('userData')))).catch(
    (error: unknown) => console.warn('[skills] a skill of the IDE was not kept:', error),
  )

  // Скиллы IDE - walkthrough (ADR 0142) и artifact (ADR 0278) - только из собранной IDE: dev, копия окна и проверки со своим
  // профилем их не трогают - иначе dev и установленная переписывали бы текст друг друга.
  if (app.isPackaged && !process.env[PROFILE_DIR_ENV]) {
    void skillPlaces()
      .then(async (places) => {
        for (const skill of skills) await installIdeSkill(skill, places)
      })
      .catch((error: unknown) => console.warn('[skills] a skill was not written:', error))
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
