/** Слова стола Computer Use для модели: почему вызов не сделан. */

export const PAUSED =
  'The user pressed Pause, so this action stopped partway. Your next computer call waits ' +
  'until they press Resume; take a screenshot then - the screen may have changed.'

export const STOPPED =
  'The user pressed Stop: computer use ended. Ask the user before using the computer again.'

export const ENDED = 'This conversation process has ended.'

export const TURNED_OFF = 'Computer Use was turned off.'

export const busy = (label: string) =>
  `Another conversation (${label}) is using the computer right now: there is one mouse. Wait ` +
  'for it to finish, or ask the user.'
