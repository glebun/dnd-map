/** Версия схемы campaign.json, которую понимает клиент. */
export const CAMPAIGN_SCHEMA_VERSION = 1 as const;

/** Версия схемы реестра public/campaigns/index.json. */
export const CAMPAIGN_INDEX_SCHEMA_VERSION = 1 as const;

/** Уровни карт. Вложенность не ограничена: карта может содержать карту того же или более глубокого уровня. */
export const MAP_LEVELS = ['world', 'region', 'city', 'dungeon'] as const;

/** Категории меток (используются для выбора иконки и фильтров). */
export const MARKER_CATEGORIES = [
  'region',
  'city',
  'tavern',
  'shop',
  'dungeon',
  'poi',
  'npc',
] as const;

/** Тип метки: портал ведёт на другую карту, poi — обычная точка с описанием. */
export const MARKER_TYPES = ['portal', 'poi'] as const;

export type MapLevel = (typeof MAP_LEVELS)[number];
export type MarkerCategory = (typeof MARKER_CATEGORIES)[number];
export type MarkerType = (typeof MARKER_TYPES)[number];

/**
 * Координаты метки в пикселях относительно левого верхнего угла изображения карты.
 * Порядок необычный, но совпадает с Leaflet: [y, x] = [сверху вниз, слева направо].
 */
export type MarkerCoords = readonly [y: number, x: number];

/** Метка на карте. */
export interface MapMarker {
  /** Уникальный идентификатор метки в пределах кампейна. */
  id: string;
  /** Отображаемое название. */
  name: string;
  /** Категория для иконки и фильтрации. */
  category: MarkerCategory;
  /** Координаты [y, x] в пикселях исходного изображения карты. */
  coords: MarkerCoords;
  /** Портал (переход) или обычная точка интереса. */
  type: MarkerType;
  /**
   * Карта-назначение перехода. Для `type: "portal"` поле опционально:
   * портал без targetMapId считается закрытым направлением и даёт предупреждение валидатора.
   * Для `type: "poi"` поле запрещено.
   */
  targetMapId?: string;
  /** Короткое описание для карточки/тултипа. */
  shortDesc: string;
  /** Полное описание для боковой панели. */
  fullDesc: string;
  /** Тайные заметки Мастера. Не показывать игрокам. */
  dmNotes: string;
  /** Скрыта ли метка от игроков по умолчанию. */
  hidden: boolean;
  /**
   * Необязательная иллюстрация локации для боковой панели и галереи:
   * относительный POSIX-путь от папки кампейна (например, "images/tavern.svg")
   * либо внешний URL, начинающийся с http:// или https://.
   */
  image?: string;
}

/** Карта кампейна. */
export interface CampaignMap {
  /** Уникальный идентификатор карты в пределах кампейна. */
  id: string;
  /** Название карты. */
  name: string;
  /** Уровень карты; родитель не может иметь более глубокий уровень, чем ребёнок. */
  level: MapLevel;
  /** ID родительской карты; null только у единственной корневой карты мира. */
  parentId: string | null;
  /** Относительный POSIX-путь к изображению от папки кампейна (например, "maps/world.svg"). */
  image: string;
  /** Ширина изображения в пикселях (система координат меток). */
  width: number;
  /** Высота изображения в пикселях (система координат меток). */
  height: number;
  /** Метки, привязанные к этой карте. */
  markers: MapMarker[];
}

/** Конфигурация одного кампейна (campaign.json). */
export interface Campaign {
  schemaVersion: typeof CAMPAIGN_SCHEMA_VERSION;
  /** ID кампейна; совпадает с ID в реестре и именем папки. */
  id: string;
  name: string;
  description: string;
  /** Карта, которая открывается первой; совпадает с корневой картой мира. */
  startMapId: string;
  maps: CampaignMap[];
}

/** Краткая запись кампейна в общем реестре. */
export interface CampaignIndexEntry {
  /** ID кампейна; одновременно имя папки в public/campaigns/. */
  id: string;
  name: string;
  description: string;
}

/** Реестр кампейнов (public/campaigns/index.json). */
export interface CampaignIndex {
  schemaVersion: typeof CAMPAIGN_INDEX_SCHEMA_VERSION;
  /** ID кампейна, открываемого по умолчанию. */
  defaultCampaignId: string;
  campaigns: CampaignIndexEntry[];
}
