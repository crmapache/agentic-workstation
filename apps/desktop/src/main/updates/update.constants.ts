import { MINUTE_MS } from '@shared/time-units'

import { IS_WINDOWS } from '../platform'
import packageJson from '../../../package.json'

/**
 * Публичный репозиторий, куда /build выкладывает сборки. Отдельный от кода:
 * качать обновления приложение должно без токена. Задаётся в package.json, оттуда
 * же его читают скилл /build и скрипт манифеста.
 */
const RELEASES_REPO = packageJson.agenticWorkstation.releasesRepo

/** Манифест последнего релиза. GitHub сам ведёт /latest на новейший релиз. */
export const UPDATE_FEED_URL = `https://github.com/${RELEASES_REPO}/releases/latest/download/latest.json`

export const RELEASE_PAGE_URL = `https://github.com/${RELEASES_REPO}/releases/latest`

/**
 * Подменяет адрес манифеста. Нужна, чтобы прогнать обновление целиком на своей
 * машине с локальным сервером, не выпуская релиз (см. docs/releasing.md).
 */
export const UPDATE_FEED_OVERRIDE_ENV = 'AGENTIC_WORKSTATION_UPDATE_FEED'

/** Ключ сборки в манифесте: платформа и архитектура - мак на Apple Silicon или Windows x64. */
export const UPDATE_ASSET_KEY = IS_WINDOWS ? 'win-x64' : 'mac-arm64'

/** Ключ сборки Windows в манифесте - он же входит в подписанную строку (win-update.ts). */
export const WINDOWS_ASSET_KEY = 'win-x64'

/**
 * Открытый ключ подписи обновлений Windows (Ed25519, ADR 0048). Сертификата подписи кода для
 * Windows у проекта нет, а контрольную сумму подменил бы тот же, кто подменил релиз: поэтому
 * сумму установщика подписывает закрытый ключ с машины выпуска
 * (agentic-workstation-update-signing.pem, docs/code-signing.md), и установщик без этой подписи
 * не запускается. Новый ключ - только новым ADR: старые копии его не примут.
 */
export const WINDOWS_UPDATE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAX7BOxUJVe3olCQa7XL0pHaQ0f+xNpwtBfFRPHb4ra8Q=
-----END PUBLIC KEY-----
`

/**
 * Ключи установщика обновления Windows (ADR 0124). Без /S: тихий установщик NSIS, когда не может
 * закрыть старую версию или удалить её файлы, уходит молча, и человек видит только исчезнувшую
 * IDE. С окном он показывает полоску установки, а на сбое - окно с Retry. --updated - это
 * обновление: установщик не спрашивает «закрыть приложение?», а гасит его сам, и не трогает
 * ярлыки; --force-run - после установки открывает новую версию.
 */
export const WINDOWS_INSTALLER_ARGS = ['--updated', '--force-run']

/**
 * Сколько сторож установки на Windows ждёт выхода IDE: сохранение редактора, сценарии и
 * процессы Claude укладываются в секунды, минута - с запасом.
 */
export const INSTALLER_WAIT_MS = 60_000

/**
 * Сколько IDE ждёт, пока сторож скажет, что выполняется (ADR 0272): холодный PowerShell при
 * антивирусе поднимается секунды, а их тут два подряд. Не сказал - IDE не выходит.
 */
export const WATCHER_READY_MS = 30_000

/**
 * Сколько символов командной строки процесса из папки установки пишет в журнал сторож: по ним
 * видно, что это было (host браузера, помощник терминала), а флаги Chromium дальше не нужны.
 */
export const WATCH_LOG_COMMAND_CHARS = 300

/** Первая проверка не мешает старту окна. */
export const FIRST_CHECK_DELAY_MS = 10_000

/**
 * Раз в 10 минут (ADR 0182): выпуск, сделанный не из панели этой IDE (терминал, другой
 * компьютер), должен всплыть вскоре, а не через часы. Манифест - пара килобайт с GitHub.
 */
export const CHECK_INTERVAL_MS = 10 * MINUTE_MS

/** После пробуждения: Wi-Fi переподключается несколько секунд. */
export const RESUME_CHECK_DELAY_MS = 10_000

export const FEED_TIMEOUT_MS = 15_000

/** Скачивание zip: порядка сотни мегабайт, на медленной сети это минуты. */
export const DOWNLOAD_TIMEOUT_MS = 15 * 60 * 1000

/**
 * Папка рядом с установленным приложением, куда распаковывается новая версия.
 * Рядом - чтобы подмена была переименованием на том же диске, а не копированием.
 */
export const STAGING_DIR_NAME = '.agentic-workstation-update'

/**
 * Старая версия на время подмены, внутри той же папки. Если новая не встала,
 * её возвращают на место.
 */
export const BACKUP_BUNDLE_NAME = 'previous.app'

/** Сколько ждать выхода приложения перед подменой, в десятых долях секунды. */
export const SWAP_WAIT_TICKS = 300

/**
 * Подмена приложения. Запускается отдельным процессом, который переживает выход
 * IDE: ждёт, пока процесс завершится, переставляет бандлы и открывает новую версию.
 * Не встала новая - возвращает старую и открывает её. Пишет журнал в logs.
 *
 * Аргументы: pid, установленное приложение, новое, путь бэкапа, журнал, ожидание, «background»
 * или пусто (открыть новую версию в фоне, не поверх окон человека), дальше - переменные
 * окружения перезапущенной версии (NAME=value), сколько есть. Массивов у sh нет, поэтому
 * переменные лежат строками, а флаги open собираются в позиционных аргументах функции.
 */
export const SWAP_SCRIPT = `
pid="$1"; target="$2"; staged="$3"; backup="$4"; log="$5"; ticks="$6"; background="$7"
shift 7
relaunch_env=$(printf '%s\\n' "$@")
relaunch() {
  set -- "$1"
  while IFS= read -r pair; do
    if [ -n "$pair" ]; then set -- --env "$pair" "$@"; fi
  done <<EOF
$relaunch_env
EOF
  if [ -n "$background" ]; then set -- -g "$@"; fi
  open "$@"
}
mkdir -p "$(dirname "$log")"
exec >>"$log" 2>&1
echo "$(date '+%F %T') update: waiting for pid $pid"
i=0
while kill -0 "$pid" 2>/dev/null; do
  i=$((i + 1))
  if [ "$i" -gt "$ticks" ]; then
    echo "update: app did not quit, giving up"
    rm -rf "$(dirname "$staged")"
    exit 1
  fi
  sleep 0.1
done
rm -rf "$backup"
if ! mv "$target" "$backup"; then
  echo "update: cannot move the installed app aside"
  rm -rf "$(dirname "$staged")"
  relaunch "$target"
  exit 1
fi
if mv "$staged" "$target"; then
  xattr -dr com.apple.quarantine "$target" 2>/dev/null
  rm -rf "$backup"
  echo "update: installed"
else
  echo "update: cannot move the new app in, restoring the previous one"
  mv "$backup" "$target"
fi
rm -rf "$(dirname "$staged")"
relaunch "$target"
`
