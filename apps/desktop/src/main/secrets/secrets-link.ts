import type { SecretAccess } from './secret-access'
import type { SecretEdits } from './secret-edits'
import type { SecretsService } from './secrets-service'

/**
 * Связь коннекторов с хранилищем секретов (ADR 0168), как у уведомлений (InboxLink): коннекторы
 * и шлюз поднимаются раньше хранилища - оно встаёт сюда, когда поднимется. До этого инструменты
 * с секретами отказывают словами, а маска ответов пуста: секретов ещё нечем подставить.
 */
export class SecretsLink {
  service: SecretsService | null = null
  access: SecretAccess | null = null
  /** Правка и удаление записей по просьбе ИИ, с «да» человека (ADR 0252). */
  edits: SecretEdits | null = null

  /** Маска ответов инструментов (secret-scrub.ts); хранилища ещё нет - null. */
  scrub(): RegExp | null {
    return this.service?.scrub() ?? null
  }
}
