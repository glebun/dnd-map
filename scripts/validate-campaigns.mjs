import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// ---------------------------------------------------------------------------
// Константы схемы. Держим их синхронно с src/types/campaign.ts.
// ---------------------------------------------------------------------------

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CAMPAIGNS_DIR = join(ROOT_DIR, 'public', 'campaigns');
const INDEX_FILE = join(CAMPAIGNS_DIR, 'index.json');
const INDEX_LABEL = 'public/campaigns/index.json';

const SCHEMA_VERSION = 1;
const MAP_LEVELS = ['world', 'region', 'city', 'dungeon'];
const LEVEL_RANK = { world: 0, region: 1, city: 2, dungeon: 3 };
const MARKER_CATEGORIES = ['region', 'city', 'tavern', 'shop', 'dungeon', 'poi', 'npc'];
const MARKER_TYPES = ['portal', 'poi'];
const IMAGE_EXTENSIONS = new Set(['.svg', '.png', '.jpg', '.jpeg', '.webp', '.gif', '.avif']);

const ID_PATTERN = /^[a-z0-9]+(?:[_-][a-z0-9]+)*$/;

const INDEX_KEYS = ['schemaVersion', 'defaultCampaignId', 'campaigns'];
const ENTRY_KEYS = ['id', 'name', 'description'];
const CAMPAIGN_KEYS = ['schemaVersion', 'id', 'name', 'description', 'startMapId', 'maps'];
const MAP_KEYS = ['id', 'name', 'level', 'parentId', 'image', 'width', 'height', 'markers'];
const MARKER_KEYS = [
  'id',
  'name',
  'category',
  'coords',
  'type',
  'targetMapId',
  'shortDesc',
  'fullDesc',
  'dmNotes',
  'hidden',
  'image',
];

// ---------------------------------------------------------------------------
// Минимальные проверки значений и файлов.
// ---------------------------------------------------------------------------

const errors = [];
const warnings = [];
const summaries = [];

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

function isPositiveInteger(value) {
  return Number.isInteger(value) && value > 0;
}

function checkUnknownKeys(object, allowedKeys, where) {
  for (const key of Object.keys(object)) {
    if (!allowedKeys.includes(key)) {
      errors.push(`${where}: неизвестное поле "${key}" (возможно, опечатка).`);
    }
  }
}

function checkStringField(object, field, where, { allowEmpty = false } = {}) {
  if (!Object.hasOwn(object, field)) {
    errors.push(`${where}: отсутствует обязательное поле "${field}".`);
    return false;
  }
  const value = object[field];
  if (typeof value !== 'string' || (!allowEmpty && value.trim().length === 0)) {
    errors.push(`${where}: поле "${field}" должно быть ${allowEmpty ? 'строкой' : 'непустой строкой'}.`);
    return false;
  }
  return true;
}

function checkSlugField(object, field, where) {
  if (!checkStringField(object, field, where)) return null;
  const value = object[field];
  if (!ID_PATTERN.test(value)) {
    errors.push(
      `${where}: поле "${field}" ("${value}") должно быть slug из строчных латинских букв, цифр, "_" или "-".`,
    );
    return null;
  }
  return value;
}

function readJsonFile(filePath, where) {
  if (!existsSync(filePath)) {
    errors.push(`${where}: файл не найден.`);
    return { ok: false };
  }
  try {
    if (!statSync(filePath).isFile()) {
      errors.push(`${where}: путь существует, но это не файл.`);
      return { ok: false };
    }
    const text = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
    return { ok: true, value: JSON.parse(text) };
  } catch (error) {
    errors.push(`${where}: не удалось прочитать или разобрать JSON — ${error.message}`);
    return { ok: false };
  }
}

function isDirectory(dirPath) {
  try {
    return existsSync(dirPath) && statSync(dirPath).isDirectory();
  } catch {
    return false;
  }
}

// ---------------------------------------------------------------------------
// Проверка изображения карты.
// ---------------------------------------------------------------------------

function readSvgDimensions(filePath) {
  const text = readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '');
  const svgTagMatch = text.match(/<svg\b[^>]*>/i);
  if (!svgTagMatch) return null;
  const tag = svgTagMatch[0];

  const viewBoxMatch = tag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i);
  if (viewBoxMatch) {
    const numbers = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number);
    if (numbers.length === 4 && numbers.every(Number.isFinite) && numbers[2] > 0 && numbers[3] > 0) {
      return { width: numbers[2], height: numbers[3], source: 'viewBox' };
    }
  }

  const widthMatch = tag.match(/\bwidth\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i);
  const heightMatch = tag.match(/\bheight\s*=\s*["']\s*([0-9.]+)(?:px)?\s*["']/i);
  if (widthMatch && heightMatch) {
    const width = Number(widthMatch[1]);
    const height = Number(heightMatch[1]);
    if (Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0) {
      return { width, height, source: 'width/height' };
    }
  }
  return null;
}

/** Внешняя ссылка на изображение метки: допускаются только http:// и https:// с хостом. */
function isValidExternalImageUrl(value) {
  if (typeof value !== 'string' || value !== value.trim()) return false
  if (!/^https?:\/\//i.test(value)) return false
  try {
    const url = new URL(value)
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.hostname.length > 0
  } catch {
    return false
  }
}

function resolveCampaignAsset(value, campaignDir, where, fieldName) {
  const pathProblems = [];
  if (value.includes('\\')) pathProblems.push('обратный слэш');
  if (value.startsWith('/')) pathProblems.push('абсолютный путь');
  if (/^[A-Za-z]:/.test(value)) pathProblems.push('буква диска');
  const segments = value.split('/');
  if (segments.some((segment) => segment === '' || segment === '.' || segment === '..')) {
    pathProblems.push('пустой сегмент, "." или ".."');
  }
  if (value.includes('://')) pathProblems.push('URL вместо относительного пути');

  if (pathProblems.length > 0) {
    errors.push(
      `${where}: некорректный путь ${fieldName} "${value}" — ${pathProblems.join(', ')}. Ожидается относительный POSIX-путь внутри папки кампейна.`,
    );
    return null;
  }

  const absolutePath = resolve(campaignDir, value);
  const relToCampaign = relative(campaignDir, absolutePath);
  if (relToCampaign === '' || relToCampaign.startsWith('..') || isAbsolute(relToCampaign)) {
    errors.push(`${where}: путь ${fieldName} "${value}" выходит за пределы папки кампейна.`);
    return null;
  }

  const extension = extname(value).toLowerCase();
  if (!IMAGE_EXTENSIONS.has(extension)) {
    errors.push(
      `${where}: неподдерживаемое расширение изображения "${extension || '(нет)'}" (допустимы: ${[...IMAGE_EXTENSIONS].join(', ')}).`,
    );
  }

  if (!existsSync(absolutePath) || !statSync(absolutePath).isFile()) {
    errors.push(`${where}: файл изображения "${value}" не найден в папке кампейна.`);
    return null;
  }

  return { absolutePath, extension };
}

function checkImage(map, campaignDir, where) {
  const image = map.image;
  if (typeof image !== 'string' || image.trim().length === 0) return; // уже отмечено checkStringField

  const asset = resolveCampaignAsset(image, campaignDir, where, 'image');
  if (!asset) return;
  const { absolutePath, extension } = asset;

  if (extension === '.svg' && isPositiveInteger(map.width) && isPositiveInteger(map.height)) {
    let dimensions;
    try {
      dimensions = readSvgDimensions(absolutePath);
    } catch (error) {
      errors.push(`${where}: не удалось прочитать SVG "${image}" — ${error.message}`);
      return;
    }
    if (!dimensions) {
      errors.push(`${where}: у SVG "${image}" не удалось определить размеры (нужен viewBox или width/height).`);
    } else if (
      Math.abs(dimensions.width - map.width) > 0.01 ||
      Math.abs(dimensions.height - map.height) > 0.01
    ) {
      errors.push(
        `${where}: размеры SVG "${image}" (${dimensions.width}×${dimensions.height} по ${dimensions.source}) не совпадают с width/height карты (${map.width}×${map.height}).`,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Проверка меток.
// ---------------------------------------------------------------------------

function validateMarkers(markers, context) {
  const {
    campaignId,
    campaignDir,
    mapId,
    mapWhere,
    width,
    height,
    boundsAvailable,
    seenMarkerIds,
    totals,
    targetRefs,
  } = context;

  markers.forEach((marker, index) => {
    const where = `${mapWhere} → метка "${isNonEmptyString(marker?.id) ? marker.id : `[${index}]`}"`;
    if (!isPlainObject(marker)) {
      errors.push(`${mapWhere}: markers[${index}] должна быть объектом.`);
      return;
    }
    totals.markers += 1;
    checkUnknownKeys(marker, MARKER_KEYS, where);

    const markerId = checkSlugField(marker, 'id', where);
    if (markerId !== null) {
      if (seenMarkerIds.has(markerId)) {
        errors.push(`${where}: дублирующийся id метки "${markerId}" (id меток должны быть уникальны в пределах кампейна).`);
      } else {
        seenMarkerIds.add(markerId);
      }
    }

    checkStringField(marker, 'name', where);
    checkStringField(marker, 'shortDesc', where);
    checkStringField(marker, 'fullDesc', where);
    checkStringField(marker, 'dmNotes', where, { allowEmpty: true });

    // Необязательная иллюстрация локации для боковой панели и галереи:
    // внешний http(s)-URL используется как есть, локальный путь должен существовать в папке кампейна.
    if (Object.hasOwn(marker, 'image')) {
      if (!isNonEmptyString(marker.image)) {
        errors.push(`${where}: поле "image" должно быть непустой строкой.`);
      } else if (/^https?:\/\//i.test(marker.image)) {
        if (!isValidExternalImageUrl(marker.image)) {
          errors.push(
            `${where}: поле "image" содержит некорректный внешний URL "${marker.image}" (допустимы только http:// и https://).`,
          );
        }
      } else if (campaignDir) {
        const asset = resolveCampaignAsset(marker.image, campaignDir, where, 'image');
        if (asset && asset.extension === '.svg') {
          try {
            if (!readSvgDimensions(asset.absolutePath)) {
              errors.push(
                `${where}: у SVG "${marker.image}" не удалось определить размеры (нужен viewBox или width/height).`,
              );
            }
          } catch (error) {
            errors.push(`${where}: не удалось прочитать SVG "${marker.image}" — ${error.message}`);
          }
        }
      }
    }

    if (!Object.hasOwn(marker, 'hidden') || typeof marker.hidden !== 'boolean') {
      errors.push(`${where}: поле "hidden" должно быть boolean.`);
    } else if (marker.hidden === true) {
      totals.hidden += 1;
    }

    const categoryValid =
      Object.hasOwn(marker, 'category') && MARKER_CATEGORIES.includes(marker.category);
    if (!categoryValid) {
      errors.push(
        `${where}: поле "category" должно быть одним из: ${MARKER_CATEGORIES.join(', ')}.`,
      );
    }

    const typeValid = Object.hasOwn(marker, 'type') && MARKER_TYPES.includes(marker.type);
    if (!typeValid) {
      errors.push(`${where}: поле "type" должно быть одним из: ${MARKER_TYPES.join(', ')}.`);
    }
    const isPortal = typeValid && marker.type === 'portal';
    if (isPortal) totals.portals += 1;

    // coords = [y, x]
    if (
      !Array.isArray(marker.coords) ||
      marker.coords.length !== 2 ||
      !marker.coords.every(isFiniteNumber)
    ) {
      errors.push(`${where}: поле "coords" должно быть массивом из двух чисел [y, x].`);
    } else if (boundsAvailable) {
      const [y, x] = marker.coords;
      if (y < 0 || y > height || x < 0 || x > width) {
        errors.push(
          `${where}: координаты [${y}, ${x}] выходят за границы изображения ${width}×${height} (допустимо: 0 ≤ y ≤ ${height}, 0 ≤ x ≤ ${width}).`,
        );
      }
    }

    // targetMapId: необязателен для портала, запрещён для poi.
    const hasTargetField = Object.hasOwn(marker, 'targetMapId');
    if (hasTargetField) {
      const target = marker.targetMapId;
      if (!isNonEmptyString(target)) {
        errors.push(`${where}: поле "targetMapId" должно быть непустой строкой.`);
      } else {
        if (typeValid && marker.type === 'poi') {
          errors.push(`${where}: для метки с type "poi" поле "targetMapId" запрещено.`);
        }
        if (mapId !== null && target === mapId) {
          errors.push(`${where}: targetMapId не может указывать на ту же карту "${mapId}".`);
        }
        targetRefs.push({ campaignId, sourceMapId: mapId, target, where, isPortal });
      }
    } else if (isPortal) {
      warnings.push(
        `${where}: портал без targetMapId — переход пока недоступен (закрытое направление).`,
      );
      totals.pending += 1;
    }
  });
}

// ---------------------------------------------------------------------------
// Проверка иерархии карт: корень, parentId, уровни, циклы.
// ---------------------------------------------------------------------------

function validateHierarchy(campaignLabel, startMapId, mapIndex) {
  const ids = [...mapIndex.keys()];
  const roots = ids.filter((id) => mapIndex.get(id).raw.parentId === null);

  if (roots.length !== 1) {
    const found = roots.length > 0 ? ` (${roots.join(', ')})` : '';
    errors.push(
      `${campaignLabel}: должна быть ровно одна корневая карта с parentId: null, найдено ${roots.length}${found}.`,
    );
  }

  const rootId = roots.length === 1 ? roots[0] : null;
  if (startMapId !== null) {
    if (!mapIndex.has(startMapId)) {
      errors.push(`${campaignLabel}: startMapId "${startMapId}" не существует.`);
    } else if (rootId !== null && startMapId !== rootId) {
      errors.push(
        `${campaignLabel}: startMapId "${startMapId}" должен совпадать с корневой картой "${rootId}".`,
      );
    }
  }

  for (const id of ids) {
    const { raw, where } = mapIndex.get(id);
    const levelValid = MAP_LEVELS.includes(raw.level);
    const parentId = raw.parentId;

    if (parentId === null) {
      if (levelValid && raw.level !== 'world') {
        errors.push(`${where}: корневая карта (parentId: null) должна иметь level "world".`);
      }
      continue;
    }
    if (!isNonEmptyString(parentId)) continue; // ошибка типа уже добавлена при проверке полей

    if (parentId === id) {
      errors.push(`${where}: parentId не может ссылаться на саму карту.`);
      continue;
    }
    const parent = mapIndex.get(parentId);
    if (!parent) {
      errors.push(`${where}: parentId "${parentId}" не существует.`);
      continue;
    }
    if (levelValid && MAP_LEVELS.includes(parent.raw.level)) {
      if (LEVEL_RANK[parent.raw.level] > LEVEL_RANK[raw.level]) {
        errors.push(
          `${where}: уровень родителя "${parent.raw.level}" глубже уровня карты "${raw.level}" (${parentId} → ${id}).`,
        );
      }
    }
    if (levelValid && raw.level === 'world') {
      errors.push(`${where}: карта уровня "world" не может иметь parentId.`);
    }
  }

  // Поиск циклов в parentId (DFS с цветами: 0 — не посещён, 1 — в стеке, 2 — завершён).
  const state = new Map();

  function visit(id, trail) {
    const status = state.get(id) ?? 0;
    if (status === 1) {
      const start = trail.indexOf(id);
      const cycle = [...trail.slice(start), id].join(' → ');
      errors.push(`${campaignLabel}: цикл в иерархии parentId: ${cycle}.`);
      return;
    }
    if (status === 2) return;

    state.set(id, 1);
    const parentId = mapIndex.get(id).raw.parentId;
    if (isNonEmptyString(parentId) && parentId !== id && mapIndex.has(parentId)) {
      visit(parentId, [...trail, id]);
    }
    state.set(id, 2);
  }

  for (const id of ids) visit(id, []);

  // Цепочка завершается корнем: при единственном корне, отсутствии циклов и
  // существующих parentId любая карта неизбежно достигает его, поэтому
  // дополнительная проверка достижимости не нужна.
}

// ---------------------------------------------------------------------------
// Проверка campaign.json.
// ---------------------------------------------------------------------------

function validateCampaign(entryId) {
  const errorsBefore = errors.length;
  const campaignDir = join(CAMPAIGNS_DIR, entryId);
  const campaignFile = join(campaignDir, 'campaign.json');
  const campaignLabel = `public/campaigns/${entryId}/campaign.json`;

  if (!isDirectory(campaignDir)) {
    errors.push(`public/campaigns/${entryId}: папка кампании не найдена.`);
    return;
  }

  const read = readJsonFile(campaignFile, campaignLabel);
  if (!read.ok) return;
  const campaign = read.value;

  if (!isPlainObject(campaign)) {
    errors.push(`${campaignLabel}: корневое значение должно быть объектом.`);
    return;
  }

  checkUnknownKeys(campaign, CAMPAIGN_KEYS, campaignLabel);
  if (campaign.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`${campaignLabel}: schemaVersion должно быть равно ${SCHEMA_VERSION}.`);
  }
  if (!Object.hasOwn(campaign, 'id')) {
    errors.push(`${campaignLabel}: отсутствует обязательное поле "id".`);
  } else if (campaign.id !== entryId) {
    errors.push(`${campaignLabel}: id "${campaign.id}" не совпадает с id "${entryId}" в реестре.`);
  }
  checkStringField(campaign, 'name', campaignLabel);
  checkStringField(campaign, 'description', campaignLabel);
  const startMapId = checkStringField(campaign, 'startMapId', campaignLabel)
    ? campaign.startMapId
    : null;

  if (!Array.isArray(campaign.maps)) {
    errors.push(`${campaignLabel}: поле "maps" должно быть массивом.`);
    return;
  }
  if (campaign.maps.length === 0) {
    errors.push(`${campaignLabel}: массив maps не должен быть пустым.`);
    return;
  }

  /** @type {Map<string, { raw: any, where: string, mapId: string }>} */
  const mapIndex = new Map();
  const seenMarkerIds = new Set();
  const targetRefs = [];
  const totals = { markers: 0, portals: 0, pending: 0, hidden: 0 };

  campaign.maps.forEach((raw, index) => {
    if (!isPlainObject(raw)) {
      errors.push(`${campaignLabel} → maps[${index}]: карта должна быть объектом.`);
      return;
    }

    const rawId = isNonEmptyString(raw.id) ? raw.id : null;
    const where = rawId
      ? `${campaignLabel} → карта "${rawId}"`
      : `${campaignLabel} → maps[${index}]`;

    checkUnknownKeys(raw, MAP_KEYS, where);
    const mapId = checkSlugField(raw, 'id', where);
    checkStringField(raw, 'name', where);

    const levelValid =
      Object.hasOwn(raw, 'level') && MAP_LEVELS.includes(raw.level);
    if (!levelValid) {
      errors.push(`${where}: поле "level" должно быть одним из: ${MAP_LEVELS.join(', ')}.`);
    }

    if (!Object.hasOwn(raw, 'parentId')) {
      errors.push(`${where}: отсутствует обязательное поле "parentId".`);
    } else if (raw.parentId !== null) {
      if (!isNonEmptyString(raw.parentId)) {
        errors.push(`${where}: поле "parentId" должно быть null или непустой строкой.`);
      } else if (!ID_PATTERN.test(raw.parentId)) {
        errors.push(`${where}: parentId "${raw.parentId}" должен быть slug-идентификатором.`);
      }
    }

    const imageValid = checkStringField(raw, 'image', where);
    const widthValid = isPositiveInteger(raw.width);
    const heightValid = isPositiveInteger(raw.height);
    if (!widthValid) {
      errors.push(`${where}: поле "width" должно быть положительным целым числом.`);
    }
    if (!heightValid) {
      errors.push(`${where}: поле "height" должно быть положительным целым числом.`);
    }

    if (imageValid) checkImage(raw, campaignDir, where);

    if (mapId !== null) {
      if (mapIndex.has(mapId)) {
        errors.push(`${where}: дублирующийся id карты "${mapId}".`);
      } else {
        mapIndex.set(mapId, { raw, where, mapId });
      }
    }

    if (!Object.hasOwn(raw, 'markers') || !Array.isArray(raw.markers)) {
      errors.push(`${where}: поле "markers" должно быть массивом.`);
      return;
    }

    const boundsAvailable = widthValid && heightValid;
    validateMarkers(raw.markers, {
      campaignId: entryId,
      campaignDir,
      mapId,
      mapWhere: where,
      width: raw.width,
      height: raw.height,
      boundsAvailable,
      seenMarkerIds,
      totals,
      targetRefs,
    });
  });

  // targetMapId проверяем после сбора всех карт: цель может быть объявлена ниже по файлу.
  let activePortals = 0;
  for (const ref of targetRefs) {
    if (!mapIndex.has(ref.target)) {
      errors.push(`${ref.where}: targetMapId "${ref.target}" не существует в кампании.`);
    } else if (ref.isPortal && ref.sourceMapId !== null && ref.target !== ref.sourceMapId) {
      activePortals += 1;
    }
  }

  validateHierarchy(campaignLabel, startMapId, mapIndex);

  const status = errors.length === errorsBefore ? 'OK' : 'FAIL';
  summaries.push(
    `[${status}] ${entryId}: карт=${campaign.maps.length}, меток=${totals.markers}, порталов=${totals.portals} (активных=${activePortals}, без цели=${totals.pending}), скрытых=${totals.hidden}`,
  );
}

// ---------------------------------------------------------------------------
// Проверка реестра и запуск.
// ---------------------------------------------------------------------------

function validateRegistry() {
  const read = readJsonFile(INDEX_FILE, INDEX_LABEL);
  if (!read.ok) return;
  const index = read.value;

  if (!isPlainObject(index)) {
    errors.push(`${INDEX_LABEL}: корневое значение должно быть объектом.`);
    return;
  }

  checkUnknownKeys(index, INDEX_KEYS, INDEX_LABEL);
  if (index.schemaVersion !== SCHEMA_VERSION) {
    errors.push(`${INDEX_LABEL}: schemaVersion должно быть равно ${SCHEMA_VERSION}.`);
  }
  const defaultIdValid = checkStringField(index, 'defaultCampaignId', INDEX_LABEL);

  if (!Array.isArray(index.campaigns)) {
    errors.push(`${INDEX_LABEL}: поле "campaigns" должно быть массивом.`);
    return;
  }
  if (index.campaigns.length === 0) {
    errors.push(`${INDEX_LABEL}: реестр не содержит ни одного кампейна.`);
  }

  const seenIds = new Set();
  const entries = [];

  index.campaigns.forEach((entry, indexInArray) => {
    const where = `${INDEX_LABEL} → campaigns[${indexInArray}]`;
    if (!isPlainObject(entry)) {
      errors.push(`${where}: запись кампейна должна быть объектом.`);
      return;
    }
    checkUnknownKeys(entry, ENTRY_KEYS, where);

    let idValid = Object.hasOwn(entry, 'id');
    if (!idValid) {
      errors.push(`${where}: отсутствует обязательное поле "id".`);
    } else if (!isNonEmptyString(entry.id)) {
      errors.push(`${where}: поле "id" должно быть непустой строкой.`);
      idValid = false;
    } else if (!ID_PATTERN.test(entry.id)) {
      errors.push(
        `${where}: id "${entry.id}" должен быть slug из строчных латинских букв, цифр, "_" или "-".`,
      );
      idValid = false;
    }

    checkStringField(entry, 'name', where);
    checkStringField(entry, 'description', where);

    if (idValid) {
      if (seenIds.has(entry.id)) {
        errors.push(`${where}: дублирующийся id кампейна "${entry.id}".`);
        return;
      }
      seenIds.add(entry.id);
      entries.push(entry.id);
    }
  });

  if (
    defaultIdValid &&
    isNonEmptyString(index.defaultCampaignId) &&
    !seenIds.has(index.defaultCampaignId)
  ) {
    errors.push(
      `${INDEX_LABEL}: defaultCampaignId "${index.defaultCampaignId}" отсутствует среди campaigns.`,
    );
  }

  for (const id of entries) {
    validateCampaign(id);
  }
}

validateRegistry();

for (const line of summaries) console.log(line);
for (const line of errors) console.log(`[ERROR] ${line}`);
for (const line of warnings) console.log(`[WARN] ${line}`);
if (errors.length > 0 || warnings.length > 0) console.log('');
console.log(`Итог: ошибок=${errors.length}, предупреждений=${warnings.length}`);

if (errors.length > 0) process.exitCode = 1;
