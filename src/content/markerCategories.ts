import {
  Anvil,
  Beer,
  Castle,
  Map as MapIcon,
  Skull,
  Sparkles,
  UserRound,
  type LucideIcon,
} from 'lucide-react'
import type { MarkerCategory } from '../types/campaign'
import { UI_TEXT } from './uiText'

export interface MarkerCategoryMeta {
  /** Название категории на русском для бейджей, чипов и подсказок. */
  label: string
  /** Иконка lucide-react для категории. */
  icon: LucideIcon
  /** CSS-класс, задающий цветовые переменные категории (--cat-*). */
  toneClass: string
}

/**
 * Маппинг категорий меток на иконки lucide-react и подписи.
 * Один и тот же источник используется для маркеров Leaflet, чипов фильтров и боковой панели.
 */
export const MARKER_CATEGORY_META: Record<MarkerCategory, MarkerCategoryMeta> = {
  region: {
    label: UI_TEXT.category_region,
    icon: MapIcon,
    toneClass: 'dnd-cat--region',
  },
  city: {
    label: UI_TEXT.category_city,
    icon: Castle,
    toneClass: 'dnd-cat--city',
  },
  tavern: {
    label: UI_TEXT.category_tavern,
    icon: Beer,
    toneClass: 'dnd-cat--tavern',
  },
  shop: {
    label: UI_TEXT.category_shop,
    icon: Anvil,
    toneClass: 'dnd-cat--shop',
  },
  dungeon: {
    label: UI_TEXT.category_dungeon,
    icon: Skull,
    toneClass: 'dnd-cat--dungeon',
  },
  poi: {
    label: UI_TEXT.category_poi,
    icon: Sparkles,
    toneClass: 'dnd-cat--poi',
  },
  npc: {
    label: UI_TEXT.category_npc,
    icon: UserRound,
    toneClass: 'dnd-cat--npc',
  },
}
