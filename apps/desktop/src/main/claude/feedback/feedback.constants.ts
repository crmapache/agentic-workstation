/** Приёмник отзывов автора (feedback-service в репозитории ACC): пересылает их в телеграм. */
export const FEEDBACK_SERVICE_URL = 'https://feedback.mzpizote.com'

export const FEEDBACK_PATH = '/v1/feedback'

/**
 * Адрес и ключ можно подменить переменными окружения - проверять всю цепочку против
 * сервиса на своей машине, а не против опубликованного (так же, как -PfeedbackUrl у ACC).
 */
export const FEEDBACK_URL_ENV = 'AMAZING_IDE_FEEDBACK_URL'
export const FEEDBACK_KEY_ENV = 'AMAZING_IDE_FEEDBACK_KEY'

/**
 * Общий ключ сервиса - тот же, что у ACC: сервис один на оба продукта и знает один ключ.
 * Это не секрет и не вход: он лежит в открытом коде и в каждом собранном приложении, так
 * же как в опубликованном плагине (feedback-service/README.md говорит это прямо). Он лишь
 * не даёт сервису отвечать каждому сканеру, который шлёт POST на все адреса подряд, и
 * тратить на них квоту телеграма. Поэтому живёт здесь, в главном процессе, а в окно не
 * уходит никогда.
 */
export const FEEDBACK_SERVICE_KEY = 'HnQPZ_etnqd_waXOq7dR3a6wgeoN1EVn'

export const FEEDBACK_KEY_HEADER = 'x-acc-key'

/** Двадцать мегабайт на гостиничном интернете успевают, а зависший запрос - нет. */
export const FEEDBACK_TIMEOUT_MS = 120_000

/** Сколько строк держит журнал диагностики: рабочая сессия бед, и всё читается глазами. */
export const DIAGNOSTICS_KEPT = 300

/** Потолок одной строки журнала: трасса стека не должна вытеснить всё, что было до неё. */
export const DIAGNOSTICS_MAX_TEXT = 400

/** Сколько строк stderr за один кусок вывода попадает в журнал: болтливый CLI не вытеснит остальное. */
export const DIAGNOSTICS_STDERR_LINES = 5

/** Имя пользователя короче - не заменяется: аккаунты «n» и «ci» превратили бы отчёт в ребус. */
export const DIAGNOSTICS_MIN_USER_NAME = 3

/** Отчёт, который человек ещё может прочитать целиком, и телеграм возьмёт файлом без хлопот. */
export const REPORT_MAX_CHARS = 120_000

/** Сколько последних элементов ленты разговора описывает отчёт: баг живёт в последних минутах. */
export const REPORT_FEED_ITEMS = 400

/** Сколько оставить от пояснения CLI (ошибка API), когда отметка его несёт. */
export const REPORT_MAX_REASON = 160

/** Символов хэша вместо пути: «тот же файл снова», не говоря, какой. */
export const PATH_HASH_CHARS = 6

/** Имя файла в части формы: не длиннее, чтобы не вылезти из заголовка. */
export const FILENAME_MAX_CHARS = 120

/** Сколько ждать `claude --version`: версия, которая не пришла, - тоже факт о машине. */
export const CLI_VERSION_TIMEOUT_MS = 8_000
