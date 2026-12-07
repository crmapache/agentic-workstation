/** Код 2FA для глаз - двумя половинами: «123 456», «1234 5678». Нечётный - как есть. */
export const totpLabel = (code: string): string =>
  code.length % 2 === 0 && code.length >= 6
    ? `${code.slice(0, code.length / 2)} ${code.slice(code.length / 2)}`
    : code
