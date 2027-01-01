import { useTranslation } from 'react-i18next'

import { TASK_INSTRUCTIONS, instructionLevelsOf } from '@shared/tasks'
import type { TaskMode, TaskInstructions } from '@shared/tasks'

import { ChoiceField } from '@agentic-workstation/ui/ChoiceField'
import { Switch } from '@agentic-workstation/ui/Switch'

import type { RunOptionsProps } from '../TaskModal.types'
import { switchedTo, taskModesOf, taskEffortsOf } from '../TaskModal.utils'
import { DAILY_BUDGETS } from '../../tasks.constants'
import { modelChoices, providerChoices } from '../../../../lib/provider-choices'
import { providerI18n } from '../../../../lib/provider-i18n'
import { useIsProjectOnly, useProjectProviders } from '../../../../state/project-harness.queries'

/**
 * Как задание идёт: провайдер, модель (каталог провайдера и свои модели человека; у поручения -
 * рабочая, проверки идут своей) и усилие (пусто - как у новой вкладки провайдера), какие
 * инструкции получает прогон (ADR 0242), режим разрешений - списками выбранного провайдера;
 * потолок трат в день (ADR 0244); переключатели - по расписанию, наверстывать пропуск, отчёт в
 * уведомления.
 */
export const RunOptions = ({ draft, onChange }: RunOptionsProps) => {
  const { t } = useTranslation()
  const providers = useProjectProviders()
  const provider = providers.find((one) => one.id === draft.provider)
  const providerOptions = providerChoices(providers, t)
  const models = modelChoices(provider ?? null, t('tasks.form.defaultModel'))
  const effortChoices = [
    { value: '', label: t('tasks.form.defaultEffort') },
    ...taskEffortsOf(provider, draft.model).map((level) => ({
      value: level,
      label: t(`tasks.form.efforts.${level}`),
      description: t(`tasks.form.effortHints.${level}`),
    })),
  ]
  // Режим - словами провайдера задания: у Kimi «Ask When Needed», а не «Claude решает сам».
  const words = providerI18n(draft.provider).t
  const modeChoices = taskModesOf(provider).map((mode) => ({
    value: mode,
    label: words(`tasks.form.modes.${mode}`),
  }))
  // Уровни инструкций (ADR 0242): чего провайдер не держит - погашено с причиной, а не спрятано.
  // В проекте «только проектный харнес» (ADR 0319) «Full» идёт без личного - это и сказано в самом
  // имени: выбранный уровень виден без раскрытия списка.
  const isProjectOnly = useIsProjectOnly()
  const levels = instructionLevelsOf(draft.provider)
  const instructionChoices = TASK_INSTRUCTIONS.map((level) => {
    const phrase =
      level === 'full' && isProjectOnly
        ? ('tasks.form.instructionsProjectOnly' as const)
        : (`tasks.form.instructionLevels.${level}` as const)
    const isSupported = levels.includes(level)

    return {
      value: level,
      label: t(`${phrase}.label`),
      description: isSupported ? t(`${phrase}.note`) : t('tasks.form.instructionsUnsupported'),
      disabled: !isSupported,
    }
  })
  // Ритм и наверстывание - только у задания по расписанию: поручение живёт до результата.
  const scheduled = draft.kind === 'schedule' && draft.schedule.repeat !== 'manual'
  // Потолок дня (ADR 0244) держит плановые запуски; у поручения - свой бюджет на всю жизнь.
  const budgets = [...new Set([...DAILY_BUDGETS, draft.dailyBudgetUsd])]
    .sort((left, right) => left - right)
    .map((amount) => ({
      value: String(amount),
      label: amount ? t('tasks.form.dailyBudgetValue', { amount }) : t('tasks.form.noDailyBudget'),
    }))

  const handleProvider = (id: string) => {
    const picked = providers.find((one) => one.id === id)

    if (picked && picked.id !== draft.provider) onChange(switchedTo(draft, picked))
  }

  return (
    <>
      <ChoiceField
        label={t('tasks.form.provider')}
        value={draft.provider}
        options={providerOptions}
        onPick={handleProvider}
      />
      <ChoiceField
        label={t('tasks.form.model')}
        value={draft.model}
        options={models}
        onPick={(model) =>
          onChange({
            model,
            // Уровень, которого у новой модели нет, - к «по умолчанию»; есть - остаётся.
            ...(!taskEffortsOf(provider, model).some((level) => level === draft.effort) && {
              effort: '',
            }),
          })
        }
      />
      <ChoiceField
        label={t('tasks.form.effort')}
        value={draft.effort}
        options={effortChoices}
        onPick={(effort) => onChange({ effort })}
      />
      <ChoiceField
        label={t('tasks.form.instructions')}
        value={draft.instructions}
        options={instructionChoices}
        onPick={(level) => onChange({ instructions: level as TaskInstructions })}
      />
      <ChoiceField
        label={t('tasks.form.mode')}
        value={draft.permissionMode}
        options={modeChoices}
        onPick={(mode) => onChange({ permissionMode: mode as TaskMode })}
      />
      {scheduled && (
        <ChoiceField
          label={t('tasks.form.dailyBudget')}
          value={String(draft.dailyBudgetUsd)}
          options={budgets}
          onPick={(amount) => onChange({ dailyBudgetUsd: Number(amount) })}
        />
      )}
      {scheduled && (
        <Switch
          label={t('tasks.form.enabled')}
          description={t('tasks.form.enabledHint')}
          checked={draft.enabled}
          onChange={(enabled) => onChange({ enabled })}
        />
      )}
      {scheduled && (
        <Switch
          label={t('tasks.form.catchUp')}
          description={t('tasks.form.catchUpHint')}
          checked={draft.catchUp}
          onChange={(catchUp) => onChange({ catchUp })}
        />
      )}
      <Switch
        label={t('tasks.form.report')}
        description={t('tasks.form.reportHint')}
        checked={draft.report}
        onChange={(report) => onChange({ report })}
      />
    </>
  )
}
