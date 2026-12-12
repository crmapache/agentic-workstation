import type { HarnessItem } from '@shared/harness'
import type { Project } from '@shared/workspace'

export type ItemModalProps = { items: readonly HarnessItem[]; project: Project | null }

export type ItemFactsProps = { item: HarnessItem }

/** Сведение окна: подпись и значение; моноширинное - путь файла. */
export type ItemFact = { key: string; label: string; value: string; code?: boolean | undefined }
