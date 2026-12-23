import { useState } from 'react'

import type { CardForm, CardFormApi, CardModalProps } from './CardModal.types'
import { fieldsOf, changedFields } from './CardModal.utils'

const EMPTY: CardForm = {
  title: '',
  subtitle: '',
  description: '',
  due: null,
  repeat: null,
  priority: 4,
  doing: false,
  done: false,
  scenario: null,
  blockedBy: [],
  obstacles: [],
  autoRun: false,
}

/**
 * Форма карточки: копия полей до «Save» - доска под окном не меняется на каждый знак. Снимок
 * начала правки остаётся рядом: правка уносит только поля, которые человек тронул, иначе «Save»
 * вернул бы то, что за это время поменяли очередь, ИИ или другой компьютер. Открытая карточка
 * сначала читается, и правка начинается с её полей на момент нажатия Edit (begin), а не открытия
 * окна: галочку могли поставить уже в окне.
 */
export const useCardForm = (props: CardModalProps): CardFormApi => {
  const [state, setState] = useState(() => {
    const opened = props.mode === 'edit' ? fieldsOf(props.card) : EMPTY

    return { opened, form: opened }
  })

  return {
    ...state.form,
    set: (key, value) =>
      setState((current) => ({ ...current, form: { ...current.form, [key]: value } })),
    begin: (fields) => setState({ opened: fields, form: fields }),
    changed: () => changedFields(state.opened, state.form),
    all: () => state.form,
  }
}
