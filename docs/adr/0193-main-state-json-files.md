# 0193. Состояние главного процесса - JSON-файлы в userData с атомарной записью

- **Статус:** Принято, дополнено [0203](0203-json-file-write-queue.md)
- **Дата:** 2026-10-16
- **Источник:** восстановлено 2026-12-13 по коммиту 2036bfcc и файлам на коммите 39027ba3: .claude/rules/main-process.md, apps/desktop/src/main/storage/json-file.ts, apps/desktop/src/main/statistics/, apps/desktop/src/main/history/, apps/desktop/src/main/antigravity/antigravity-erase.ts, apps/desktop/src/main/storage/vault.ts, docs/adr/0003-ipc-contract-and-state.md, docs/adr/0042-statistics-ide-level.md, docs/adr/0045-local-history.md

## Контекст

ADR 0003 отдал предметное состояние (проекты, файлы, обновления) главному процессу, но не сказал,
в каком виде оно лежит на диске. С первого коммита (2036bfcc) для этого есть один класс -
`storage/json-file.ts`.

## Варианты

Из чего выбирали, в истории не записано.

## Решение

Сервис держит своё состояние в памяти, пишет его JSON-файлом в userData через `JsonFile` и после
каждого изменения шлёт окну событие `broadcast` (`.claude/rules/main-process.md`). Запись
атомарная: сначала во временный файл, потом `rename` - по комментарию в `json-file.ts`,
«оборванная запись не оставит полфайла». У `JsonFile` есть права файла (`mode`, например `0o600`),
они ставятся на каждой записи.

Почему JSON-файлы, а не база, не записано.

## Факты и замеры

Замера не было. На коммите 39027ba3 `new JsonFile` встречается в 19 файлах `src/main` без тестов.
SQLite (`node:sqlite`) - только там, где его выбрали отдельные записи: статистика (ADR 0042) и
локальная история (ADR 0045), плюс правка чужой базы Antigravity при удалении его разговора
(`main/antigravity/antigravity-erase.ts`). Секреты лежат отдельно, шифром (`storage/vault.ts`).

## Последствия

- Новое состояние главного процесса - свой `JsonFile`, а не своя запись на диск.
- `read` возвращает `null` и когда файла нет, и когда он не разбирается. Первый запуск от
  сломанной записи отличает `exists` - это решает сам сервис.
- Условие пересмотра не записано.
