import type { CloudInvokeContract } from '@shared/ipc/cloud.contract'

import type { CloudService } from '../cloud/cloud-service'
import type { InvokeHandlers } from './handle'
import { assertString } from './validate'

type CloudChannels = keyof CloudInvokeContract

/** Каналы облака IDE (ADR 0102, 0208): проверить запрос и позвать сервис. */
export const createCloudHandlers = (cloud: CloudService): Pick<InvokeHandlers, CloudChannels> => ({
  'cloud:state': () => cloud.state(),
  'cloud:copyKey': () => cloud.copyKey(),
  'cloud:useKey': ({ key }) => {
    assertString(key, 'key')

    return cloud.useKey(key)
  },
  'cloud:setEnabled': ({ enabled }) => cloud.setEnabled(enabled === true),
  'cloud:startOver': () => cloud.startOver(),
})
