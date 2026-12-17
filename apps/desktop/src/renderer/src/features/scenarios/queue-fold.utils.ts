/**
 * Свёрнутые очереди из localStorage: только записи «id → true». Чужое и битое (правка руками,
 * старая версия) не роняет вид - такая очередь просто развёрнута.
 */
export const foldedOf = (saved: unknown): Record<string, true> => {
  if (typeof saved !== 'object' || saved === null) return {}

  return Object.fromEntries(Object.entries(saved).filter(([, value]) => value === true))
}
