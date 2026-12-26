import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Badge } from '@agentic-workstation/ui/Badge'
import { Modal } from '@agentic-workstation/ui/Modal'

import { ACCESS_TONES } from '../vault.constants'
import { useVaultActions } from '../vault.queries'
import { useVaultStore } from '../vault.store'
import type { VaultNotice } from '../vault.types'
import { ownerLook, iconOwnerOf } from '../vault.utils'
import { EntryDetails } from '../EntryDetails/EntryDetails'
import { EntryForm } from '../EntryForm/EntryForm'
import { CODE_FIELDS } from '../EntryForm/EntryForm.constants'
import { useEntryForm } from '../EntryForm/EntryForm.hooks'
import { formIconOwner } from '../EntryForm/EntryForm.utils'
import { FavoriteStar } from '../FavoriteStar/FavoriteStar'
import type { EntryModalProps } from './EntryModal.types'
import { DeleteDialog } from './parts/DeleteDialog'
import { EntryFooter } from './parts/EntryFooter'

/**
 * Окно записи хранилища. Открытая запись сначала читается (EntryDetails): секреты точками,
 * «глаз» и копия. Edit переводит в правку (EntryForm), Save и Cancel возвращают к чтению; новая
 * запись - сразу в правке. Одно окно на оба режима: смена режима не закрывает и не открывает
 * его заново и не меняет его ширину - широкое (lg), чтобы форма шла рядами и влезала без
 * прокрутки. Открытое и набранное живёт только здесь и уходит с окном.
 */
export const EntryModal = ({ view, entry, place }: EntryModalProps) => {
  const { t } = useTranslation()
  const close = useVaultStore((store) => store.close)
  const actions = useVaultActions()
  const form = useEntryForm(entry, view.isHome, place)
  const [isEditing, setIsEditing] = useState(entry === null)
  const [isDeleting, setIsDeleting] = useState(false)
  const [notice, setNotice] = useState<VaultNotice | null>(null)
  // В правке значок шапки идёт за формой: набрали имя сервиса - встал его логотип.
  const look = ownerLook(isEditing || !entry ? formIconOwner(form.state) : iconOwnerOf(entry))
  // Отказ формы со своим полем стоит под полем, остальные - строкой в подвале.
  const formNotice: VaultNotice | null =
    form.error && !CODE_FIELDS[form.error] ? { kind: 'failed', code: form.error } : null
  const title = !entry
    ? t('vault.form.newTitle')
    : isEditing
      ? t('vault.form.editTitle')
      : entry.title
  const folder = view.folders.find((one) => one.id === entry?.folder)?.name
  const description = entry
    ? [
        isEditing ? entry.title : t(`vault.kinds.${entry.kind}`),
        t(`vault.scopes.${entry.scope}`),
        folder,
      ]
        .filter(Boolean)
        .join(' · ')
    : undefined

  const handleEdit = () => {
    form.reset()
    setNotice(null)
    setIsEditing(true)
  }

  const handleCancel = () => {
    if (!entry) {
      close()

      return
    }

    form.reset()
    setIsEditing(false)
  }

  const handleSave = async () => {
    if (!(await form.save())) return

    if (!entry) {
      close()

      return
    }

    form.reset()
    setIsEditing(false)
  }

  const handleDelete = async () => {
    setIsDeleting(false)

    if (!entry) return

    const result = await actions.remove(entry.id)

    if (result.ok) close()
    else setNotice({ kind: 'failed', code: result.code })
  }

  return (
    <Modal
      open
      size="lg"
      icon={look.icon}
      iconTone={look.tone}
      title={title}
      description={description}
      headerActions={
        entry &&
        !isEditing && (
          <>
            <Badge tone={ACCESS_TONES[entry.access]}>
              {t(`vault.accessBadge.${entry.access}`)}
            </Badge>
            <FavoriteStar
              favorite={entry.favorite}
              onChange={(favorite) => void actions.setFavorite(entry.id, favorite)}
            />
          </>
        )
      }
      closeLabel={t('common.close')}
      onClose={close}
      footer={
        <EntryFooter
          isEditing={isEditing}
          isNew={!entry}
          canSave={form.canSave}
          notice={isEditing ? formNotice : notice}
          onDelete={() => setIsDeleting(true)}
          onEdit={handleEdit}
          onCancel={handleCancel}
          onSave={() => void handleSave()}
        />
      }>
      {isEditing || !entry ? (
        <EntryForm form={form} isHome={view.isHome} folders={view.folders} />
      ) : (
        <EntryDetails key={entry.id} entry={entry} onNotice={setNotice} />
      )}
      {entry && (
        <DeleteDialog
          open={isDeleting}
          title={entry.title}
          onCancel={() => setIsDeleting(false)}
          onConfirm={() => void handleDelete()}
        />
      )}
    </Modal>
  )
}
