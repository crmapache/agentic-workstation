import { mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

/**
 * База облака - один файл SQLite в томе: аккаунты (открытый ключ подписи, счётчик версий, число
 * записей, сумма длин шифра записей и частей файлов), записи шифром и id с размером частей
 * файлов. Содержимого сервер не видит: у него непрозрачный blob под случайным id. О человеке он
 * знает только то, что тот дал при входе (ADR 0276): почту и имена компьютеров. deleted_accounts -
 * открытые ключи удалённых аккаунтов, без данных: по ним старый компьютер получает отказ. Байты частей лежат не здесь, а файлами рядом (parts.ts): ежечасный снимок базы
 * (backup.ts) остаётся маленьким, а не тащит гигабайты скриншотов каждый час. Публичные страницы
 * (ADR 0279) - единственное, что сервер видит открытым: их содержание лежит такой же частью, а в базе -
 * название, список файлов и комментарии гостей.
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  key TEXT PRIMARY KEY,
  rev INTEGER NOT NULL DEFAULT 0,
  records INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  part_bytes INTEGER NOT NULL DEFAULT 0,
  artifact_bytes INTEGER NOT NULL DEFAULT 0,
  strict INTEGER NOT NULL DEFAULT 0,
  older_seen_at INTEGER,
  pages_rev INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS records (
  account TEXT NOT NULL REFERENCES accounts(key),
  id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  blob TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account, id)
);
CREATE INDEX IF NOT EXISTS records_account_rev ON records(account, rev);
CREATE TABLE IF NOT EXISTS parts (
  account TEXT NOT NULL REFERENCES accounts(key),
  id TEXT NOT NULL,
  size INTEGER NOT NULL,
  pool TEXT NOT NULL DEFAULT 'files',
  remote INTEGER NOT NULL DEFAULT 0,
  local INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (account, id)
);
CREATE TABLE IF NOT EXISTS part_trash (
  path TEXT PRIMARY KEY,
  added_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS reservations (
  account TEXT NOT NULL REFERENCES accounts(key),
  file TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (account, file)
);
CREATE TABLE IF NOT EXISTS emails (
  email TEXT PRIMARY KEY,
  account TEXT NOT NULL UNIQUE REFERENCES accounts(key),
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS devices (
  account TEXT NOT NULL REFERENCES accounts(key),
  key TEXT NOT NULL,
  name TEXT NOT NULL,
  platform TEXT NOT NULL,
  app TEXT NOT NULL,
  added_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL,
  removed_at INTEGER,
  PRIMARY KEY (account, key)
);
CREATE TABLE IF NOT EXISTS pages (
  key TEXT PRIMARY KEY,
  account TEXT NOT NULL REFERENCES accounts(key),
  title TEXT NOT NULL DEFAULT '',
  info TEXT NOT NULL DEFAULT '',
  files TEXT NOT NULL DEFAULT '{}',
  doc TEXT,
  owner TEXT NOT NULL,
  guests INTEGER NOT NULL DEFAULT 1,
  blocked INTEGER NOT NULL DEFAULT 0,
  threads_rev INTEGER NOT NULL DEFAULT 0,
  words INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS pages_account ON pages(account, threads_rev);
CREATE TABLE IF NOT EXISTS page_threads (
  page TEXT NOT NULL REFERENCES pages(key) ON DELETE CASCADE,
  id TEXT NOT NULL,
  place TEXT NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (page, id)
);
CREATE TABLE IF NOT EXISTS page_messages (
  page TEXT NOT NULL,
  thread TEXT NOT NULL,
  id TEXT NOT NULL,
  uid TEXT NOT NULL,
  name TEXT NOT NULL,
  ai TEXT,
  text TEXT NOT NULL,
  gone INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (page, id),
  FOREIGN KEY (page, thread) REFERENCES page_threads(page, id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS page_messages_thread ON page_messages(page, thread);
CREATE TABLE IF NOT EXISTS page_reports (
  page TEXT NOT NULL REFERENCES pages(key) ON DELETE CASCADE,
  reason TEXT NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS deleted_accounts (
  key TEXT PRIMARY KEY,
  deleted_at INTEGER NOT NULL
);
`

/** Строка ответа SQLite: столбец - значение. */
export type Row = Record<string, unknown>

/** Число из столбца; нет строки или значения - ноль. */
export const num = (row: Row | undefined, column: string): number => Number(row?.[column] ?? 0)

/** Версия схемы в PRAGMA user_version: по ней база, заведённая прежним сервером, догоняет новую. */
const SCHEMA_VERSION = 6

/** Файл базы в папке данных: его же снимает бэкап (backup.ts). */
export const DATABASE_FILE = 'cloud.db'

const columnsOf = (db: DatabaseSync, table: 'accounts' | 'parts' | 'page_messages') =>
  db
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((column) => column['name'])

/**
 * Догнать базу прежнего сервера одной транзакцией, по шагу на версию. Новые таблицы заводит
 * SCHEMA (IF NOT EXISTS), здесь - только то, чего она у старой таблицы не добавит.
 *
 * Версия 1: у аккаунта появилась сумма длин шифра (потолок места аккаунта) - она считается по уже
 * лежащим записям; аккаунты без единой принятой записи уходят - прежний сервер заводил их на
 * любой подписанный запрос, и это был способ забить диск пустыми строками.
 *
 * Версия 2 (ADR 0236): части файлов - таблица parts и сумма их длин у аккаунта (свой потолок,
 * отдельный от записей). Частей у прежней базы не было, поэтому сумма - ноль.
 *
 * Версия 3 (ADR 0276): почта, компьютеры и отметки удаления - новые таблицы; у аккаунта - место
 * артефактов, строгость и отметка прежних версий IDE, у части - чьё место она занимает.
 *
 * Версия 4 (ADR 0277): копия частей в бакете - у части отметки, где лежат её байты (remote, local), и
 * список того, что из бакета ещё не убрано (part_trash).
 *
 * Версия 5 (ADR 0279): публичные страницы, ветки гостей и жалобы - новые таблицы; у аккаунта - счётчик
 * комментариев к его страницам.
 *
 * Версия 6 (ADR 0291): у сообщения - какой ИИ его написал; у прежних сообщений пусто.
 */
const migrate = (db: DatabaseSync) => {
  const version = Number((db.prepare('PRAGMA user_version').get() ?? {})['user_version'] ?? 0)

  if (version >= SCHEMA_VERSION) return

  const columns = columnsOf(db, 'accounts')

  db.exec('BEGIN IMMEDIATE')

  try {
    if (version < 1) {
      if (!columns.includes('bytes')) {
        db.exec('ALTER TABLE accounts ADD COLUMN bytes INTEGER NOT NULL DEFAULT 0')
        db.exec(
          'UPDATE accounts SET bytes = (SELECT COALESCE(SUM(LENGTH(blob)), 0) FROM records WHERE records.account = accounts.key)',
        )
      }

      db.exec(
        'DELETE FROM accounts WHERE rev = 0 AND NOT EXISTS (SELECT 1 FROM records WHERE records.account = accounts.key)',
      )
    }

    if (!columns.includes('part_bytes'))
      db.exec('ALTER TABLE accounts ADD COLUMN part_bytes INTEGER NOT NULL DEFAULT 0')

    if (!columns.includes('strict')) {
      db.exec('ALTER TABLE accounts ADD COLUMN artifact_bytes INTEGER NOT NULL DEFAULT 0')
      db.exec('ALTER TABLE accounts ADD COLUMN strict INTEGER NOT NULL DEFAULT 0')
      db.exec('ALTER TABLE accounts ADD COLUMN older_seen_at INTEGER')
    }

    if (!columnsOf(db, 'parts').includes('pool'))
      db.exec("ALTER TABLE parts ADD COLUMN pool TEXT NOT NULL DEFAULT 'files'")

    if (!columnsOf(db, 'parts').includes('remote')) {
      db.exec('ALTER TABLE parts ADD COLUMN remote INTEGER NOT NULL DEFAULT 0')
      db.exec('ALTER TABLE parts ADD COLUMN local INTEGER NOT NULL DEFAULT 1')
    }

    if (!columns.includes('pages_rev'))
      db.exec('ALTER TABLE accounts ADD COLUMN pages_rev INTEGER NOT NULL DEFAULT 0')

    if (!columnsOf(db, 'page_messages').includes('ai'))
      db.exec('ALTER TABLE page_messages ADD COLUMN ai TEXT')

    db.exec(`PRAGMA user_version = ${SCHEMA_VERSION}`)
    db.exec('COMMIT')
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  }
}

/** Открыть базу в папке данных (создать, если её нет) - с журналом WAL и внешними ключами. */
export const openDatabase = (dataDir: string): DatabaseSync => {
  mkdirSync(dataDir, { recursive: true })

  const db = new DatabaseSync(join(dataDir, DATABASE_FILE))

  db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 3000;')
  db.exec(SCHEMA)
  migrate(db)

  return db
}
