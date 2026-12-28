import { isIdeOwnKind } from '@shared/connector-kinds'
import type { ConnectorKind } from '@shared/connectors'

import type { AttachmentLink, AttachmentCaller } from './attachment-desk'

/** Замок проекта на вызовах шлюза коннекторов (ADR 0302); полки у коннектора нет (тесты) - замка тоже. */
type Link = AttachmentLink | null | undefined

/** Из проекта процесса уходят только проверенные файлы. */
export const isGuarded = (link: Link, { projectPath }: AttachmentCaller): boolean =>
  link?.guard.covers(projectPath) ?? false

/**
 * Чужой коннектор в проекте с замком получает файл не с полки - отказ словами; иначе null. Свои
 * инструменты IDE сверяют файлы сами: каждый знает, куда его кладёт.
 */
export const fileRefusal = async (
  link: Link,
  kind: ConnectorKind,
  tool: string,
  args: Record<string, unknown>,
  caller: AttachmentCaller,
): Promise<string | null> =>
  isIdeOwnKind(kind) ? null : ((await link?.deskFor(caller)?.refuseForeign(tool, args)) ?? null)
