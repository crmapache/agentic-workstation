import { useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'

import type { TaskWriting } from '@shared/task-author'
import { NO_CHECK } from '@shared/tasks'
import type { TaskCheck, TaskDraft, TaskCheckBrowser } from '@shared/tasks'

import { useTaskActions } from '../tasks.actions'
import { CHECK_TIMEOUTS } from '../tasks.constants'
import { useTasksStore } from '../tasks.store'
import type { ScheduleForm } from '../tasks.types'
import { formOf, draftOf, blankDraft, scheduleOf } from '../tasks.utils'
import { useProjectProviders } from '../../../state/project-harness.queries'
import { effectiveProvider } from '../../../state/providers.queries'
import { useTaskRunStore } from '../../../state/task-run.store'
import { useTasks } from '../../../state/tasks.queries'
import { useWorkspace, useActiveProject } from '../../../state/workspace.queries'
import { originLines, durationWords } from './TaskModal.utils'

/**
 * Форма задания: черновик и ритм формы, сохранить и удалить. Задание принадлежит проекту, как
 * очередь: новое встаёт в проект открытой вкладки, правка может перенести его в другой (ADR
 * 0081). Удаление - вторым нажатием. Отказ письма ИИ (seed, ADR 0213) открывается с той формой,
 * поверх которой ИИ писал, и его плашка уходит, когда задание сохранено.
 */
export const useTaskForm = (taskId: string | null, seed: TaskWriting | null) => {
  const task = useTasks().data?.tasks.find((one) => one.id === taskId) ?? null
  const { data: workspace } = useWorkspace()
  const active = useActiveProject()
  const actions = useTaskActions()
  const close = useTasksStore((state) => state.closeEditor)
  const closeRun = useTaskRunStore((state) => state.close)
  const providers = useProjectProviders()
  const [stored, setDraft] = useState<TaskDraft>(() => {
    if (task) return draftOf(task)

    return seed?.draft ?? blankDraft(active?.rootPath ?? workspace?.projects[0]?.rootPath ?? '')
  })
  // Провайдер нового задания, пока человек его не выбрал, считается при показе: список
  // провайдеров мог ещё не прийти, а застывший Claude у машины только с Codex упал бы в свой час.
  // У отказа письма ИИ провайдер уже стоял в форме, когда нажали Write task.
  const [providerChosen, setProviderChosen] = useState(task !== null || seed !== null)
  const provider = effectiveProvider(providers, providerChosen ? stored.provider : null)
  const draft = providerChosen || !provider ? stored : { ...stored, provider: provider.id }
  const [schedule, setSchedule] = useState<ScheduleForm>(() => formOf(stored.schedule, Date.now()))
  const [removing, setRemoving] = useState(false)
  const change = (patch: Partial<TaskDraft>) => {
    if (patch.provider) setProviderChosen(true)
    setDraft((current) => ({ ...current, ...patch }))
  }

  const changeSchedule = (next: ScheduleForm) => {
    setSchedule(next)
    change({ schedule: scheduleOf(next) })
  }

  const save = async () => {
    if (!(await actions.save({ ...draft, schedule: scheduleOf(schedule) }))) return

    if (seed) void actions.dropWriting(seed.id)
    close()
  }

  const remove = async () => {
    if (!task) return
    if (!removing) return setRemoving(true)

    if (await actions.remove(task.id)) {
      closeRun()
      close()
    }
  }

  return {
    task,
    draft,
    schedule,
    removing,
    canSave: Boolean(draft.name.trim() && draft.prompt.trim() && draft.projectPath),
    change,
    changeSchedule,
    save,
    remove,
    close,
  }
}

/**
 * Вкладка «With AI»: слова человека уходят ИИ в фоне (ADR 0213) - окно закрывается сразу, в списке
 * проекта встаёт плашка с отменой, написанное сохраняется само. С ними едет форма (проект,
 * провайдер, модель, разрешения): на ней задание и встанет. Пока главный процесс принимает
 * просьбу, второе нажатие не проходит - двойной клик завёл бы два задания. Отказ, открытый по
 * Edit (seed), показывается под словами, а его плашка уходит, когда встала новая.
 */
export const useTaskAuthor = (draft: TaskDraft, seed: TaskWriting | null) => {
  const actions = useTaskActions()
  const close = useTasksStore((state) => state.closeEditor)
  const showTab = useTasksStore((state) => state.setTab)
  const [description, setDescription] = useState(seed?.description ?? '')
  const [sending, setSending] = useState(false)
  const busy = useRef(false)

  const write = async () => {
    const text = description.trim()

    if (!text || !draft.projectPath || busy.current) return

    busy.current = true
    setSending(true)

    try {
      if (!(await actions.author(text, draft))) return

      if (seed) void actions.dropWriting(seed.id)
      showTab('tasks')
      close()
    } finally {
      busy.current = false
      setSending(false)
    }
  }

  return {
    description,
    failure: seed?.failure ?? null,
    canWrite: Boolean(description.trim() && draft.projectPath) && !sending,
    describe: setDescription,
    write: () => void write(),
  }
}

/**
 * Поля проверки перед запуском (ADR 0241): включена ли (своим состоянием - пустая команда ещё не
 * «выключено», пока человек её пишет), таймауты списком со своим значением, адреса браузера
 * строкой на адрес - как их пишет человек, проверку адресов делает главный процесс при сохранении.
 */
export const useCheckFields = (draft: TaskDraft, onChange: (patch: Partial<TaskDraft>) => void) => {
  const { t } = useTranslation()
  const { check } = draft
  const [on, setOn] = useState(Boolean(check.command))
  const [origins, setOriginsText] = useState(() => check.browser?.origins.join('\n') ?? '')
  const set = (patch: Partial<TaskCheck>) => onChange({ check: { ...check, ...patch } })
  const timeouts = [...new Set([...CHECK_TIMEOUTS, check.timeoutSec])]
    .sort((left, right) => left - right)
    .map((seconds) => ({ value: String(seconds), label: durationWords(t, seconds) }))

  const toggle = (next: boolean) => {
    setOn(next)
    if (!next) onChange({ check: NO_CHECK })
  }

  const setBrowser = (patch: Partial<TaskCheckBrowser>) => {
    if (check.browser) set({ browser: { ...check.browser, ...patch } })
  }

  const setOrigins = (text: string) => {
    setOriginsText(text)
    setBrowser({ origins: originLines(text) })
  }

  return { on, toggle, set, setBrowser, timeouts, origins, setOrigins }
}
