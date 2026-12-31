import type { MarkerCategory, MarkerCoords, MarkerType } from './campaign'

/** Режим инструмента Мастера на карте. */
export type DmTool = 'move' | 'add'

/** Проверенные и нормализованные значения формы метки. */
export interface MarkerFormData {
  name: string
  category: MarkerCategory
  type: MarkerType
  targetMapId?: string
  shortDesc: string
  fullDesc: string
  dmNotes: string
  hidden: boolean
  coords: MarkerCoords
  /** Относительный путь из images/ или внешний http(s)-URL; отсутствует, если картинка не выбрана. */
  image?: string
}

/** Сырые значения полей формы (координаты — строки из number-инпутов). */
export interface MarkerFormValues {
  name: string
  category: MarkerCategory
  type: MarkerType
  targetMapId: string
  shortDesc: string
  fullDesc: string
  dmNotes: string
  hidden: boolean
  y: string
  x: string
  image: string
}

export type MarkerFormErrorKey =
  | 'name'
  | 'shortDesc'
  | 'fullDesc'
  | 'coords'
  | 'targetMapId'
  | 'image'
export type MarkerFormErrors = Partial<Record<MarkerFormErrorKey, string>>

/** Состояние открытой формы метки: создание по клику или редактирование выбранной. */
export type MarkerEditorState =
  | { key: string; mode: 'create'; coords: MarkerCoords }
  | { key: string; mode: 'edit'; markerId: string }

/** Подтверждение опасного действия (удаление метки/карты/кампейна или сброс правок). */
export type ConfirmDialogState =
  | { kind: 'delete'; markerId: string; markerName: string }
  | { kind: 'reset' }
  | { kind: 'delete-map'; mapId: string }
  | { kind: 'delete-campaign'; campaignId: string; campaignName: string }
