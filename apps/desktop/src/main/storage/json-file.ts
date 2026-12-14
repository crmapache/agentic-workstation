import { chmod, mkdir, access, rename, readFile, writeFile } from 'node:fs/promises'
import { dirname } from 'node:path'

/**
 * mode - права файла (0o600 - только владелец): ставятся на каждой записи. shared - путь пишут
 * несколько процессов IDE разом (dev и установленная, ADR 0180): временный файл свой у процесса,
 * иначе один процесс переименовал бы недописанное другим.
 */
export type JsonFileOptions = { mode?: number; shared?: boolean }

/**
 * JSON-файл с состоянием приложения в userData. Запись атомарная: сначала во
 * временный файл, потом rename - оборванная запись не оставит полфайла.
 *
 * Записи одного экземпляра идут по очереди: две записи разом портили бы общий временный файл,
 * а при следующем чтении сервис молча взял бы умолчания. Очередь защищает путь, у которого
 * один пишущий экземпляр, - второй JsonFile на тот же путь только читает (перенос старых
 * записей); путь, который пишут несколько процессов, - опция shared.
 */
export class JsonFile<T> {
  private writing: Promise<void> = Promise.resolve()

  constructor(
    private readonly path: string,
    private readonly options: JsonFileOptions = {},
  ) {}

  /**
   * Есть ли файл на диске. read этого не скажет: у него и нет файла, и битый файл - null, а
   * первый запуск (файла не было никогда) от сломанной записи отличать надо.
   */
  exists(): Promise<boolean> {
    return access(this.path).then(
      () => true,
      () => false,
    )
  }

  /** Содержимое файла или null, если файла нет или он не разбирается. */
  async read(): Promise<unknown> {
    try {
      return JSON.parse(await readFile(this.path, 'utf8')) as unknown
    } catch {
      return null
    }
  }

  /**
   * Ставит запись в очередь и отдаёт её промис. Снимок берётся в момент вызова; ошибка прошлой
   * записи в эту не тянется - как ответить на свою, решает вызывающий. Очередь ждёт конца записи,
   * а не её промис: отказ, который вызывающий не поймал, не глохнет, а виден в журнале процесса.
   */
  async write(value: T): Promise<void> {
    const text = JSON.stringify(value, null, 2)
    const previous = this.writing
    let settled: () => void = () => undefined

    this.writing = new Promise((resolve) => {
      settled = resolve
    })

    return await previous.then(() => this.writeNow(text)).finally(settled)
  }

  private async writeNow(text: string): Promise<void> {
    // Остаток оборванной записи следующая запись переписывает и уносит; у общего пути он свой
    // у каждого процесса.
    const temporary = this.options.shared ? `${this.path}.${process.pid}.tmp` : `${this.path}.tmp`

    await mkdir(dirname(this.path), { recursive: true })
    await writeFile(temporary, text, { encoding: 'utf8', mode: this.options.mode })

    // Временный файл мог остаться от оборванной записи со старыми правами: mode при
    // создании его не поменяет.
    if (this.options.mode !== undefined) await chmod(temporary, this.options.mode)

    await rename(temporary, this.path)
  }
}
