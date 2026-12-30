import { LIVE_PICTURES } from '@shared/live-pictures'
import type { LiveViewInvokeContract } from '@shared/ipc/live-view.contract'

import type { LiveRuntime } from '../live-view/live-setup'
import type { InvokeHandlers } from './handle'
import { assertOneOf, assertString } from './validate'

const assertPlace = (value: unknown, name: string): number => {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0)
    throw new Error(`Недопустимое место в файле: ${name}`)

  return value
}

/** Каналы живой картинки работы ИИ (ADR 0310) и её записей (ADR 0311). */
export const createLiveViewHandlers = ({
  window,
  recordings,
}: LiveRuntime): Pick<InvokeHandlers, keyof LiveViewInvokeContract> => ({
  'live:watch': ({ conversationId, pictures }) => {
    assertString(conversationId, 'conversationId')
    window.watch(conversationId, assertOneOf(pictures, LIVE_PICTURES, 'pictures'))
  },
  'live:unwatch': ({ conversationId }) => {
    assertString(conversationId, 'conversationId')
    window.unwatch(conversationId)
  },
  'recordings:list': ({ projectPath }) => {
    assertString(projectPath, 'projectPath')

    return recordings.of(projectPath)
  },
  'recordings:map': ({ id }) => {
    assertString(id, 'id')

    return recordings.map(id)
  },
  'recordings:read': ({ id, from, to }) => {
    assertString(id, 'id')

    return recordings.read(id, assertPlace(from, 'from'), assertPlace(to, 'to'))
  },
  'recordings:delete': ({ id }) => {
    assertString(id, 'id')

    return recordings.delete(id)
  },
  'recordings:clear': async () => {
    await recordings.clear()

    return recordings.usage()
  },
  'recordings:usage': () => recordings.usage(),
})
