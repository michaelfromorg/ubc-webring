import type { Website } from "./websites";

export type Point = { x: number; y: number };
export type Orientation = "landscape" | "portrait";
export type PlacedSite = { site: Website; point: Point; hub: Point };
export type YearGroup = { year: string; hub: Point; sites: PlacedSite[] };
export type NetworkLayout = {
  groups: YearGroup[];
  width: number;
  height: number;
};

// Geometry in canvas pixels. Labels are up to 150px wide and ~12px tall (see
// .graph-node), so sites are spread by vertical position rather than angle:
// two labels can share a row only if they are on opposite sides of the hub.
const HUB_GAP_X = 230;
const ROW_GAP_Y = 260;
// Portrait packs hubs as tightly as their sites allow, plus this gap.
const COLUMN_GAP_Y = 70;
const HUB_HALF_HEIGHT = 15;
const ARC_RX = 130;
const ARC_RY = 95;
const MIN_ROW_SPACING = 28;
const MARGIN_X = 100;
const MARGIN_Y = 40;

// Alternates a hub's sites between its right and left side. Each side is a
// column of evenly spaced rows bent into an arc around the hub, so labels
// never stack on top of each other and edges fan out instead of crossing.
// Stays overlap-free up to 12 sites per year (6 per side).
function siteOffset(index: number, total: number): Point {
  const side = index % 2 === 0 ? 1 : -1;
  const sideCount = side === 1 ? Math.ceil(total / 2) : Math.floor(total / 2);
  const row = Math.floor(index / 2);
  const spacing = Math.max(MIN_ROW_SPACING, (2 * ARC_RY) / sideCount);
  const y = (row - (sideCount - 1) / 2) * spacing;
  const halfHeight = ((sideCount + 1) / 2) * spacing;

  return { x: side * ARC_RX * Math.sqrt(1 - (y / halfHeight) ** 2), y };
}

/**
 * Places one hub per graduation year (newest first) with its sites around
 * it, and returns the canvas size that contains everything. Landscape zigzags
 * hubs across two rows; portrait stacks them in one column for phones.
 */
export function layoutNetwork(
  sites: Website[],
  orientation: Orientation,
): NetworkLayout {
  const sitesByYear = new Map<string, Website[]>();
  for (const site of sites) {
    sitesByYear.set(site.year, [...(sitesByYear.get(site.year) ?? []), site]);
  }

  const years = [...sitesByYear.keys()].sort((a, b) => Number(b) - Number(a));

  let columnY = 0;
  let previousHalfHeight = 0;

  const raw = years.map((year, index) => {
    const yearSites = sitesByYear.get(year)!;
    const offsets = yearSites.map((_, i) => siteOffset(i, yearSites.length));
    const halfHeight = Math.max(
      HUB_HALF_HEIGHT,
      ...offsets.map((offset) => Math.abs(offset.y)),
    );

    if (index > 0) columnY += previousHalfHeight + COLUMN_GAP_Y + halfHeight;
    previousHalfHeight = halfHeight;

    const hub =
      orientation === "portrait"
        ? { x: 0, y: columnY }
        : { x: index * HUB_GAP_X, y: index % 2 === 0 ? 0 : ROW_GAP_Y };

    return {
      year,
      hub,
      points: yearSites.map((site, i) => ({
        site,
        point: { x: hub.x + offsets[i].x, y: hub.y + offsets[i].y },
      })),
    };
  });

  const all = raw.flatMap((group) => [
    group.hub,
    ...group.points.map((p) => p.point),
  ]);
  const minX = Math.min(...all.map((p) => p.x), 0);
  const minY = Math.min(...all.map((p) => p.y), 0);
  const maxX = Math.max(...all.map((p) => p.x), 0);
  const maxY = Math.max(...all.map((p) => p.y), 0);
  const shift = (p: Point) => ({
    x: p.x - minX + MARGIN_X,
    y: p.y - minY + MARGIN_Y,
  });

  return {
    width: Math.round(maxX - minX + MARGIN_X * 2),
    height: Math.round(maxY - minY + MARGIN_Y * 2),
    groups: raw.map((group) => {
      const hub = shift(group.hub);
      return {
        year: group.year,
        hub,
        sites: group.points.map(({ site, point }) => ({
          site,
          hub,
          point: shift(point),
        })),
      };
    }),
  };
}

/**
 * The view that shows the whole canvas centred in the viewport, without
 * zooming in past 100%. If showing everything would shrink labels below
 * `minScale`, it fits the width instead and starts at the top, leaving the
 * rest of a tall portrait column to be panned to.
 */
export function fitView(
  viewport: { width: number; height: number },
  layout: { width: number; height: number },
  minScale: number,
) {
  const widthScale = viewport.width / layout.width;
  const wholeScale = Math.min(1, widthScale, viewport.height / layout.height);
  const scale =
    wholeScale >= minScale ? wholeScale : Math.min(1, Math.max(minScale, widthScale));
  const scaledHeight = layout.height * scale;

  return {
    scale,
    x: (viewport.width - layout.width * scale) / 2,
    y: scaledHeight > viewport.height ? 0 : (viewport.height - scaledHeight) / 2,
  };
}

// Keeps focused sites clear of the header, counters and toolbars.
const FOCUS_PADDING = 80;

/**
 * Like fitView, but if any of `focus` (the sites matching a search) would be
 * off-screen or under the overlays, pans at the same scale to centre them.
 * Without this, a search on a phone could match only sites below the fold
 * and look like it found nothing.
 */
export function focusView(
  viewport: { width: number; height: number },
  layout: { width: number; height: number },
  focus: Point[],
  minScale: number,
) {
  const fitted = fitView(viewport, layout, minScale);
  const { scale } = fitted;
  const onScreen = (p: Point) => {
    const x = fitted.x + p.x * scale;
    const y = fitted.y + p.y * scale;
    return (
      x >= FOCUS_PADDING &&
      x <= viewport.width - FOCUS_PADDING &&
      y >= FOCUS_PADDING &&
      y <= viewport.height - FOCUS_PADDING
    );
  };

  if (focus.length === 0 || focus.every(onScreen)) return fitted;

  const xs = focus.map((p) => p.x);
  const ys = focus.map((p) => p.y);
  const minY = Math.min(...ys);
  const maxY = Math.max(...ys);
  const centerX = (Math.min(...xs) + Math.max(...xs)) / 2;
  const tooTall = (maxY - minY) * scale > viewport.height - FOCUS_PADDING * 2;

  return {
    scale,
    x: viewport.width / 2 - centerX * scale,
    y: tooTall
      ? FOCUS_PADDING - minY * scale
      : viewport.height / 2 - ((minY + maxY) / 2) * scale,
  };
}
