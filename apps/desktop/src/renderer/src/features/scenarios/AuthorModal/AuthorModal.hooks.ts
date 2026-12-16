import { useRef, useState } from 'react'

import type { ScenarioWriting } from '@shared/scenario-view'
import type { ScenarioScope } from '@shared/scenarios'

import { useScenarioWritingActions } from '../scenario-writings.actions'
import { useScenariosStore } from '../scenarios.store'
import { useAuthorStore } from './AuthorModal.store'
import { scopeFor } from './AuthorModal.utils'

/**
 * Новый сценарий (NewScenarioForm в ACC): описание и полка - в сторе формы. «Write it for me»
 * отдаёт слова ИИ в фоне (ADR 0213): окно закрывается, над полками встаёт плашка с отменой, а
 * написанное ложится на полку само - править его человек может потом в редакторе. Пока главный
 * процесс принимает просьбу, второе нажатие не проходит: двойной клик завёл бы два сценария.
 * Отказ, открытый по Edit (seed), - под полем, а его плашка уходит, когда встала новая.
 */
export const useScenarioDraft = (
  projectId: string,
  canShare: boolean,
  seed: ScenarioWriting | null,
) => {
  const form = useAuthorStore()
  const writings = useScenarioWritingActions()
  const open = useScenariosStore((store) => store.open)
  const close = useScenariosStore((store) => store.close)
  const showTab = useScenariosStore((store) => store.setTab)
  const [sending, setSending] = useState(false)
  const busy = useRef(false)
  const scope = scopeFor(form.scope ?? 'project', canShare)

  const write = async () => {
    const text = form.description.trim()

    if (!text || busy.current) return

    busy.current = true
    setSending(true)

    try {
      await writings.write(projectId, text, scope)

      if (seed) void writings.drop(seed.id)
      form.reset()
      showTab('library')
      close()
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  const byHand = () => {
    form.reset()
    open({ kind: 'editor', scenario: null, scope })
  }

  return {
    form,
    scope,
    canWrite: Boolean(form.description.trim()) && !sending,
    failure: seed?.failure ?? null,
    write: () => void write(),
    leave: close,
    byHand,
    describe: (description: string) => form.update({ description }),
    choose: (chosen: ScenarioScope) => form.update({ scope: chosen }),
  }
}
