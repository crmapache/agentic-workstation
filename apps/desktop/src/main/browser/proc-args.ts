import { createRequire } from 'node:module'

import type * as Koffi from 'koffi'

/** Аргументы процесса: путь программы и argv целиком, с нулевым. */
export type ProcArgs = { exe: string; argv: string[] }

/**
 * Процесс мака: абсолютный путь программы, argv целиком, рабочая папка (не прочлась - null) и
 * время старта с микросекундами - вместе с номером оно отличает процесс от нового с тем же номером.
 */
export type ProcInfo = ProcArgs & { cwd: string | null; started: string }

const LIB_SYSTEM_PATH = '/usr/lib/libSystem.B.dylib'
const SYSCTL_SIGNATURE =
  'int sysctl(int *name, uint32_t namelen, void *oldp, _Inout_ size_t *oldlenp, void *newp, size_t newlen)'
const PIDPATH_SIGNATURE = 'int proc_pidpath(int pid, void *buffer, uint32_t buffersize)'
const PIDINFO_SIGNATURE =
  'int proc_pidinfo(int pid, int flavor, uint64_t arg, void *buffer, int buffersize)'
const CTL_KERN = 1
const KERN_ARGMAX = 8
const KERN_PROCARGS2 = 49
const KERN_PROC = 14
const KERN_PROC_PID = 1
/** struct kinfo_proc: время старта (timeval) - первым полем kp_proc. */
const KINFO_PROC_SIZE = 648
/** PROC_PIDPATHINFO_MAXSIZE из sys/proc_info.h. */
const PIDPATH_MAX = 4096
/**
 * PROC_PIDVNODEPATHINFO: struct proc_vnodepathinfo - рабочая папка и корень, каждая - vnode_info
 * (152 байта) и путь (MAXPATHLEN, 1024). Рабочая папка - первая, путь - со 152-го байта.
 */
const PROC_PIDVNODEPATHINFO = 9
const VNODE_PATH_INFO_SIZE = 2352
const CWD_PATH_OFFSET = 152

type Sysctl = (
  name: Int32Array,
  length: number,
  out: Buffer,
  outLength: number[],
  input: null,
  inputLength: number,
) => number

type PidPath = (pid: number, out: Buffer, size: number) => number
type PidInfo = (pid: number, flavor: number, arg: number, out: Buffer, size: number) => number

type Calls = { sysctl: Sysctl; pidPath: PidPath; pidInfo: PidInfo }

/**
 * Ответ KERN_PROCARGS2: argc (int), путь программы, нули выравнивания, argv[0..argc-1] через
 * нули, дальше окружение - его не читаем. Обрезанный ответ - null.
 */
export const parseProcArgs = (buffer: Buffer, length: number): ProcArgs | null => {
  if (length < 4) return null

  const argc = buffer.readInt32LE(0)
  let offset = 4
  const next = (): string | null => {
    const end = buffer.indexOf(0, offset)

    if (end < 0 || end >= length) return null

    const value = buffer.toString('utf8', offset, end)

    offset = end + 1

    return value
  }
  const exe = next()

  if (exe === null) return null

  while (offset < length && buffer[offset] === 0) offset += 1

  const argv: string[] = []

  for (let index = 0; index < argc; index += 1) {
    const arg = next()

    if (arg === null) return null

    argv.push(arg)
  }

  return { exe, argv }
}

let calls: Calls | null | undefined
let buffer: Buffer | null = null

/**
 * Вызовы libSystem через koffi - на первом вызове, а не импортом (ADR 0008): сам koffi грузится
 * около 25 мс. Не загрузились - причина один раз в журнал, дальше null.
 */
const loadCalls = (): Calls | null => {
  if (calls !== undefined) return calls

  try {
    const koffi = createRequire(import.meta.url)('koffi') as typeof Koffi
    const lib = koffi.load(LIB_SYSTEM_PATH)

    calls = {
      sysctl: lib.func(SYSCTL_SIGNATURE) as Sysctl,
      pidPath: lib.func(PIDPATH_SIGNATURE) as PidPath,
      pidInfo: lib.func(PIDINFO_SIGNATURE) as PidInfo,
    }
  } catch (error) {
    console.warn('[browser] процессы не прочесть:', error)
    calls = null
  }

  return calls
}

/** Рабочая папка процесса; чужой процесс или ошибка - null. */
const readCwd = (call: PidInfo, pid: number): string | null => {
  const info = Buffer.alloc(VNODE_PATH_INFO_SIZE)

  if (call(pid, PROC_PIDVNODEPATHINFO, 0, info, VNODE_PATH_INFO_SIZE) !== VNODE_PATH_INFO_SIZE)
    return null

  const end = info.indexOf(0, CWD_PATH_OFFSET)

  return end > CWD_PATH_OFFSET ? info.toString('utf8', CWD_PATH_OFFSET, end) : null
}

/** Время старта процесса «секунды.микросекунды»; процесса нет - null. */
const readStarted = (call: Sysctl, pid: number): string | null => {
  const info = Buffer.alloc(KINFO_PROC_SIZE)
  const length = [KINFO_PROC_SIZE]

  if (call(Int32Array.of(CTL_KERN, KERN_PROC, KERN_PROC_PID, pid), 4, info, length, null, 0) !== 0)
    return null

  return (length[0] ?? 0) >= 16 ? `${info.readBigInt64LE(0)}.${info.readInt32LE(8)}` : null
}

/** Абсолютный путь программы процесса: в argv он мог быть относительным (запуск из терминала). */
const readExe = (call: PidPath, pid: number): string | null => {
  const path = Buffer.alloc(PIDPATH_MAX)
  const length = call(pid, path, PIDPATH_MAX)

  return length > 0 ? path.toString('utf8', 0, length) : null
}

/**
 * Процесс мака точно (ADR 0180): аргументы - от ядра по отдельности (`ps` склеивает их
 * пробелами, и путь с пробелом, «Application Support», не отличить от двух аргументов), путь
 * программы - абсолютный, рабочая папка - чтобы разрешить относительные пути в ключах. Чужой
 * процесс или его уже нет - null. Не мак - null.
 */
export const readProcess = (pid: number): ProcInfo | null => {
  if (process.platform !== 'darwin') return null

  const call = loadCalls()

  if (!call) return null

  if (!buffer) {
    const size = Buffer.alloc(4)

    if (call.sysctl(Int32Array.of(CTL_KERN, KERN_ARGMAX), 2, size, [4], null, 0) !== 0) return null

    buffer = Buffer.alloc(size.readInt32LE(0))
  }

  const length = [buffer.length]

  if (call.sysctl(Int32Array.of(CTL_KERN, KERN_PROCARGS2, pid), 3, buffer, length, null, 0) !== 0)
    return null

  const read = parseProcArgs(buffer, length[0] ?? 0)
  const exe = readExe(call.pidPath, pid)
  const started = readStarted(call.sysctl, pid)

  return read && exe && started
    ? { exe, argv: read.argv, cwd: readCwd(call.pidInfo, pid), started }
    : null
}
