import {
  useNoticePlace,
  useMeetingPlace,
  useTrackerPlace,
  useArtifactPlace,
} from '../IdeLink.hooks'
import type { PlaceProps } from '../IdeLink.types'
import { PlaceText } from './PlaceText'

/** По компоненту на вид адреса: у каждого свои данные, и чужих ссылка не спрашивает. */
export const ArtifactPlace = ({ id, children }: PlaceProps) => (
  <PlaceText place={useArtifactPlace(id)}>{children}</PlaceText>
)

export const TrackerPlace = ({ id, children }: PlaceProps) => (
  <PlaceText place={useTrackerPlace(id)}>{children}</PlaceText>
)

export const MeetingPlace = ({ id, children }: PlaceProps) => (
  <PlaceText place={useMeetingPlace(id)}>{children}</PlaceText>
)

export const NoticePlace = ({ id, children }: PlaceProps) => (
  <PlaceText place={useNoticePlace(id)}>{children}</PlaceText>
)
