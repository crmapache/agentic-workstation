/**
 * Почему новую версию нельзя поставить из самого приложения, и человеку остаётся
 * скачать её руками со страницы релизов.
 */
export type ManualUpdateReason =
  /** Запущено не собранное приложение, а dev-режим. */
  | 'development'
  /** Приложение запущено из образа dmg или из карантинной копии macOS, а не из папки. */
  | 'not-installed'
  /** Нет прав писать в папку, где лежит приложение. */
  | 'read-only-location'
  /** Сборка подписана ad-hoc, без сертификата: проверить подпись новой версии не по чему. */
  | 'unsigned-build'

/** Почему новая версия не встала. Подробности - в журнале главного процесса. */
export type UpdateFailureReason =
  /** Не скачалась: нет сети, сервер ответил ошибкой, оборвалось по таймауту. */
  | 'download'
  /** Скачалась не та: размер, контрольная сумма или версия внутри не совпали с манифестом. */
  | 'integrity'
  /** Подписана не нашим сертификатом - возможна подмена релиза. */
  | 'signature'
  /** Не распаковалась или не встала на место установленной. */
  | 'install'

/**
 * Состояние обновления. Ведёт его главный процесс; окно только показывает и
 * отправляет действия (поставить, проверить, закрыть уведомление).
 *
 * dismissed - человек закрыл уведомление в углу (ADR 0239). Предложение от этого не пропадает:
 * версия ждёт в Settings → Updates и точкой на шестерёнке, пропадает только карточка в углу.
 */
export type UpdateStatus =
  | { kind: 'idle' }
  | {
      kind: 'available'
      version: string
      notes: string
      /** Поставить можно из приложения. Иначе - только скачать руками. */
      install: { mode: 'automatic' } | { mode: 'manual'; reason: ManualUpdateReason }
      dismissed: boolean
    }
  | { kind: 'downloading'; version: string; progress: number }
  | { kind: 'installing'; version: string }
  | { kind: 'failed'; version: string; reason: UpdateFailureReason; dismissed: boolean }

/**
 * Итог проверки - тому, кто о ней попросил (коннектор IDE, ADR 0182; кнопка Check now в
 * Settings → Updates, ADR 0239): есть ли новая версия, а если нет - почему.
 */
export type UpdateCheck =
  /** Новая версия есть, уведомление о ней - в окне IDE. */
  | { kind: 'offered'; version: string }
  /** Новее нет, или у новой нет сборки для этой платформы. */
  | { kind: 'current'; latest: string }
  /** Новая есть, человек закрыл уведомление о ней: она ждёт в Settings → Updates. */
  | { kind: 'dismissed'; version: string }
  /** Новая уже качается или ставится. */
  | { kind: 'busy'; version: string }
  /** Манифест не прочитался: нет сети, GitHub не ответил. */
  | { kind: 'unreachable'; error: string }

/**
 * Сбои, после которых есть смысл попробовать ещё раз: сеть могла вернуться, папка -
 * освободиться. Не та подпись или не тот файл от повтора не изменятся.
 */
export const RETRYABLE_UPDATE_FAILURES: ReadonlySet<UpdateFailureReason> = new Set([
  'download',
  'install',
])
