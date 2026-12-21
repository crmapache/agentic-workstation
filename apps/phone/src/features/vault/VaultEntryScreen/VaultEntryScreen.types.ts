/**
 * Что человек набрал на экране записи: значения - только в состоянии экрана, не в кэше запросов, и
 * уходят вместе с экраном. Поля и переменные - по id, который назвала IDE.
 */
export type VaultForm = {
  username: string
  password: string
  totp: string
  note: string
  fields: Record<string, string>
  vars: Record<string, string>
}
