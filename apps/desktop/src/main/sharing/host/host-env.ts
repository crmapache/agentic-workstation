import { IS_WINDOWS } from '../../platform'
import type { Environment } from '../../process/shell-env'

/** Что процессу гостя нужно от системы: сеть через прокси, сертификаты, язык. */
const KEPT = [
  'HTTP_PROXY',
  'HTTPS_PROXY',
  'ALL_PROXY',
  'NO_PROXY',
  'http_proxy',
  'https_proxy',
  'all_proxy',
  'no_proxy',
  'SSL_CERT_FILE',
  'SSL_CERT_DIR',
  'NODE_EXTRA_CA_CERTS',
  'LANG',
  'LC_ALL',
  'SystemRoot',
  'windir',
  'ComSpec',
]

/**
 * Окружение процесса гостя - с чистого листа: в оболочке хозяина лежат ключи и токены. Домашняя
 * папка - своя у ключа: Codex, например, сам ищет скиллы в `~/.agents` хозяина.
 */
export const hostEnv = (base: Environment, home: string, temp: string): Environment => ({
  ...Object.fromEntries(
    KEPT.flatMap((name) => {
      const value = base[name]

      return value ? [[name, value] as const] : []
    }),
  ),
  PATH: IS_WINDOWS ? `${base['SystemRoot'] ?? 'C:\\Windows'}\\System32` : '/usr/bin:/bin',
  HOME: home,
  TMPDIR: temp,
  ...(IS_WINDOWS && {
    USERPROFILE: home,
    APPDATA: home,
    LOCALAPPDATA: home,
    TEMP: temp,
    TMP: temp,
  }),
})
