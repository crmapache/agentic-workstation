import type { HarnessItem, HarnessState } from '@shared/harness'

import type { ItemSection } from '../harness.types'

export type SyncControlProps = { state: HarnessState }

export type LanguagePickerProps = { state: HarnessState }

export type ProviderPickerProps = { items: readonly HarnessItem[] }

export type HarnessSectionsProps = { sections: readonly ItemSection[] }

export type HarnessTileProps = { item: HarnessItem }

export type SyncNoticeProps = { state: HarnessState }
