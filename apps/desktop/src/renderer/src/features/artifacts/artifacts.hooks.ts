import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import type { AccountSpace } from '@shared/account'
import { artifactChip, artifactLink } from '@shared/artifact-link'
import type { ArtifactCard } from '@shared/artifacts'
import type { DraftChip } from '@shared/message-draft'

import type { NearDayWords } from '../../lib/dates.utils'
import { useAccountState, useAccountActions } from '../../state/account.queries'
import { useActionNoticeStore } from '../../state/action-notice.store'
import { artifactActions } from '../../state/artifacts.queries'
import { useChatHandoffStore } from '../../state/chat-handoff.store'
import { useChatTargets } from '../../state/chat-targets.hooks'
import { useChipLink } from '../../state/chip-link.hooks'
import { PROVIDER_VIEW_OF } from '../../state/layout.constants'
import { useLayoutStore } from '../../state/layout.store'
import { useActiveProject } from '../../state/workspace.queries'

/** Слова ближних дней: «Today», «Yesterday». */
export const useNearDays = (): NearDayWords => {
  const { t } = useTranslation()

  return {
    today: t('inbox.nearDays.today'),
    tomorrow: t('inbox.nearDays.tomorrow'),
    yesterday: t('inbox.nearDays.yesterday'),
  }
}

/**
 * Место аккаунта на полке. Числа считает сервер и событий о них не шлёт: свежие спрашиваются при
 * открытии вида и когда поменялся размер полки. null - без аккаунта, шкалы тогда нет.
 */
export const useArtifactSpace = (shelfSize: number): AccountSpace | null => {
  const { data: account } = useAccountState()
  const { refresh } = useAccountActions()
  const isSignedIn = account?.step.kind === 'signedIn'

  useEffect(() => {
    if (isSignedIn) void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- вопрос на открытие и на новый размер
  }, [isSignedIn, shelfSize])

  return isSignedIn ? (account.info?.space ?? null) : null
}

/**
 * Страница в чат ИИ (ADR 0278): чипом в открытый разговор того провайдера, чья панель сбоку, а
 * закрыты все - первого на полосе. Разговор не новый: правят чаще всего там же, где страницу
 * сделали. Отправляет человек.
 */
export const useToChat = (card: ArtifactCard) => {
  const { t } = useTranslation()
  const project = useActiveProject()
  const { targets, opened } = useChatTargets()
  const showProviderView = useLayoutStore((state) => state.showProviderView)
  const copyChip = useChipLink()
  const provider = opened ?? targets.find((target) => !target.missing)?.provider ?? null

  const send = (...chips: DraftChip[]) => {
    if (!project || !provider) return

    for (const chip of chips)
      useChatHandoffStore.getState().hand({ projectId: project.id, provider, chip })
    showProviderView(PROVIDER_VIEW_OF[provider])
  }

  return {
    canSend: project !== null && provider !== null,
    toChat: () => send(artifactChip(card)),
    send,
    copyLink: () =>
      void copyChip(artifactChip(card), artifactLink(card.id), t('artifacts.notCopied')),
  }
}

/**
 * Открыть страницу в браузере (ADR 0283): публичную - по её ссылке, приватную - с этого компьютера. Не
 * открылась - байтов её здесь ещё нет. version - прежняя версия, которую человек сейчас смотрит.
 */
export const useOpenInBrowser = (card: ArtifactCard, version: string | null = null) => {
  const { t } = useTranslation()
  const show = useActionNoticeStore((state) => state.show)

  return () =>
    void artifactActions.openInBrowser(card.id, version).then((isOpen) => {
      if (!isOpen)
        show({
          tone: 'danger',
          title: t('artifacts.browser.missing'),
          details: t('artifacts.missing.text'),
        })
    })
}
