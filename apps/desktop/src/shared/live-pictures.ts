/**
 * Какие кадры нужны окну: none - окошко свёрнуто, хватит подписи; small - окошко в чате; wide -
 * развёрнуто.
 */
export type LivePictures = 'none' | 'small' | 'wide'

export const LIVE_PICTURES: readonly LivePictures[] = ['none', 'small', 'wide']
