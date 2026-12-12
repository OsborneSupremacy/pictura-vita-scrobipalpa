import { buildAxis } from './axis';
import { clamp, daySpan, type DayNumber } from './dates';
import { Confidentiality } from './types';
import type {
  CategoryBand,
  LayoutCategory,
  LayoutEpisode,
  LayoutInput,
  Rail,
  RailKind,
  ResolvedConfidentiality,
  TimeItem,
  TimelineLayout
} from './types';

/** Fixed drawn width of an incident callout. */
export const CALLOUT_WIDTH_PX = 100;

/**
 * An era narrower than this cannot hold a readable label, so it also gets a callout
 * above or below the band pointing at it.
 */
export const SUPPLEMENT_THRESHOLD_PX = 100;

/** An era at or below this width is drawn as a bare stripe with no text at all. */
export const SLIVER_THRESHOLD_PX = 30;

/**
 * An era narrower than this has no room for a thumbnail beside its label.
 *
 * The same 100px boundary as the callout rule, and the rule v1 used
 * (`docs/original-version-spec.md:207`). It belongs here rather than in the components
 * because rendered width is zoom-dependent: an episode crosses the threshold as the window
 * narrows, and this module is the only thing that knows how wide the box came out.
 */
export const THUMBNAIL_MIN_WIDTH_PX = 100;

/** Number of category colours defined in the stylesheet. */
export const PALETTE_SIZE = 7;

interface Scale {
  floor: DayNumber;
  ceiling: DayNumber;
  pxPerDay: number;
  /** Day-span equivalent of `CALLOUT_WIDTH_PX`, at least 1. */
  calloutDays: number;
  /** Image names known to exist; empty when the caller did not say. */
  availableImageNames: ReadonlySet<string>;
}

/**
 * The thumbnail an item should draw, or null.
 *
 * Availability is checked here rather than at render time so a name that points at nothing
 * is indistinguishable from no name at all by the time anything is drawn.
 */
function thumbnailFor(episode: LayoutEpisode, width: number, scale: Scale): string | null {
  if (!episode.imageName) return null;
  if (!scale.availableImageNames.has(episode.imageName)) return null;
  return width >= THUMBNAIL_MIN_WIDTH_PX ? episode.imageName : null;
}

const emptyLayout = (
  floor: DayNumber,
  ceiling: DayNumber,
  totalWidth: number
): TimelineLayout => ({
  floor,
  ceiling,
  totalDays: daySpan(floor, ceiling),
  totalWidth,
  axis: [],
  bands: [],
  isEmpty: true
});

/**
 * The level an episode is actually shown at within a given category.
 *
 * An episode set to Inherit takes the category's level, so the *same* episode can be
 * visible in one band and hidden in another. That is why this resolves per
 * (episode, category) pair rather than once per episode.
 */
export function resolveConfidentiality(
  episode: LayoutEpisode,
  category: LayoutCategory
): ResolvedConfidentiality {
  return episode.confidentiality === Confidentiality.Inherit
    ? category.confidentiality
    : (episode.confidentiality as ResolvedConfidentiality);
}

/**
 * Episodes visible at `maxConfidentiality` in at least one of their categories. Used to
 * derive the drawn window, which should reflect what is actually on screen.
 */
export function filterByConfidentiality(
  episodes: LayoutEpisode[],
  categories: LayoutCategory[],
  maxConfidentiality: ResolvedConfidentiality
): LayoutEpisode[] {
  const byId = new Map(categories.map(category => [category.categoryId, category]));

  return episodes.filter(episode =>
    episode.categoryIds.some(categoryId => {
      const category = byId.get(categoryId);
      return category !== undefined
        && resolveConfidentiality(episode, category) <= maxConfidentiality;
    })
  );
}

/** The end a drawn box should use: indefinite episodes run to the window's edge. */
function effectiveEnd(episode: LayoutEpisode, ceiling: DayNumber): DayNumber {
  return episode.indefinite ? ceiling : episode.end;
}

function isVisible(episode: LayoutEpisode, scale: Scale): boolean {
  if (episode.kind === 'incident') {
    return episode.start >= scale.floor && episode.start <= scale.ceiling;
  }
  return episode.start <= scale.ceiling && effectiveEnd(episode, scale.ceiling) >= scale.floor;
}

/** Matches the original's ordering, which the greedy rail packing depends on. */
function compareEpisodes(a: LayoutEpisode, b: LayoutEpisode): number {
  return (
    a.start - b.start ||
    a.end - b.end ||
    a.title.localeCompare(b.title) ||
    a.episodeId.localeCompare(b.episodeId)
  );
}

function buildEraItem(episode: LayoutEpisode, scale: Scale): TimeItem {
  const rawEnd = effectiveEnd(episode, scale.ceiling);
  const start = clamp(episode.start, scale.floor, scale.ceiling);
  const end = clamp(rawEnd, scale.floor, scale.ceiling);
  const width = daySpan(start, end) * scale.pxPerDay;

  return {
    key: `era-${episode.episodeId}`,
    kind: 'era',
    episodeId: episode.episodeId,
    title: episode.title,
    subtitle: episode.subtitle,
    anchor: null,
    anchorOffset: 0,
    start,
    end,
    width,
    fromPast: episode.start < scale.floor,
    intoFuture: episode.indefinite || episode.end > scale.ceiling,
    sliver: width <= SLIVER_THRESHOLD_PX,
    onFloor: false,
    onCeiling: false,
    supplementOf: null,
    targetRailIndex: null,
    reference: false,
    imageName: thumbnailFor(episode, width, scale)
  };
}

/**
 * Builds the fixed-width box for a moment in time, centred on `anchor` and nudged inside
 * the window when it would overhang either edge.
 */
function buildIncidentItem(
  key: string,
  episode: LayoutEpisode,
  anchor: DayNumber,
  scale: Scale,
  supplementOf: string | null,
  targetRailIndex: number | null
): TimeItem {
  const half = Math.floor(scale.calloutDays / 2);

  let start = anchor - half;
  let end = start + scale.calloutDays - 1;

  let onCeiling = false;
  let onFloor = false;

  if (end > scale.ceiling) {
    onCeiling = true;
    end = scale.ceiling;
    start = end - scale.calloutDays + 1;
  }

  if (start < scale.floor) {
    onFloor = true;
    start = scale.floor;
    end = Math.min(scale.ceiling, start + scale.calloutDays - 1);
  }

  const width = daySpan(start, end) * scale.pxPerDay;

  return {
    key,
    kind: 'incident',
    episodeId: episode.episodeId,
    title: episode.title,
    subtitle: episode.subtitle,
    anchor,
    anchorOffset: Math.min(Math.max((anchor - start) * scale.pxPerDay, 0), width),
    start,
    end,
    width,
    fromPast: false,
    intoFuture: false,
    sliver: false,
    onFloor,
    onCeiling,
    supplementOf,
    targetRailIndex,
    reference: false,
    // Measured against the callout's nominal width rather than the width computed above:
    // calloutDays is a rounded day-count, so the box lands a fraction either side of 100px
    // and an image would otherwise blink in and out with the rounding. A supplement gets one
    // too — it is where the narrow era's label went, so it is where the picture belongs.
    imageName: thumbnailFor(episode, CALLOUT_WIDTH_PX, scale)
  };
}

function buildReferenceItem(category: LayoutCategory, scale: Scale): TimeItem {
  return {
    key: `reference-${category.categoryId}`,
    kind: 'era',
    episodeId: null,
    title: category.title,
    subtitle: '',
    anchor: null,
    anchorOffset: 0,
    start: scale.floor,
    end: scale.ceiling,
    width: daySpan(scale.floor, scale.ceiling) * scale.pxPerDay,
    fromPast: true,
    intoFuture: true,
    sliver: false,
    onFloor: false,
    onCeiling: false,
    supplementOf: null,
    targetRailIndex: null,
    reference: true,
    // A reference bar stands in for the category itself; there is no episode behind it.
    imageName: null
  };
}

function placeholder(
  key: string,
  start: DayNumber,
  end: DayNumber,
  scale: Scale
): TimeItem {
  return {
    key,
    kind: 'placeholder',
    episodeId: null,
    title: '',
    subtitle: '',
    anchor: null,
    anchorOffset: 0,
    start,
    end,
    width: daySpan(start, end) * scale.pxPerDay,
    fromPast: false,
    intoFuture: false,
    sliver: false,
    onFloor: false,
    onCeiling: false,
    supplementOf: null,
    targetRailIndex: null,
    reference: false,
    imageName: null
  };
}

/**
 * Greedy first-fit packing: each item goes on the first rail whose last item ends before it
 * begins, otherwise onto a new rail. Gaps are filled with transparent placeholders, because
 * rails are laid out as a flex row of boxes whose widths sum across the window rather than
 * by absolute positioning.
 */
function packRails(
  items: TimeItem[],
  kind: RailKind,
  scale: Scale,
  keyPrefix: string
): Rail[] {
  const rails: { end: DayNumber; items: TimeItem[] }[] = [];

  for (const item of items) {
    let rail = rails.find(candidate => candidate.end < item.start);

    if (!rail) {
      rail = { end: scale.floor - 1, items: [] };
      rails.push(rail);
    }

    if (item.start > rail.end + 1) {
      rail.items.push(
        placeholder(`${keyPrefix}-gap-${rails.indexOf(rail)}-${rail.end + 1}`, rail.end + 1, item.start - 1, scale)
      );
    }

    rail.items.push(item);
    rail.end = item.end;
  }

  return rails.map((rail, index) => ({
    key: `${keyPrefix}-${index}`,
    kind,
    items: rail.items,
    reference: null
  }));
}

/** True when something on the rail is drawn under `date`: a bar, or the rail's underlay. */
function railCovers(rail: Rail, date: DayNumber): boolean {
  return (
    rail.reference !== null ||
    rail.items.some(item => item.kind !== 'placeholder' && item.start <= date && date <= item.end)
  );
}

/**
 * The era rail a connector coming from `direction`'s side should end on: the nearest one
 * with something drawn under `date`. Falls back to the rail it would have reached anyway
 * (the top for a callout above the band, the bottom for one below) when nothing is, which
 * only happens if the band has no reference bar to catch it.
 */
function landingRail(eraRails: Rail[], date: DayNumber, direction: 'down' | 'up'): number | null {
  if (eraRails.length === 0) return null;

  const order = eraRails.map((_, index) => index);
  if (direction === 'up') order.reverse();

  return order.find(index => railCovers(eraRails[index]!, date)) ?? order[0]!;
}

function buildBand(
  category: LayoutCategory,
  episodes: LayoutEpisode[],
  scale: Scale,
  colorIndex: number,
  maxConfidentiality: ResolvedConfidentiality
): CategoryBand {
  const visible = episodes
    .filter(episode => resolveConfidentiality(episode, category) <= maxConfidentiality)
    .filter(episode => isVisible(episode, scale))
    .sort(compareEpisodes);

  const eraItems: TimeItem[] = [];
  const incidentItems: TimeItem[] = [];
  const pendingSupplements: { episode: LayoutEpisode; anchor: DayNumber }[] = [];

  for (const episode of visible) {
    if (episode.kind === 'incident') {
      incidentItems.push(
        buildIncidentItem(`incident-${episode.episodeId}`, episode, episode.start, scale, null, null)
      );
      continue;
    }

    const era = buildEraItem(episode, scale);
    eraItems.push(era);

    // Too narrow to read: point at it with a callout instead of relying on the bar itself.
    if (era.width < SUPPLEMENT_THRESHOLD_PX) {
      const midpoint = era.start + Math.floor(daySpan(era.start, era.end) / 2);
      pendingSupplements.push({ episode, anchor: clamp(midpoint, scale.floor, scale.ceiling) });
    }
  }

  // A category of nothing but incidents still needs a bar for its callouts to point at.
  if (eraItems.length === 0 && incidentItems.length > 0) {
    eraItems.push(buildReferenceItem(category, scale));
  }

  // Eras are packed first so each supplement can record which rail its bar ended up on.
  const packedEras = packRails(eraItems, 'era', scale, `${category.categoryId}-era`);

  // Slivers are bare stripes with no label of their own, so a category made of nothing else
  // reads as marks scattered across empty space. When they all landed on a single rail —
  // which is to say none of them overlap — that rail is laid over the same bar a category of
  // pure incidents gets, and the stripes become marks *on* it. Overlapping slivers are left
  // alone: spread over several rails there is no one rail the bar belongs to.
  const underlay =
    packedEras.length === 1 && eraItems.every(item => item.sliver)
      ? buildReferenceItem(category, scale)
      : null;

  const slivered = underlay
    ? packedEras.map(rail => ({ ...rail, reference: underlay }))
    : packedEras;

  // A callout's connector has to end on a bar. When a band has eras, but nothing on any
  // era rail sits under the date one of its incidents marks, the connector would stop in
  // empty space, so the band gets a reference bar laid under its top rail for those
  // connectors to land on.
  const strays = visible.some(
    episode =>
      episode.kind === 'incident' &&
      !slivered.some(rail => railCovers(rail, clamp(episode.start, scale.floor, scale.ceiling)))
  );

  const eraRails =
    strays && slivered.length > 0 && slivered[0]!.reference === null
      ? slivered.map((rail, index) =>
          index === 0 ? { ...rail, reference: buildReferenceItem(category, scale) } : rail
        )
      : slivered;

  const eraRailByEpisode = new Map<string, number>();
  eraRails.forEach((rail, index) => {
    for (const item of rail.items) {
      if (item.episodeId !== null) eraRailByEpisode.set(item.episodeId, index);
    }
  });

  for (const { episode, anchor } of pendingSupplements) {
    incidentItems.push(
      buildIncidentItem(
        `supplement-${episode.episodeId}`,
        episode,
        anchor,
        scale,
        episode.episodeId,
        eraRailByEpisode.get(episode.episodeId) ?? null
      )
    );
  }

  incidentItems.sort((a, b) => a.start - b.start || a.key.localeCompare(b.key));

  // Incident rails alternate above and below the band, as the original did. A real
  // incident's connector reaches for the nearest era rail, from its own side, that has a bar
  // under its date: crossing a gap to reach a bar beats stopping short in the gap.
  const incidentRails = packRails(
    incidentItems,
    'incident',
    scale,
    `${category.categoryId}-incident`
  ).map((rail, index) => {
    const direction = index % 2 === 0 ? 'down' : 'up';
    return {
      ...rail,
      items: rail.items.map(item =>
        item.kind === 'incident' && item.supplementOf === null && item.anchor !== null
          ? { ...item, targetRailIndex: landingRail(eraRails, item.anchor, direction) }
          : item
      )
    };
  });

  return {
    categoryId: category.categoryId,
    title: category.title,
    description: category.description,
    icon: category.icon,
    color: category.color,
    colorIndex,
    eraRails,
    incidentRailsAbove: incidentRails.filter((_, index) => index % 2 === 0),
    incidentRailsBelow: incidentRails.filter((_, index) => index % 2 === 1)
  };
}

/**
 * Lays out a timeline.
 *
 * Pure: given the same input it returns the same output, with no reliance on the DOM, the
 * clock, or the browser's time zone. `totalWidth` is the only measurement the caller supplies.
 */
export function buildLayout(input: LayoutInput): TimelineLayout {
  const { floor, ceiling, totalWidth } = input;

  if (totalWidth <= 0 || ceiling < floor) return emptyLayout(floor, ceiling, totalWidth);

  const totalDays = daySpan(floor, ceiling);
  const pxPerDay = totalWidth / totalDays;

  const scale: Scale = {
    floor,
    ceiling,
    pxPerDay,
    calloutDays: Math.max(1, Math.round(CALLOUT_WIDTH_PX / pxPerDay)),
    availableImageNames: input.availableImageNames ?? new Set<string>()
  };

  const byCategory = new Map<string, LayoutEpisode[]>();
  for (const category of input.categories) byCategory.set(category.categoryId, []);

  // An episode belongs to every category it names, so it is drawn once per band. The
  // server sends it a single time; the fan-out happens here.
  for (const episode of input.episodes) {
    for (const categoryId of episode.categoryIds) {
      byCategory.get(categoryId)?.push(episode);
    }
  }

  const bands = [...input.categories]
    .filter(
      category =>
        input.visibleCategoryIds === null || input.visibleCategoryIds.has(category.categoryId)
    )
    .sort((a, b) => a.sortOrder - b.sortOrder || a.title.localeCompare(b.title))
    .map((category, index) =>
      buildBand(
        category,
        byCategory.get(category.categoryId) ?? [],
        scale,
        index % PALETTE_SIZE,
        input.maxConfidentiality
      )
    )
    .filter(band => band.eraRails.length > 0 || band.incidentRailsAbove.length > 0);

  return {
    floor,
    ceiling,
    totalDays,
    totalWidth,
    axis: buildAxis(floor, ceiling, totalWidth),
    bands,
    isEmpty: bands.length === 0
  };
}
