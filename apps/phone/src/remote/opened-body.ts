import type { AgentMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import { parseAgentMessage } from '@agentic-workstation/remote-protocol/agent-messages'
import type { AudioFrame } from '@agentic-workstation/remote-protocol/audio-frame'
import { decodeAudio, isAudioBody } from '@agentic-workstation/remote-protocol/audio-frame'
import { decodeBody } from '@agentic-workstation/remote-protocol/body'
import type { PictureFrame } from '@agentic-workstation/remote-protocol/picture-frame'
import { decodePictureFrame } from '@agentic-workstation/remote-protocol/picture-frame'

/** Открытое тело кадра IDE: слово протокола, звук звонка (ADR 0104) или живая картинка (ADR 0310). */
export type OpenedBody =
  { audio: AudioFrame } | { picture: PictureFrame } | { message: AgentMessage }

/** Что в открытом теле; ничего из этого - null. Звук и картинка узнаются по первому байту. */
export const readOpened = (bytes: Uint8Array): OpenedBody | null => {
  if (isAudioBody(bytes)) {
    const audio = decodeAudio(bytes)

    return audio ? { audio } : null
  }

  const picture = decodePictureFrame(bytes)

  if (picture) return { picture }

  const message = parseAgentMessage(decodeBody(bytes))

  return message ? { message } : null
}
