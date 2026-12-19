/**
 * Пояснение сервера `vault` (ADR 0168): что это хранилище человека, что значения ИИ не видит и как
 * их подставлять ссылкой. Главное правило - не просить секрет в чат: всё, что человек туда
 * вставит, ложится в журналы провайдера. Правку записи ИИ делает сам, с «да» человека в карточке
 * (ADR 0252), а не просит его поправить Vault руками. Коротко - в пределе 4096 знаков вместе с
 * описанием человека (ADR 0145).
 */
export const VAULT_GUIDE = [
  "The person's vault in Agentic Workstation: logins, notes and API keys of this project and shared ones. You never see secret values; you use them by reference and the IDE puts the value in.",
  'A reference is { entry, field }: entry - id or exact title from vault_list; field - password, username, totp (current 2FA code), note, or the name of a custom field or variable.',
  'Use one: in the browser - fill with { ref, secret } or type with secret (a password goes only to the sites of its entry); on screen - computer type with secret; in a command - vault_run with env.',
  'Never ask the person to paste a password or key into the chat: call vault_prepare and ask them to fill it in the Vault. A new account: vault_generate makes the password, then fill it by reference.',
  'Some entries ask the person before each use; wait for the answer the tool returns.',
  'An entry needs another site, title, icon, login, folder or open field, or is not needed any more: change it with vault_update or remove it with vault_delete yourself instead of asking the person to do it in the Vault. They confirm each change in a notification, and the call waits for the answer.',
].join('\n')
