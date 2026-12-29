import { IS_MAC } from '../../platform'

/** Что процессу гостевого агента видно на компьютере хозяина. Пути - настоящие, без ссылок. */
export type SandboxPlan = {
  /** Домашняя папка хозяина: закрыта целиком, кроме названного ниже. */
  home: string
  readable: readonly string[]
  writable: readonly string[]
  /** Программы, которые процессу можно запустить: он сам и его помощники. */
  programs: readonly string[]
  /** Порты туннелей к гостю. Прочие службы этого компьютера агенту не видны. */
  localPorts: readonly number[]
}

export type Command = { file: string; args: string[] }

const quoted = (path: string): string => `"${path.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`

/** Папка вместе с содержимым; для файла то же правило значит сам файл. */
const under = (paths: readonly string[]): string =>
  paths.map((path) => `(subpath ${quoted(path)})`).join(' ')

/** Другие люди этого компьютера, внешние диски и общее временное: агенту там делать нечего. */
const CLOSED = ['/Users', '/Volumes', '/private/tmp', '/private/var/folders']

/** Профиль seatbelt: последнее подходящее правило побеждает, поэтому запреты раньше разрешений. */
export const sandboxProfile = (plan: SandboxPlan): string =>
  [
    '(version 1)',
    '(allow default)',
    `(deny file-read* file-write* ${under([plan.home, ...CLOSED])})`,
    // Без сведений о папках путь к разрешённой внутри дома не пройти; содержимого они не дают.
    `(allow file-read-metadata ${under([plan.home, ...CLOSED])})`,
    // Писать - только в названное: иначе открытыми остались бы программы и настройки всей машины.
    '(deny file-write*)',
    '(allow file-write* (literal "/dev/null") (literal "/dev/tty") (literal "/dev/dtracehelper"))',
    ...(plan.readable.length > 0 ? [`(allow file-read* ${under(plan.readable)})`] : []),
    ...(plan.writable.length > 0 ? [`(allow file-read* file-write* ${under(plan.writable)})`] : []),
    '(deny process-exec*)',
    `(allow process-exec* ${plan.programs.map((path) => `(literal ${quoted(path)})`).join(' ')})`,
    '(deny network-outbound (remote ip "localhost:*"))',
    // Сокеты-файлы - это другие программы машины: сессии Claude Code, Docker. Имена сайтов узнают тоже
    // через такой.
    '(deny network-outbound (remote unix-socket))',
    '(allow network-outbound (literal "/private/var/run/mDNSResponder"))',
    ...plan.localPorts.map((port) => `(allow network-outbound (remote ip "localhost:${port}"))`),
  ].join('\n')

/**
 * Второй ряд обороны у хозяина (ADR 0309): что бы ни прошло мимо забора протокола, процесс не
 * прочтёт домашнюю папку и не запустит чужую программу. На Windows такой песочницы у системы нет -
 * там держат забор, чистый профиль и подменённая домашняя папка.
 */
export const sandboxed = (command: Command, plan: SandboxPlan): Command =>
  IS_MAC
    ? {
        file: '/usr/bin/sandbox-exec',
        args: ['-p', sandboxProfile(plan), command.file, ...command.args],
      }
    : command
