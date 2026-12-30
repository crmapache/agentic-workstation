import { useMemo } from 'react'

import { foreignNumbers } from '@agentic-workstation/feed-rules/card-numbers'

/** Значение ForeignNumbersContext для сообщения. isGrowing - оно ещё печатается. */
export const useForeignNumbers = (message: string, isGrowing = false): string =>
  useMemo(() => [...foreignNumbers(message, isGrowing)].join(' '), [message, isGrowing])
