import { basename } from 'node:path'

/**
 * Что полка не берёт никогда (ADR 0302): ключи, пароли и файлы окружения. Людям такое ИИ не
 * отправляет вовсе - надо, отправит человек. Чистые функции - держит тест.
 */

/** Имена, за которыми секрет стоит всегда; образцы (.env.example) - не секрет. */
const SECRET_NAMES: readonly RegExp[] = [
  /^\.env(?!.*(?:example|sample|template)).*$/i,
  /^id_(?:rsa|dsa|ecdsa|ed25519)(?:_sk)?$/i,
  /\.(?:p12|pfx|jks|keystore|kdbx|ppk|keychain|keychain-db)$/i,
  /^\.(?:netrc|npmrc|pgpass|git-credentials|htpasswd)$/i,
]

/** Закрытый ключ внутри текста: .pem и .key бывают и открытыми, поэтому решает содержимое. */
const PRIVATE_KEY = /-----BEGIN (?:[A-Z]+ )*PRIVATE KEY(?: BLOCK)?-----/

export const isSecretName = (path: string): boolean =>
  SECRET_NAMES.some((pattern) => pattern.test(basename(path)))

/** Что полка нашла в файле: имя, содержимое архива, текст. Секретов нет - null. */
export const secretIn = (
  file: { name: string; members: readonly string[]; text: string },
  vault: RegExp | null,
): string | null => {
  if (isSecretName(file.name)) return `${file.name} is a file of keys or passwords.`

  const member = file.members.find(isSecretName)

  if (member) return `The archive has ${member} inside: a file of keys or passwords.`
  if (PRIVATE_KEY.test(file.text)) return 'There is a private key inside the file.'

  // Выражение маски общее и с флагом g: search не двигает его lastIndex.
  return vault && file.text.search(vault) !== -1
    ? "There is a value from the user's vault inside the file."
    : null
}
