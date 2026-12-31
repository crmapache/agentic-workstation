import type { IdeLinkProps } from './IdeLink.types'
import { NoticePlace, MeetingPlace, TrackerPlace, ArtifactPlace } from './parts/places'

/**
 * Адрес IDE в тексте чата (ADR 0317): нажатие ведёт прямо к предмету - страница открывается, карточка и
 * колонка обводятся на доске, встреча встаёт карточкой в календаре, уведомление раскрывается в ленте.
 */
export const IdeLink = ({ address, children }: IdeLinkProps) => {
  switch (address.kind) {
    case 'artifact':
      return <ArtifactPlace id={address.id}>{children}</ArtifactPlace>
    case 'card':
    case 'group':
      return <TrackerPlace id={address.id}>{children}</TrackerPlace>
    case 'meeting':
      return <MeetingPlace id={address.id}>{children}</MeetingPlace>
    case 'notice':
      return <NoticePlace id={address.id}>{children}</NoticePlace>
  }
}
