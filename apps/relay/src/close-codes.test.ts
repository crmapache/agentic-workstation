import { it, expect } from 'vitest'

import * as claimCodes from '@agentic-workstation/remote-protocol/relay-claim'
import * as closeCodes from '@agentic-workstation/remote-protocol/relay-close'

import { CLOSE_UNPROVEN, CLOSE_PROOF_LATE, CLOSE_WRONG_KIND } from './claim.ts'
import { CLOSE_POLICY, CLOSE_DISPLACED, CLOSE_BAD_ADDRESS, CLOSE_BAD_VERSION } from './hub.ts'

/**
 * Свои коды закрытия у релея - те же, что у протокола IDE и телефона: по ним клиенты решают,
 * повторять ли. Разошлись - IDE повторяла бы безнадёжное или сдавалась на сетевом сбое.
 */
it('коды закрытия релея совпадают с протоколом', () => {
  expect([CLOSE_BAD_ADDRESS, CLOSE_BAD_VERSION, CLOSE_DISPLACED, CLOSE_POLICY]).toEqual([
    closeCodes.CLOSE_BAD_ADDRESS,
    closeCodes.CLOSE_BAD_VERSION,
    closeCodes.CLOSE_DISPLACED,
    closeCodes.CLOSE_POLICY,
  ])
  expect([CLOSE_UNPROVEN, CLOSE_PROOF_LATE, CLOSE_WRONG_KIND]).toEqual([
    claimCodes.CLOSE_UNPROVEN,
    claimCodes.CLOSE_PROOF_LATE,
    claimCodes.CLOSE_WRONG_KIND,
  ])
})
