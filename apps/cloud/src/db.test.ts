import { rmSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'

import { it, expect, afterEach } from 'vitest'

import { openDatabase, DATABASE_FILE } from './db.ts'

/** Схема сервера до версии 1: у аккаунта ещё нет суммы длин шифра. */
const OLD_SCHEMA = `
CREATE TABLE accounts (
  key TEXT PRIMARY KEY,
  rev INTEGER NOT NULL DEFAULT 0,
  records INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);
CREATE TABLE records (
  account TEXT NOT NULL REFERENCES accounts(key),
  id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  blob TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account, id)
);
`

let dataDir = ''

afterEach(() => rmSync(dataDir, { recursive: true, force: true }))

it('база прежнего сервера догоняет схему: сумма шифра посчитана, пустые аккаунты ушли', () => {
  dataDir = mkdtempSync(join(tmpdir(), 'aw-cloud-db-'))

  const old = new DatabaseSync(join(dataDir, DATABASE_FILE))

  old.exec(OLD_SCHEMA)
  old.exec(`
    INSERT INTO accounts (key, rev, records, created_at, seen_at) VALUES ('used', 2, 2, 1, 1);
    INSERT INTO accounts (key, rev, records, created_at, seen_at) VALUES ('pulled-only', 0, 0, 1, 1);
    INSERT INTO records VALUES ('used', 'record-0001', 1, 'AAAA', 1);
    INSERT INTO records VALUES ('used', 'record-0002', 2, 'BBBBBB', 1);
  `)
  old.close()

  for (let round = 0; round < 2; round += 1) {
    const db = openDatabase(dataDir)

    expect(db.prepare('SELECT key, bytes, part_bytes FROM accounts').all()).toEqual([
      { key: 'used', bytes: 10, part_bytes: 0 },
    ])
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 })
    db.close()
  }
})

/** Схема версии 1: сумма шифра записей есть, частей файлов ещё нет. */
const V1_SCHEMA = `
CREATE TABLE accounts (
  key TEXT PRIMARY KEY,
  rev INTEGER NOT NULL DEFAULT 0,
  records INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  seen_at INTEGER NOT NULL
);
CREATE TABLE records (
  account TEXT NOT NULL REFERENCES accounts(key),
  id TEXT NOT NULL,
  rev INTEGER NOT NULL,
  blob TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (account, id)
);
CREATE INDEX records_account_rev ON records(account, rev);
PRAGMA user_version = 1;
`

it('база версии 1 получает части файлов: записи и суммы на месте, места частей - ноль', () => {
  dataDir = mkdtempSync(join(tmpdir(), 'aw-cloud-db-'))

  const old = new DatabaseSync(join(dataDir, DATABASE_FILE))

  old.exec(V1_SCHEMA)
  old.exec(`
    INSERT INTO accounts (key, rev, records, bytes, created_at, seen_at) VALUES ('used', 1, 1, 4, 1, 1);
    INSERT INTO records VALUES ('used', 'record-0001', 1, 'AAAA', 1);
  `)
  old.close()

  for (let round = 0; round < 2; round += 1) {
    const db = openDatabase(dataDir)

    expect(db.prepare('SELECT key, rev, bytes, part_bytes FROM accounts').all()).toEqual([
      { key: 'used', rev: 1, bytes: 4, part_bytes: 0 },
    ])
    expect(db.prepare('SELECT COUNT(*) AS n FROM records').get()).toEqual({ n: 1 })
    expect(db.prepare('PRAGMA user_version').get()).toEqual({ user_version: 6 })

    // Таблица частей заведена и держит только части существующих аккаунтов.
    db.prepare(
      "INSERT INTO parts (account, id, size, created_at) VALUES ('used', 'file-0001.' || ?, 10, 1)",
    ).run(round)
    expect(() =>
      db
        .prepare(
          "INSERT INTO parts (account, id, size, created_at) VALUES ('nobody', 'file-0001.0', 10, 1)",
        )
        .run(),
    ).toThrow(/FOREIGN KEY/)
    db.close()
  }
})

/** Комментарии публичных страниц версии 5: кто из ИИ написал, ещё не отмечалось. */
const V5_MESSAGES = `
CREATE TABLE page_messages (
  page TEXT NOT NULL,
  thread TEXT NOT NULL,
  id TEXT NOT NULL,
  uid TEXT NOT NULL,
  name TEXT NOT NULL,
  text TEXT NOT NULL,
  gone INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (page, id)
);
INSERT INTO page_messages (page, thread, id, uid, name, text, created_at)
  VALUES ('p', 't', 'm', 'owner', 'Max', 'Hello', 1);
PRAGMA user_version = 5;
`

it('база версии 5: прежние комментарии на месте, отметка ИИ у них пустая', () => {
  dataDir = mkdtempSync(join(tmpdir(), 'aw-cloud-db-'))

  const old = new DatabaseSync(join(dataDir, DATABASE_FILE))

  old.exec(V5_MESSAGES)
  old.close()

  for (let round = 0; round < 2; round += 1) {
    const db = openDatabase(dataDir)

    expect(db.prepare('SELECT name, text, ai FROM page_messages').all()).toEqual([
      { name: 'Max', text: 'Hello', ai: null },
    ])
    db.close()
  }
})
