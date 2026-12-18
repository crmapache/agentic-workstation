import { use, useState } from 'react'
import type { DragEvent, RefObject, KeyboardEvent } from 'react'

import type { DraftToken } from '@shared/message-draft'
import type { CommandEntry } from '@shared/slash-catalog'

import type { AskDraft } from '../ask-draft.types'
import {
  askAnswers,
  togglePick,
  askAnswered,
  nextUnanswered,
  writeOwnAnswer,
  EMPTY_ASK_DRAFT,
  firstUnanswered,
  toggleOwnAnswer,
} from '../ask-draft.utils'
import { useComposerStore } from '../composer.store'
import { useConversationActions } from '../conversation-actions.hooks'
import { useFieldClipboard } from '../field-clipboard.hooks'
import { takeKeyboard } from '../field-dom'
import { useFieldInsert } from '../field-insert.hooks'
import { fieldOwnKey, insertLineBreak } from '../field-keys.utils'
import { useField } from '../field.hooks'
import { PaneKeysContext } from '../pane-keys.context'
import { usePaneKey } from '../pane-keys.hooks'
import { typedInto } from '../pane-keys.utils'
import { carriesFiles } from '../../../lib/project-drag'
import { useIdePrefs } from '../../../state/ide-prefs.queries'
import { MAX_DIGIT_KEYS } from './QuestionPrompt.constants'
import type { OwnAnswerFieldProps, QuestionPromptProps } from './QuestionPrompt.types'

/** В своём ответе команд «/» нет: набранное имя чипом не становится. */
const NO_COMMANDS: readonly CommandEntry[] = []

/**
 * Вопрос с вариантами (как в ACC): черновик ответов - вне карточки (смена вкладки её
 * пересобирает), цифры 1-9 выбирают вариант текущего вопроса, «Other» - на следующей
 * цифре (у нескольких вариантов она снимается, как галочка); одиночный выбор сам ведёт к
 * следующему вопросу, множественный - по Enter.
 * Enter: всё отвечено - отправить, иначе - к следующему неотвеченному; так же и из поля
 * своего ответа (rootRef - карточка: в ней ищется поле следующего вопроса). Чужие поля и
 * черновик в поле сообщения не трогаем.
 */
export const useQuestion = (
  { conversation, request }: QuestionPromptProps,
  rootRef: RefObject<HTMLDivElement | null>,
) => {
  const { respond } = useConversationActions()
  const paneKeys = use(PaneKeysContext)
  const { questions } = request
  const draft = useComposerStore((store) => store.askDrafts[request.requestId] ?? EMPTY_ASK_DRAFT)
  const setAskDraft = useComposerStore((store) => store.setAskDraft)
  const [active, setActive] = useState(() => Math.max(firstUnanswered(questions, draft), 0))
  const [isCollapsed, setIsCollapsed] = useState(false)
  const [openedHere, setOpenedHere] = useState<readonly number[]>([])
  const answered = askAnswered(questions, draft)

  /** Черновик в моменте: два нажатия за кадр строятся одно на другом, а не на старом. */
  const draftNow = () => useComposerStore.getState().askDrafts[request.requestId] ?? EMPTY_ASK_DRAFT

  const write = (change: (current: AskDraft) => AskDraft) =>
    setAskDraft(request.requestId, change(draftNow()))

  const submit = () => {
    void respond(conversation.id, request.requestId, {
      kind: 'question',
      answers: askAnswers(questions, draftNow()),
    }).then(() => setAskDraft(request.requestId, null))
  }

  /** Enter после вопроса from: всё отвечено - отправить, иначе - дальше. Куда перешли; null - отправили. */
  const advance = (from: number): number | null => {
    const current = draftNow()

    if (askAnswered(questions, current)) {
      submit()

      return null
    }

    const next = nextUnanswered(questions, current, from)

    setActive(next)

    return next
  }

  /**
   * Enter в поле своего ответа: клавиатура - следующему вопросу. Его поле своего ответа открыто -
   * в это поле, иначе - панели: цифры выбирают его варианты, а не пишутся в оставленное поле.
   */
  const enterFrom = (index: number) => {
    const next = advance(index)

    if (next === null || next === index) return

    const field = rootRef.current?.querySelector<HTMLElement>(
      `[data-question-index="${next}"] [data-own-answer]`,
    )

    if (field?.isContentEditable) takeKeyboard(field, null)
    else if (field) field.focus()
    else paneKeys?.focus()
  }

  const toggleOther = (index: number) => {
    const question = questions[index]

    if (!question) return

    // Открытое нажатием поле забирает фокус; закрытое - нечему.
    if (draftNow().custom[index] === undefined) setOpenedHere((current) => [...current, index])

    write((current) => toggleOwnAnswer(current, question, index))
  }

  const pick = (index: number, label: string) => {
    const question = questions[index]

    if (!question) return

    write((current) => togglePick(current, question, index, label))

    if (question.multiSelect) return

    const next = firstUnanswered(questions, draftNow(), index)

    if (next >= 0) setActive(next)
  }

  usePaneKey((event, composerEmpty) => {
    if (event.metaKey || event.ctrlKey || event.altKey || typedInto(event.target, composerEmpty)) {
      return false
    }

    const question = questions[active]

    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault()
      advance(active)

      return true
    }

    const digit = Number(event.key) - 1

    if (!question || !Number.isInteger(digit) || digit < 0 || digit >= MAX_DIGIT_KEYS) return false

    const option = question.options[digit]

    if (!option && digit !== question.options.length) return false

    event.preventDefault()

    if (option) pick(active, option.label)
    else toggleOther(active)

    return true
  }, !isCollapsed)

  return {
    draft,
    active,
    answered,
    isCollapsed,
    openedHere,
    setActive,
    toggleCollapsed: () => setIsCollapsed((value) => !value),
    pick,
    toggleOther,
    writeOwn: (index: number, tokens: DraftToken[]) =>
      write((current) => writeOwnAnswer(current, index, tokens)),
    enterFrom,
    submit,
    dismiss: () =>
      void respond(conversation.id, request.requestId, {
        kind: 'permission',
        decision: { behavior: 'deny', message: '' },
      }),
  }
}

/**
 * Поле своего ответа - то же поле с чипами, что у сообщения: файл и картинка из буфера, Finder и
 * дерева встают чипами, а не путями, длинная вставка сворачивается, отмена - своя. Enter - как
 * Enter карточки (отправить ответы или к следующему вопросу), Shift+Enter - перенос строки.
 */
export const useOwnAnswerField = (
  {
    projectId,
    tokens,
    onChange,
    onEnter,
  }: Pick<OwnAnswerFieldProps, 'projectId' | 'tokens' | 'onChange' | 'onEnter'>,
  chipClassName: string,
) => {
  const { pasteCollapse } = useIdePrefs()
  const field = useField({ tokens, onChange, imageBase: 0, commands: NO_COMMANDS, chipClassName })
  const insert = useFieldInsert(field)
  const clipboard = useFieldClipboard({
    field,
    insert,
    projectId,
    pasteCollapse,
    imageBase: 0,
    commands: NO_COMMANDS,
  })

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing || fieldOwnKey(event, field)) return
    if (event.key !== 'Enter') return

    event.preventDefault()

    // Перенос - как у поля сообщения (field-keys.utils).
    if (event.shiftKey) insertLineBreak(field)
    else onEnter()
  }

  // Бросить сюда можно только файлы: брошенный текст браузер ставит в точку броска сам.
  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (carriesFiles(event.dataTransfer)) event.preventDefault()
  }

  return { field, clipboard, handleKeyDown, handleDragOver }
}
