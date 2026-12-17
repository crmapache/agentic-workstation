/** Остановка-заглушка, если раскладка назвала номер за краем (не бывает, но тип требует). */
export const NO_STOP = { state: 'waiting', stage: 0, pass: 1, title: '' } as const
