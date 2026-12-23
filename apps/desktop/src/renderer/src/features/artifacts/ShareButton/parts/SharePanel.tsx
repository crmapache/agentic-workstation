import { Lock, Globe } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@agentic-workstation/ui/Button'
import { Menu } from '@agentic-workstation/ui/Menu'
import { MenuItem } from '@agentic-workstation/ui/MenuItem'
import { Notice } from '@agentic-workstation/ui/Notice'
import { Switch } from '@agentic-workstation/ui/Switch'

import { REFUSAL_KEYS } from '../ShareButton.constants'
import { useShare } from '../ShareButton.hooks'
import styles from '../ShareButton.module.scss'
import type { SharePanelProps } from '../ShareButton.types'
import { shortLink } from '../../artifacts.utils'
import { UpdateLink } from '../../UpdateLink/UpdateLink'
import { useCopy } from '../../../../lib/clipboard.hooks'
import { useAccountLink } from '../../../../state/account-link.context'

/** Кто видит страницу: два положения, а у публичной - ссылка и комментарии гостей. */
export const SharePanel = ({ card }: SharePanelProps) => {
  const { t } = useTranslation()
  const { access, isPending, refusal, isSignedIn, setAccess, setGuests } = useShare(card)
  const { isCopied, copy } = useCopy()
  const openAccount = useAccountLink()
  const isPublic = access === 'public'
  const isOpen = isPublic && card.link !== null

  return (
    <div className={styles.share}>
      <Menu label={t('artifacts.share.label', { title: card.title })}>
        <MenuItem
          icon={Lock}
          label={t('artifacts.access.private')}
          description={t('artifacts.share.privateHint')}
          wrapDescription
          selection="single"
          checked={!isPublic}
          disabled={isPending}
          keepOpen
          onSelect={() => isPublic && setAccess('private')}
        />
        <MenuItem
          icon={Globe}
          label={t('artifacts.access.public')}
          description={t(isSignedIn ? 'artifacts.share.publicHint' : 'artifacts.share.signInHint')}
          wrapDescription
          selection="single"
          checked={isPublic}
          disabled={isPending || !isSignedIn}
          keepOpen
          onSelect={() => !isPublic && setAccess('public')}
        />
      </Menu>
      {!isSignedIn && (
        <div className={styles.body}>
          <Button size="sm" variant="primary" onClick={openAccount}>
            {t('artifacts.share.signIn')}
          </Button>
        </div>
      )}
      {refusal && (
        <div className={styles.body}>
          <Notice tone="warning" role="alert">
            {t(REFUSAL_KEYS[refusal])}
          </Notice>
        </div>
      )}
      {isOpen && (
        <div className={styles.body}>
          <UpdateLink card={card} />
          <div className={styles.link}>
            <code className={styles.address}>{shortLink(card.link ?? '')}</code>
            <Button size="sm" variant="primary" onClick={() => copy(card.link ?? '')}>
              {t(isCopied ? 'artifacts.share.copied' : 'artifacts.share.copy')}
            </Button>
          </div>
          <Switch
            label={t('artifacts.share.guests')}
            description={t('artifacts.share.guestsHint')}
            checked={card.guests}
            disabled={isPending}
            onChange={setGuests}
          />
        </div>
      )}
    </div>
  )
}
