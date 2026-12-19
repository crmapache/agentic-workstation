import type { ProviderId } from '@shared/providers'

import type { Environment } from '../process/shell-env'

/** Найденный CLI провайдера: путь и окружение, с которым его запускает IDE. */
export type FoundCli = { binary: string; env: Environment }

/** Чем читать сеть: текст ответа или null (сеть, не 2xx, время вышло); подставной в тестах. */
export type FetchText = (url: string) => Promise<string | null>

/**
 * Кто ставит новую версию: сам CLI (`claude update`, `kimi upgrade -y`…) или Homebrew - у
 * установок через brew собственные установщики Claude, Kimi и Antigravity только печатают
 * команду `brew upgrade` и выходят с кодом 0.
 */
export type CliUpdater = { via: 'cli' | 'brew'; args: readonly string[] }

/**
 * Откуда CLI ставится и как его обновить (ADR 0251) - по способу установки, который виден по пути
 * программы. latest - последняя версия у того же источника, из которого ставит установщик: иначе
 * плашка обещала бы версию, которой он не поставит (формула Homebrew отстаёт от npm). command -
 * та же установка строкой для терминала человека. settles - CLI доводит обновление при следующем
 * запуске (Kimi: проверяет и подменяет программу), и версию после установщика надо спросить с
 * запасом по времени.
 */
export type CliSource = {
  latest: (fetchText: FetchText, installed: string) => Promise<string | null>
  updater: CliUpdater
  command: string
  settles?: boolean | undefined
}

/**
 * Провайдер для обновлений: как найти его CLI (тем же поиском, что у его панели) и какой источник
 * у найденного. sourceFor получает настоящий путь программы (ссылки раскрыты); null - способ
 * установки незнаком или обновляется не так (winget, scoop), и об обновлении молчим, а не гадаем.
 */
export type CliSubject = {
  provider: ProviderId
  locate: () => Promise<FoundCli | null>
  sourceFor: (realBinary: string) => CliSource | null
}
