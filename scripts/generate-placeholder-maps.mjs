import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CAMPAIGNS_DIR = join(ROOT_DIR, 'public', 'campaigns');

const WIDTH = 1600;
const HEIGHT = 1000;
const COLORS = {
  paper: '#f3ead7',
  ink: '#3a2c20',
  muted: '#6b5843',
  gridMinor: '#cdbfa8',
  gridMajor: '#ad9a7e',
  border: '#6d5a43',
  portal: '#7a2e2e',
  portalPending: '#7a6a55',
  poi: '#2f5d50',
};

const LEVEL_LABELS = {
  world: 'Мир',
  region: 'Страна / регион',
  city: 'Город',
  dungeon: 'Подземелье',
};

function escapeXml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&apos;');
}

function num(value) {
  return String(Math.round(value * 10) / 10);
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function buildGrid() {
  const parts = [];

  for (let x = 0; x <= WIDTH; x += 100) {
    const major = x % 200 === 0;
    parts.push(
      `<line x1="${x}" y1="96" x2="${x}" y2="${HEIGHT}" stroke="${major ? COLORS.gridMajor : COLORS.gridMinor}" stroke-width="${major ? 1.6 : 1}" opacity="${major ? 0.85 : 0.6}"/>`,
    );
  }
  for (let y = 100; y <= HEIGHT; y += 100) {
    const major = y % 200 === 0;
    parts.push(
      `<line x1="0" y1="${y}" x2="${WIDTH}" y2="${y}" stroke="${major ? COLORS.gridMajor : COLORS.gridMinor}" stroke-width="${major ? 1.6 : 1}" opacity="${major ? 0.85 : 0.6}"/>`,
    );
  }

  const labels = [];
  for (let x = 0; x <= WIDTH; x += 200) {
    const anchor = x < 60 ? 'start' : x > WIDTH - 60 ? 'end' : 'middle';
    const tx = x < 60 ? 34 : x > WIDTH - 60 ? WIDTH - 34 : x;
    labels.push(
      `<text x="${tx}" y="116" text-anchor="${anchor}" font-size="14" fill="${COLORS.muted}" paint-order="stroke" stroke="${COLORS.paper}" stroke-width="5" stroke-linejoin="round">${x}</text>`,
    );
  }
  // Подписи Y: 0...800; отметка 1000 не выводится, чтобы не пересекаться с легендой и рамкой.
  for (let y = 200; y <= 800; y += 200) {
    labels.push(
      `<text x="34" y="${y + 5}" text-anchor="start" font-size="14" fill="${COLORS.muted}" paint-order="stroke" stroke="${COLORS.paper}" stroke-width="5" stroke-linejoin="round">${y}</text>`,
    );
  }

  return `${parts.join('\n      ')}\n      ${labels.join('\n      ')}`;
}

function buildMarker(marker) {
  if (marker.hidden === true) return '';

  const x = num(marker.coords[1]);
  const y = num(marker.coords[0]);
  const name = escapeXml(marker.name);
  const isPortal = marker.type === 'portal';
  const isActivePortal = isPortal && typeof marker.targetMapId === 'string';

  const icon = isPortal
    ? `<circle cx="${x}" cy="${y}" r="31" fill="none" stroke="${isActivePortal ? COLORS.portal : COLORS.portalPending}" stroke-width="3" stroke-dasharray="${isActivePortal ? 'none' : '5 5'}"/>
      <circle cx="${x}" cy="${y}" r="20" fill="none" stroke="${isActivePortal ? COLORS.portal : COLORS.portalPending}" stroke-width="${isActivePortal ? 5 : 3}"/>
      <circle cx="${x}" cy="${y}" r="5" fill="${isActivePortal ? COLORS.portal : COLORS.portalPending}"/>`
    : `<circle cx="${x}" cy="${y}" r="15" fill="${COLORS.poi}" stroke="${COLORS.paper}" stroke-width="3"/>
      <circle cx="${x}" cy="${y}" r="4" fill="${COLORS.paper}"/>`;

  // Приблизительная ширина плашки: этого достаточно для заглушки без DOM/Canvas.
  const labelWidth = clamp(Math.ceil(marker.name.length * 10.6) + 34, 150, 360);
  const placeLeft = marker.coords[1] > 1050 || marker.coords[1] + 48 + labelWidth > WIDTH - 26;
  const rectX = clamp(placeLeft ? marker.coords[1] - 48 - labelWidth : marker.coords[1] + 48, 28, WIDTH - 28 - labelWidth);
  const rectY = clamp(marker.coords[0] - 23, 108, HEIGHT - 23 - 78);
  const textX = rectX + labelWidth / 2;

  return `<g data-marker-id="${escapeXml(marker.id)}" data-marker-type="${escapeXml(marker.type)}">
      ${icon}
      <rect x="${num(rectX)}" y="${num(rectY)}" width="${labelWidth}" height="46" rx="9" fill="#fffaf0" fill-opacity="0.94" stroke="#b7a58b" stroke-width="1.5"/>
      <text x="${num(textX)}" y="${num(rectY + 30)}" text-anchor="middle" font-size="20" font-weight="bold" fill="${COLORS.ink}">${name}</text>
    </g>`;
}

export function buildSvg(map) {
  const title = escapeXml(map.name);
  const subtitle = escapeXml(`${LEVEL_LABELS[map.level] ?? map.level} · ${map.id} · ${map.width}×${map.height}`);
  const visibleMarkers = Array.isArray(map.markers) ? map.markers.filter((marker) => marker.hidden !== true) : [];
  const hiddenCount = Array.isArray(map.markers) ? map.markers.length - visibleMarkers.length : 0;

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${WIDTH}" height="${HEIGHT}" viewBox="0 0 ${WIDTH} ${HEIGHT}" font-family="Georgia, 'Times New Roman', serif">
  <title>${title} — заглушка карты</title>
  <rect width="${WIDTH}" height="${HEIGHT}" fill="${COLORS.paper}"/>

  <g id="grid">
      ${buildGrid()}
  </g>

  <!-- Шапка карты -->
  <rect x="0" y="0" width="${WIDTH}" height="96" fill="${COLORS.paper}" fill-opacity="0.95"/>
  <line x1="0" y1="96" x2="${WIDTH}" y2="96" stroke="${COLORS.gridMajor}" stroke-width="1.5"/>
  <text x="800" y="49" text-anchor="middle" font-size="34" font-weight="bold" fill="${COLORS.ink}" letter-spacing="1.5">${title}</text>
  <text x="800" y="78" text-anchor="middle" font-size="17" fill="${COLORS.muted}">${subtitle}</text>

  <!-- Рамка -->
  <rect x="14" y="14" width="${WIDTH - 28}" height="${HEIGHT - 28}" fill="none" stroke="${COLORS.border}" stroke-width="3"/>
  <rect x="23" y="23" width="${WIDTH - 46}" height="${HEIGHT - 46}" fill="none" stroke="${COLORS.border}" stroke-width="1" opacity="0.55"/>

  <!-- Компас -->
  <g id="compass" transform="translate(1488 158)">
    <circle r="46" fill="${COLORS.paper}" stroke="${COLORS.border}" stroke-width="2"/>
    <circle r="38" fill="none" stroke="${COLORS.border}" stroke-width="1" opacity="0.6"/>
    <path d="M 0,-36 L 9,-9 L 36,0 L 9,9 L 0,36 L -9,9 L -36,0 L -9,-9 Z" fill="${COLORS.portal}" opacity="0.82"/>
    <path d="M 0,-36 L 0,36 M -36,0 L 36,0" fill="none" stroke="${COLORS.ink}" stroke-width="1.5"/>
    <circle r="5" fill="${COLORS.paper}" stroke="${COLORS.ink}" stroke-width="1.5"/>
    <text x="0" y="-55" text-anchor="middle" font-size="16" font-weight="bold" fill="${COLORS.ink}">N</text>
  </g>

  <!-- Видимые метки (скрытые метки не попадают на заглушку) -->
  <g id="markers">
    ${visibleMarkers.map((marker) => buildMarker(marker)).filter(Boolean).join('\n    ')}
  </g>

  <!-- Легенда -->
  <g id="legend" transform="translate(34 932)">
    <rect width="680" height="40" rx="8" fill="#fffaf0" fill-opacity="0.94" stroke="#b7a58b" stroke-width="1.5"/>
    <circle cx="24" cy="20" r="8" fill="none" stroke="${COLORS.portal}" stroke-width="2.5"/>
    <text x="40" y="25" font-size="14" fill="${COLORS.ink}">портал</text>
    <circle cx="122" cy="20" r="6" fill="none" stroke="${COLORS.portalPending}" stroke-width="2" stroke-dasharray="3 3"/>
    <text x="136" y="25" font-size="14" fill="${COLORS.ink}">без цели</text>
    <circle cx="218" cy="20" r="6" fill="${COLORS.poi}"/>
    <text x="232" y="25" font-size="14" fill="${COLORS.ink}">точка</text>
    <text x="292" y="25" font-size="14" fill="${COLORS.muted}">Сетка: 100 px · [y, x] · 1600×1000${hiddenCount > 0 ? ` · скрыто: ${hiddenCount}` : ''}</text>
  </g>
</svg>
`;
}

function main() {
  const campaignId = process.argv[2] ?? 'demo-campaign';
  const campaignDir = resolve(CAMPAIGNS_DIR, campaignId);
  const campaignFile = join(campaignDir, 'campaign.json');

  if (!existsSync(campaignFile)) {
    console.error(`Не найден файл кампании: ${relative(ROOT_DIR, campaignFile)}`);
    process.exitCode = 1;
    return;
  }

  const campaign = JSON.parse(readFileSync(campaignFile, 'utf8').replace(/^\uFEFF/, ''));
  if (!Array.isArray(campaign.maps)) {
    console.error('В campaign.json отсутствует массив maps.');
    process.exitCode = 1;
    return;
  }

  for (const map of campaign.maps) {
    const outputPath = resolve(campaignDir, map.image);
    const relToCampaign = relative(campaignDir, outputPath);
    if (relToCampaign.startsWith('..') || isAbsolute(relToCampaign)) {
      console.error(`Пропущен небезопасный путь image у карты ${map.id}: ${map.image}`);
      process.exitCode = 1;
      continue;
    }
    mkdirSync(dirname(outputPath), { recursive: true });
    writeFileSync(outputPath, buildSvg(map), 'utf8');
    console.log(`сгенерировано: ${relative(ROOT_DIR, outputPath)}`);
  }
}

main();
