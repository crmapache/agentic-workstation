/**
 * Что свёрнуто или раскрыто, из localStorage: только записи «ключ → true» (очереди сценариев,
 * ADR 0231; группы харнесса, ADR 0235). Чужое и битое (правка руками, старая версия) не роняет
 * вид - такой блок просто стоит в своём состоянии по умолчанию.
 */
export const foldMemoryOf = (saved: unknown): Record<string, true> => {
  if (typeof saved !== 'object' || saved === null) return {}

  return Object.fromEntries(Object.entries(saved).filter(([, value]) => value === true))
}
