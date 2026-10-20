import { useRef, useMemo, useState, useEffect, useLayoutEffect } from 'react'

import type { DraftToken } from '@shared/claude-draft'
import { isRunFinished } from '@shared/claude-scenario-runs'

import { useClaudeCodeStore } from '../claude-code.store'
import { usePanelPrefs } from '../claude.queries'
import { useComposerKeys } from '../composer-keys.hooks'
import { useComposerStore } from '../composer.store'
import type { DraftEdit, ComposerDraft } from '../draft.types'
import {
  hasContent,
  EMPTY_DRAFT,
  composePrompt,
  messageDraftOf,
  imageAttachments,
  trimTrailingSpace,
} from '../draft.utils'
import { registerFieldApplier } from '../field-bus'
import { useFieldClipboard } from '../field-clipboard.hooks'
import { chipOfPath } from '../field-clipboard.utils'
import { takeKeyboard } from '../field-dom'
import { useFieldInsert } from '../field-insert.hooks'
import { useField } from '../field.hooks'
import { useImprove } from '../improve.hooks'
import { useScenarioActions } from '../scenarios.queries'
import { useSuggestions } from '../suggestions.hooks'
import { NO_SENT } from '../Composer/Composer.constants'
import composerStyles from '../Composer/Composer.module.scss'
import { invoke } from '../../../lib/ipc'
import { NO_COMMANDS, NO_ARGUMENTS } from './ScenarioRunComposer.constants'
import type { ScenarioRunComposerProps } from './ScenarioRunComposer.types'
import { headDraftKey, toldImageBase } from './ScenarioRunComposer.utils'

/**
 * Поле главному потоку идущего прогона - то же поле, что у чата (как в ACC): чипы файлов,
 * папок и картинок, вставка и перетаскивание, «@» - файлы, звёздочка улучшения, своя история
 * отмен и ↑ по отправленному. Черновик - под id вкладки прогона. Нет того, что обещало бы
 * несуществующее у получателя: команд за «/», «!», /btw и очереди. Сообщение собирается как
 * в чате: файл - путём, свёрнутая вставка - целиком, картинка - байтами рядом со словами.
 */
export const useHeadComposer = ({ project, run }: ScenarioRunComposerProps) => {
  const prefs = usePanelPrefs()
  const actions = useScenarioActions(project)
  const draftKey = headDraftKey(run.id)
  const draft = useComposerStore((store) => store.drafts[draftKey] ?? EMPTY_DRAFT)
  const sent = useComposerStore((store) => store.sent[draftKey] ?? NO_SENT)
  const focusRequest = useClaudeCodeStore((store) => store.focusRequest)
  const [isFocused, setIsFocused] = useState(false)
  const isOver = isRunFinished(run.state)
  const imageBase = useMemo(() => toldImageBase(run.notes), [run.notes])
  const improve = useImprove(project.id, draftKey, draft, false)
  const onEdit = useRef(improve.onEdit)

  const handleChange = (tokens: DraftToken[], edit: DraftEdit) => {
    useComposerStore.getState().setDraft(draftKey, { tokens, quotes: [] })
    onEdit.current(edit, tokens)
  }

  const field = useField({
    tokens: draft.tokens,
    onChange: handleChange,
    imageBase,
    commands: NO_COMMANDS,
    chipClassName: composerStyles.chip ?? '',
  })
  const insert = useFieldInsert(field)
  const clipboard = useFieldClipboard({
    field,
    insert,
    projectId: project.id,
    pasteCollapse: prefs.pasteCollapse,
    imageBase,
    commands: NO_COMMANDS,
  })
  const suggest = useSuggestions({
    project,
    field,
    insert,
    tokens: draft.tokens,
    commands: NO_COMMANDS,
    argumentSets: NO_ARGUMENTS,
    isActive: isFocused && !isOver,
  })

  /** Слова главному потоку. Не дошли (прогон кончился, отказ) - возвращаются в поле. */
  const send = async () => {
    const tokens = trimTrailingSpace(draft.tokens)
    const message: ComposerDraft = { tokens, quotes: [] }
    const state = useComposerStore.getState()

    if (isOver || !hasContent(message)) return

    state.rememberSent(draftKey, draft.tokens)
    state.setDraft(draftKey, EMPTY_DRAFT)
    state.setImprove(draftKey, () => null)

    const told = await actions.tell(
      run.id,
      composePrompt(message, imageBase),
      imageAttachments(tokens),
      messageDraftOf(message).tokens,
    )

    if (!told && !hasContent(useComposerStore.getState().drafts[draftKey] ?? EMPTY_DRAFT)) {
      useComposerStore.getState().setDraft(draftKey, draft)
    }
  }

  const keys = useComposerKeys({
    field,
    tokens: draft.tokens,
    sent,
    sendKey: prefs.sendKey,
    suggestKey: suggest.handleKey,
    // Очереди у главного потока нет: и Enter, и ⌥Enter - отправить (он прочтёт, как освободится).
    letGo: () => void send(),
    keyQueues: false,
    isRunning: false,
  })
  const applier = useRef(field.applyTokens)

  useLayoutEffect(() => {
    onEdit.current = improve.onEdit
    applier.current = field.applyTokens
  })

  // Черновик извне (вариант улучшения, возврат к своим словам) - шагом отмены поля.
  useEffect(
    () => registerFieldApplier(draftKey, (next, edit) => applier.current(next.tokens, edit)),
    [draftKey],
  )

  // Открыли вкладку прогона или позвали поле клавишей - клавиатура ему.
  useEffect(() => {
    if (field.fieldRef.current && !isOver) takeKeyboard(field.fieldRef.current)
  }, [run.id, focusRequest, isOver, field.fieldRef])

  const handleAttach = async () => {
    const picked = await invoke('claude:pickAttachments', { projectId: project.id }).catch(() => [])

    for (const item of picked) insert.insertChip(chipOfPath(item))

    field.fieldRef.current?.focus()
  }

  return {
    field,
    draft,
    suggest,
    improve,
    clipboard,
    isOver,
    canSend: !isOver && hasContent(draft),
    handlers: {
      handleKeyDown: keys.handleKeyDown,
      handleSend: () => keys.letGo('send'),
      handleAttach: () => void handleAttach(),
      handleFocus: () => setIsFocused(true),
      handleBlur: () => {
        setIsFocused(false)
        field.clearChipSelection()
      },
    },
  }
}
