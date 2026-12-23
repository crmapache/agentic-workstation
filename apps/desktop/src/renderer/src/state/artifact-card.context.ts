import type { ComponentType } from 'react'
import { useContext, createContext } from 'react'

/** Карточка страницы для ленты чата: обложка, доступ, «Open» и «Share». Грузится при первом показе. */
export type ArtifactCardSlot = { Card: ComponentType<{ id: string }> }

/**
 * Страница, которую сделал агент, встаёт в ленту карточкой (ADR 0278). Лента и раздел Artifacts - разные
 * фичи и друг друга не видят: карточку кладёт сюда workbench, как ленту разговора
 * (conversation-log.context.ts).
 */
export const ArtifactCardContext = createContext<ArtifactCardSlot | null>(null)

/** Карточка страницы; null - окно без раскладки (витрина, тест). */
export const useArtifactCard = () => useContext(ArtifactCardContext)
