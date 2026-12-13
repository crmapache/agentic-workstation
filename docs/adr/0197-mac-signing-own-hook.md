# 0197. Мак подписывает свой хук прямым codesign, а не electron-builder; hardened runtime выключен

- **Статус:** Принято
- **Дата:** 2026-10-16
- **Источник:** восстановлено 2026-12-13 по коммиту 2036bfcc и файлам на коммите 39027ba3: docs/code-signing.md, apps/desktop/electron-builder.yml, apps/desktop/scripts/sign-app.cjs, apps/desktop/scripts/after-pack.cjs, docs/adr/0004-self-update.md, docs/adr/0038-rename-agentic-workstation.md

## Контекст

ADR 0004 построил самообновление на самоподписанном сертификате: правило, по которому macOS
узнаёт «то же самое приложение», привязано к сертификату. ADR 0038 закрепил его имя. Кто именно
ставит подпись при сборке и что с hardened runtime, в журнале не записано: это стоит с первого
коммита (2036bfcc) в `electron-builder.yml` и `docs/code-signing.md`.

## Варианты

- **Встроенная подпись electron-builder.** Ищет сертификат только среди доверенных
  (`security find-identity -v`), а доверие самоподписанному сертификату macOS выдаёт «лишь через
  системное окно с паролем учётной записи» (`sign-app.cjs`, `docs/code-signing.md`). Отвергнута.
- **Свой хук с прямым `codesign`.** «Самому `codesign` доверие не нужно, подпись и правило выходят
  те же».

## Решение

У electron-builder подпись выключена (`identity: null`). Хук `afterPack` (`after-pack.cjs`)
вызывает `scripts/sign-app.cjs`, тот подписывает бандл прямым `codesign` до сборки dmg и zip.
`pnpm dist` подписывает обязательно, `pnpm dist:local` оставляет ad-hoc. Hardened runtime выключен
(`hardenedRuntime: false`): по комментарию в конфиге, он «нужен только для нотаризации, а
нотаризовать нечем: она требует Developer ID. С самоподписанным сертификатом он ещё и включает
проверку библиотек, из-за которой приложение может не запуститься вовсе». У проекта свой
сертификат, отдельный от snakein и notastream: «общий ключ связал бы судьбу продуктов без всякой
пользы» (`docs/code-signing.md`).

## Факты и замеры

У людей, которые ставят IDE, доверия к сертификату тоже нет, и проверка обновлений от этого не
зависит - по `docs/code-signing.md` это проверено `update:e2e` с недоверенным сертификатом.
`update:e2e` подписывает одноразовым сертификатом через `AGENTIC_WORKSTATION_SIGN_IDENTITY` и
`AGENTIC_WORKSTATION_SIGN_KEYCHAIN`.

## Последствия

- Сертификат не убирает предупреждение Gatekeeper при первой установке.
- Когда появится Developer ID (`docs/code-signing.md`): хук и его вызов убираются, в
  `identity` вписывается Developer ID, возвращается `hardenedRuntime: true`, настраивается
  нотаризация. Правило подписи сменится, поэтому первую версию на Developer ID установленные копии
  не примут сами - её ставят руками.
