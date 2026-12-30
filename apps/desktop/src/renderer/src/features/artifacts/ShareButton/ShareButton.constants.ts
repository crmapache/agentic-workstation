import type { ParseKeys } from 'i18next'

import type { ArtifactShareOutcome } from '@shared/artifacts'

type Refusal = Extract<ArtifactShareOutcome, { ok: false }>['code']

/** Почему доступ не поменялся - словами, что с этим делать. */
export const REFUSAL_KEYS: Record<Refusal, ParseKeys> = {
  noAccount: 'artifacts.share.refusals.noAccount',
  otherAccount: 'artifacts.share.refusals.otherAccount',
  full: 'artifacts.share.refusals.full',
  offline: 'artifacts.share.refusals.offline',
  coming: 'artifacts.share.refusals.coming',
  cancelled: 'artifacts.share.refusals.offline',
  // Кнопки у холста нет; ответ держит тип.
  canvas: 'artifacts.share.refusals.canvas',
}
