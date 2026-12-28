import type { AttachmentsInvokeContract } from '@shared/ipc/attachments.contract'

import type { AttachmentsRuntime } from '../attachments/attachment-setup'
import type { InvokeHandlers } from './handle'
import { assertFlag, assertString } from './validate'

/** Каналы файлов, которые ИИ прикладывает людям (ADR 0302): замок ставит и файл разрешает человек. */
export const createAttachmentsHandlers = (
  attachments: AttachmentsRuntime,
): Pick<InvokeHandlers, keyof AttachmentsInvokeContract> => ({
  'attachments:guard': () => attachments.guard(),
  'attachments:setGuard': ({ projectPath, on }) => {
    assertString(projectPath, 'projectPath')

    return attachments.setGuard(projectPath, assertFlag(on, 'on'))
  },
  'attachments:card': ({ id }) => {
    assertString(id, 'id')

    return attachments.service.card(id)
  },
  'attachments:allow': ({ id }) => {
    assertString(id, 'id')

    return attachments.service.allow(id)
  },
  'attachments:open': ({ id }) => {
    assertString(id, 'id')

    return attachments.open(id)
  },
})
