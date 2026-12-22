import { win32 } from 'node:path'

/**
 * Строка для PowerShell в одинарных кавычках: внутри ничего не раскрывается. Кавычку внутри
 * удваивают - и обычную, и типографские (U+2018-U+201B): PowerShell закрывает строку любой из
 * них, и путь с такой буквой иначе разорвал бы строку и стал кодом.
 */
export const psQuote = (value: string): string => `'${value.replace(/['‘-‛]/g, '$&$&')}'`

/** Windows PowerShell полным путём: PATH процесса мог его и не знать. */
export const windowsPowerShell = (): string =>
  win32.join(
    process.env['SystemRoot'] || 'C:\\Windows',
    'System32',
    'WindowsPowerShell',
    'v1.0',
    'powershell.exe',
  )
