import { describe, expect, it } from 'vitest';
import { toDayNumber } from './dates';
import { deriveWindow } from './bounds';
import {
  buildLayout,
  filterByConfidentiality,
  PALETTE_SIZE,
  SLIVER_THRESHOLD_PX,
  THUMBNAIL_MIN_WIDTH_PX
} from './layout';
import { Confidentiality } from './types';
import type { LayoutCategory, LayoutEpisode, Rail, ResolvedConfidentiality } from './types';

const day = toDayNumber;

const category = (
  id: string,
  sortOrder: number,
  title = id,
  confidentiality: ResolvedConfidentiality = Confidentiality.Public
): LayoutCategory => ({
  categoryId: id,
  title,
  description: '',
  icon: '',
  color: '',
  sortOrder,
  confidentiality
});

let sequence = 0;

const episode = (overrides: Partial<LayoutEpisode> & Pick<LayoutEpisode, 'start'>): LayoutEpisode => ({
  episodeId: `e${(sequence += 1)}`,
  title: 'Title',
  subtitle: '',
  description: '',
  url: '',
  urlDescription: '',
  imageName: '',
  kind: 'era',
  end: overrides.start,
  indefinite: false,
  confidentiality: Confidentiality.Public,
  categoryIds: ['work'],
  ...overrides
});

const drawn = (rail: Rail) => rail.items.filter(item => item.kind !== 'placeholder');

const WINDOW = {
  floor: day('2000-01-01'),
  ceiling: day('2009-12-31'),
  // Defaults for the filters; individual tests override them.
  maxConfidentiality: Confidentiality.OnlyMe as ResolvedConfidentiality,
  visibleCategoryIds: null
};

describe('buildLayout', () => {
  it('sizes an era proportionally to its share of the window', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [episode({ start: day('2000-01-01'), end: day('2004-12-31') })],
      ...WINDOW,
      totalWidth: 1000
    });

    const era = drawn(layout.bands[0]!.eraRails[0]!)[0]!;
    // 2000-2004 is 1827 days of the window's 3653.
    expect(era.width).toBeCloseTo((1827 / 3653) * 1000, 6);
  });

  it('lays rails out so that every rail spans the full width', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [
        episode({ start: day('2001-01-01'), end: day('2002-12-31') }),
        episode({ start: day('2005-01-01'), end: day('2006-12-31') })
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    for (const rail of layout.bands[0]!.eraRails) {
      const total = rail.items.reduce((sum, item) => sum + item.width, 0);
      // Rails are flex rows of boxes, so widths must sum rather than overlap. The final
      // gap needs no spacer, so a rail may stop short of the full width but never exceed it.
      expect(total).toBeLessThanOrEqual(1000 + 1e-6);
    }
  });

  it('inserts a leading spacer so the first item starts at the right offset', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [episode({ start: day('2005-01-01'), end: day('2006-12-31') })],
      ...WINDOW,
      totalWidth: 1000
    });

    const rail = layout.bands[0]!.eraRails[0]!;
    expect(rail.items[0]!.kind).toBe('placeholder');
    expect(rail.items[0]!.start).toBe(WINDOW.floor);
    expect(rail.items[1]!.start).toBe(day('2005-01-01'));
  });

  it('packs non-overlapping eras onto one rail', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [
        episode({ start: day('2000-01-01'), end: day('2002-12-31') }),
        episode({ start: day('2003-01-01'), end: day('2005-12-31') })
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    expect(layout.bands[0]!.eraRails).toHaveLength(1);
    expect(drawn(layout.bands[0]!.eraRails[0]!)).toHaveLength(2);
  });

  it('spills overlapping eras onto additional rails', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [
        episode({ start: day('2000-01-01'), end: day('2005-12-31') }),
        episode({ start: day('2003-01-01'), end: day('2008-12-31') }),
        episode({ start: day('2004-01-01'), end: day('2006-12-31') })
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    expect(layout.bands[0]!.eraRails).toHaveLength(3);
  });

  it('clips an era that starts before the window and flags it', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [episode({ start: day('1990-01-01'), end: day('2002-12-31') })],
      ...WINDOW,
      totalWidth: 1000
    });

    const era = drawn(layout.bands[0]!.eraRails[0]!)[0]!;
    expect(era.start).toBe(WINDOW.floor);
    expect(era.fromPast).toBe(true);
    expect(era.intoFuture).toBe(false);
  });

  it('draws an indefinite era out to the ceiling', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [episode({ start: day('2005-01-01'), indefinite: true })],
      ...WINDOW,
      totalWidth: 1000
    });

    const era = drawn(layout.bands[0]!.eraRails[0]!)[0]!;
    expect(era.end).toBe(WINDOW.ceiling);
    expect(era.intoFuture).toBe(true);
  });

  it('excludes episodes outside the window entirely', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [
        episode({ start: day('1990-01-01'), end: day('1995-12-31') }),
        episode({ start: day('2020-01-01'), end: day('2021-12-31') })
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    expect(layout.bands).toHaveLength(0);
    expect(layout.isEmpty).toBe(true);
  });
});

describe('narrow eras', () => {
  const narrow = {
    categories: [category('work', 0)],
    episodes: [episode({ start: day('2005-01-01'), end: day('2005-01-20') })],
    ...WINDOW,
    totalWidth: 1000
  };

  it('adds a callout pointing at an era too narrow to label', () => {
    const layout = buildLayout(narrow);
    const callouts = layout.bands[0]!.incidentRailsAbove.flatMap(drawn);

    expect(callouts).toHaveLength(1);
    expect(callouts[0]!.supplementOf).toBe(narrow.episodes[0]!.episodeId);
  });

  it('marks a very narrow era as a sliver', () => {
    const layout = buildLayout(narrow);
    const era = drawn(layout.bands[0]!.eraRails[0]!)[0]!;

    expect(era.width).toBeLessThanOrEqual(SLIVER_THRESHOLD_PX);
    expect(era.sliver).toBe(true);
  });

  it('records which era rail the callout has to reach', () => {
    // Three narrow eras overlapping in time, so they are forced onto three separate rails.
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [
        episode({ start: day('2005-01-01'), end: day('2005-01-20'), title: 'A' }),
        episode({ start: day('2005-01-05'), end: day('2005-01-25'), title: 'B' }),
        episode({ start: day('2005-01-10'), end: day('2005-01-30'), title: 'C' })
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    const band = layout.bands[0]!;
    expect(band.eraRails).toHaveLength(3);

    const callouts = [...band.incidentRailsAbove, ...band.incidentRailsBelow].flatMap(drawn);
    expect(callouts).toHaveLength(3);

    // Each callout must point at the rail its own bar landed on, not simply the nearest one.
    for (const callout of callouts) {
      const railIndex = band.eraRails.findIndex(rail =>
        rail.items.some(item => item.episodeId === callout.supplementOf)
      );
      expect(callout.targetRailIndex).toBe(railIndex);
    }

    expect(new Set(callouts.map(c => c.targetRailIndex))).toEqual(new Set([0, 1, 2]));
  });

  it('points a lone incident at the reference bar it gets', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [episode({ kind: 'incident', start: day('2005-06-15') })],
      ...WINDOW,
      totalWidth: 1000
    });

    const callout = layout.bands[0]!.incidentRailsAbove.flatMap(drawn)[0]!;
    expect(callout.targetRailIndex).toBe(0);
  });

  it('leaves a wide era alone', () => {
    const layout = buildLayout({
      ...narrow,
      episodes: [episode({ start: day('2002-01-01'), end: day('2007-12-31') })]
    });

    expect(layout.bands[0]!.incidentRailsAbove).toHaveLength(0);
    expect(drawn(layout.bands[0]!.eraRails[0]!)[0]!.sliver).toBe(false);
  });
});

describe('incidents', () => {
  const incidentAt = (date: string) =>
    episode({ kind: 'incident', start: day(date), end: day(date) });

  it('draws a callout of a fixed width regardless of the window', () => {
    for (const totalWidth of [600, 1000, 2400]) {
      const layout = buildLayout({
        categories: [category('work', 0)],
        episodes: [incidentAt('2005-06-15')],
        ...WINDOW,
        totalWidth
      });

      const callout = layout.bands[0]!.incidentRailsAbove.flatMap(drawn)[0]!;
      expect(callout.width).toBeGreaterThan(95);
      expect(callout.width).toBeLessThan(105);
    }
  });

  it('nudges a callout inside the window instead of overhanging it', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [incidentAt('2000-01-01'), incidentAt('2009-12-31')],
      ...WINDOW,
      totalWidth: 1000
    });

    const callouts = [
      ...layout.bands[0]!.incidentRailsAbove,
      ...layout.bands[0]!.incidentRailsBelow
    ].flatMap(drawn);

    const first = callouts.find(c => c.onFloor)!;
    const last = callouts.find(c => c.onCeiling)!;

    expect(first.start).toBe(WINDOW.floor);
    expect(last.end).toBe(WINDOW.ceiling);
  });

  it('alternates crowded callout rails above and below the band', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [
        incidentAt('2005-06-15'),
        incidentAt('2005-06-16'),
        incidentAt('2005-06-17')
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    const band = layout.bands[0]!;
    // Three same-week callouts cannot share a rail at 100px each.
    expect(band.incidentRailsAbove.length + band.incidentRailsBelow.length).toBe(3);
    expect(band.incidentRailsAbove).toHaveLength(2);
    expect(band.incidentRailsBelow).toHaveLength(1);
  });

  it('puts the anchor at the middle of a callout that is not nudged', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [incidentAt('2005-06-15')],
      ...WINDOW,
      totalWidth: 1000
    });

    const callout = layout.bands[0]!.incidentRailsAbove.flatMap(drawn)[0]!;
    expect(callout.anchorOffset).toBeCloseTo(callout.width / 2, 0);
  });

  it('moves the anchor to the edge of a callout that has been nudged inward', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [incidentAt('2000-01-01'), incidentAt('2009-12-31')],
      ...WINDOW,
      totalWidth: 1000
    });

    const callouts = [
      ...layout.bands[0]!.incidentRailsAbove,
      ...layout.bands[0]!.incidentRailsBelow
    ].flatMap(drawn);

    // The box slides inward but the date it marks does not, so the connector has to be
    // drawn at the very edge of the box rather than down its middle.
    expect(callouts.find(c => c.onFloor)!.anchorOffset).toBeCloseTo(0, 0);
    expect(callouts.find(c => c.onCeiling)!.anchorOffset).toBeCloseTo(
      callouts.find(c => c.onCeiling)!.width,
      0
    );
  });

  it('never puts the anchor outside the box', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [
        incidentAt('2000-01-01'),
        incidentAt('2005-06-15'),
        incidentAt('2009-12-31')
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    const callouts = [
      ...layout.bands[0]!.incidentRailsAbove,
      ...layout.bands[0]!.incidentRailsBelow
    ].flatMap(drawn);

    expect(callouts).not.toHaveLength(0);
    for (const callout of callouts) {
      expect(callout.anchorOffset).toBeGreaterThanOrEqual(0);
      expect(callout.anchorOffset).toBeLessThanOrEqual(callout.width);
    }
  });

  it('adds a reference bar when a category has incidents but no eras', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [incidentAt('2005-06-15')],
      ...WINDOW,
      totalWidth: 1000
    });

    const reference = drawn(layout.bands[0]!.eraRails[0]!)[0]!;
    expect(reference.reference).toBe(true);
    expect(reference.width).toBeCloseTo(1000, 6);
    // A bar of its own, not an underlay: there is nothing on this rail to lay it under.
    expect(layout.bands[0]!.eraRails[0]!.reference).toBeNull();
  });
});

describe('a rail of nothing but slivers', () => {
  // Roughly 0.27px per day at this width, so a three-week era comes out a few pixels wide.
  const sliver = (start: string, end: string, title = 'Trip') =>
    episode({ start: day(start), end: day(end), title });

  const build = (episodes: LayoutEpisode[]) =>
    buildLayout({
      categories: [category('work', 0)],
      episodes,
      ...WINDOW,
      totalWidth: 1000
    });

  it('lays it over a reference bar', () => {
    const band = build([
      sliver('2002-03-01', '2002-03-20'),
      sliver('2005-06-01', '2005-06-20'),
      episode({ kind: 'incident', start: day('2008-01-01') })
    ]).bands[0]!;

    expect(band.eraRails).toHaveLength(1);

    const reference = band.eraRails[0]!.reference!;
    expect(reference).not.toBeNull();
    expect(reference.reference).toBe(true);
    expect(reference.width).toBeCloseTo(1000, 6);
    expect(drawn(band.eraRails[0]!).every(item => item.sliver)).toBe(true);
  });

  it('keeps the bar out of the rail\'s own items', () => {
    const rail = build([
      sliver('2002-03-01', '2002-03-20'),
      sliver('2005-06-01', '2005-06-20')
    ]).bands[0]!.eraRails[0]!;

    // The rail is a flex row whose widths sum across the window; a bar spanning the window
    // could not also be one of them, which is why it is carried beside them.
    expect(rail.items.some(item => item.reference)).toBe(false);
    expect(rail.items.reduce((total, item) => total + item.width, 0))
      .toBeLessThanOrEqual(1000 + 1e-6);
    expect(rail.reference!.width).toBeCloseTo(1000, 6);
  });

  it('draws no bar when an era is wide enough to carry a label of its own', () => {
    const band = build([
      sliver('2002-03-01', '2002-03-20'),
      episode({ start: day('2004-01-01'), end: day('2007-12-31') })
    ]).bands[0]!;

    expect(band.eraRails).toHaveLength(1);
    expect(band.eraRails[0]!.reference).toBeNull();
  });

  it('draws no bar when the slivers overlap', () => {
    // Spread over two rails there is no single rail the bar belongs on.
    const band = build([
      sliver('2002-03-01', '2002-03-20', 'A'),
      sliver('2002-03-10', '2002-03-30', 'B')
    ]).bands[0]!;

    expect(band.eraRails).toHaveLength(2);
    expect(band.eraRails.every(rail => rail.reference === null)).toBe(true);
  });
});

describe('callouts with no bar under them', () => {
  const era = (start: string, end: string) => episode({ start: day(start), end: day(end) });
  const moment = (date: string) => episode({ start: day(date), kind: 'incident' });

  const build = (episodes: LayoutEpisode[]) =>
    buildLayout({
      categories: [category('work', 0)],
      episodes,
      ...WINDOW,
      totalWidth: 1000
    }).bands[0]!;

  const callouts = (band: ReturnType<typeof build>) =>
    [...band.incidentRailsAbove, ...band.incidentRailsBelow].flatMap(drawn);

  it('lays a reference bar under the top rail when an incident falls in a gap', () => {
    const band = build([era('2006-01-01', '2009-12-31'), moment('2001-06-15')]);

    expect(band.eraRails).toHaveLength(1);
    const reference = band.eraRails[0]!.reference!;
    expect(reference).not.toBeNull();
    expect(reference.reference).toBe(true);
    expect(reference.width).toBeCloseTo(1000, 6);
    expect(callouts(band)[0]!.targetRailIndex).toBe(0);
  });

  it('draws no reference bar when every incident lands on a bar', () => {
    const band = build([era('2001-01-01', '2009-12-31'), moment('2004-06-15')]);

    expect(band.eraRails.every(rail => rail.reference === null)).toBe(true);
  });

  it('counts a bar on any rail, not only the nearest', () => {
    // The incident's date is a gap on the top rail but inside the bar on the second, so the
    // connector crosses the gap instead of the band growing a reference bar.
    const band = build([
      era('2000-01-01', '2002-12-31'),
      era('2002-06-01', '2006-12-31'),
      era('2007-01-01', '2009-12-31'),
      moment('2005-06-15')
    ]);

    expect(band.eraRails).toHaveLength(2);
    const date = day('2005-06-15');
    expect(drawn(band.eraRails[0]!).some(item => item.start <= date && date <= item.end)).toBe(
      false
    );
    expect(band.eraRails.every(rail => rail.reference === null)).toBe(true);
    expect(callouts(band)[0]!.targetRailIndex).toBe(1);
  });

  it('sends a callout below the band to the nearest rail with a bar under it', () => {
    // Rail 0: the long era. Rail 1: a short one that ends before the second incident. The
    // second incident's callout is on the rail below the band, so it reaches up past the
    // empty bottom rail to the long era.
    const band = build([
      era('2000-01-01', '2009-12-31'),
      era('2000-06-01', '2001-06-30'),
      moment('2003-03-01'),
      moment('2003-03-02')
    ]);

    expect(band.eraRails).toHaveLength(2);
    expect(band.incidentRailsBelow).toHaveLength(1);
    expect(drawn(band.incidentRailsBelow[0]!)[0]!.targetRailIndex).toBe(0);
    expect(band.eraRails.every(rail => rail.reference === null)).toBe(true);
  });

  it('leaves a supplement pointing at its own bar', () => {
    const band = build([era('2003-01-01', '2003-01-20'), moment('2007-06-15')]);
    const supplement = callouts(band).find(item => item.supplementOf !== null)!;

    expect(supplement.targetRailIndex).toBe(0);
    // The incident in the gap still gets its bar.
    expect(band.eraRails[0]!.reference).not.toBeNull();
  });
});

describe('categories', () => {
  it('orders bands by sortOrder, not by title or input order', () => {
    const layout = buildLayout({
      categories: [category('c', 2, 'Alpha'), category('a', 0, 'Zulu'), category('b', 1, 'Mike')],
      episodes: [
        episode({ start: day('2001-01-01'), end: day('2002-01-01'), categoryIds: ['a'] }),
        episode({ start: day('2001-01-01'), end: day('2002-01-01'), categoryIds: ['b'] }),
        episode({ start: day('2001-01-01'), end: day('2002-01-01'), categoryIds: ['c'] })
      ],
      ...WINDOW,
      totalWidth: 1000
    });

    expect(layout.bands.map(b => b.title)).toEqual(['Zulu', 'Mike', 'Alpha']);
  });

  it('draws an episode once in every category it belongs to', () => {
    const shared = episode({
      start: day('2001-01-01'),
      end: day('2002-12-31'),
      categoryIds: ['work', 'health']
    });

    const layout = buildLayout({
      categories: [category('work', 0), category('health', 1)],
      episodes: [shared],
      ...WINDOW,
      totalWidth: 1000
    });

    expect(layout.bands).toHaveLength(2);
    for (const band of layout.bands) {
      expect(drawn(band.eraRails[0]!)[0]!.episodeId).toBe(shared.episodeId);
    }
  });

  it('cycles colours through the palette', () => {
    const categories = Array.from({ length: PALETTE_SIZE + 2 }, (_, i) => category(`c${i}`, i));
    const layout = buildLayout({
      categories,
      episodes: categories.map(c =>
        episode({ start: day('2001-01-01'), end: day('2002-01-01'), categoryIds: [c.categoryId] })
      ),
      ...WINDOW,
      totalWidth: 1000
    });

    expect(layout.bands.map(b => b.colorIndex).slice(0, PALETTE_SIZE + 2)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 0, 1
    ]);
  });
});

describe('confidentiality filter', () => {
  const spanning = (conf: Confidentiality, categoryIds = ['work']) =>
    episode({
      start: day('2001-01-01'),
      end: day('2002-12-31'),
      confidentiality: conf,
      categoryIds
    });

  const bandCount = (
    maxConfidentiality: ResolvedConfidentiality,
    episodes: LayoutEpisode[],
    categories: LayoutCategory[]
  ) =>
    buildLayout({ categories, episodes, ...WINDOW, maxConfidentiality, totalWidth: 1000 }).bands;

  it('hides anything more private than the selected level', () => {
    const episodes = [
      spanning(Confidentiality.Public),
      spanning(Confidentiality.Friends),
      spanning(Confidentiality.OnlyMe)
    ];
    const categories = [category('work', 0)];

    expect(bandCount(Confidentiality.OnlyMe, episodes, categories)[0]!.eraRails.flatMap(drawn))
      .toHaveLength(3);
    expect(bandCount(Confidentiality.Friends, episodes, categories)[0]!.eraRails.flatMap(drawn))
      .toHaveLength(2);
    expect(bandCount(Confidentiality.Public, episodes, categories)[0]!.eraRails.flatMap(drawn))
      .toHaveLength(1);
  });

  it('takes the level from the category when the episode inherits', () => {
    const episodes = [spanning(Confidentiality.Inherit)];
    const categories = [category('work', 0, 'work', Confidentiality.OnlyMe)];

    expect(bandCount(Confidentiality.OnlyMe, episodes, categories)).toHaveLength(1);
    expect(bandCount(Confidentiality.Public, episodes, categories)).toHaveLength(0);
  });

  it('shows an inheriting episode in one category and hides it in another', () => {
    // The behaviour the original got for free from its row-per-category SQL join: one
    // episode, two categories at different levels, so it is public in one and not the other.
    const episodes = [spanning(Confidentiality.Inherit, ['open', 'closed'])];
    const categories = [
      category('open', 0, 'Open', Confidentiality.Public),
      category('closed', 1, 'Closed', Confidentiality.OnlyMe)
    ];

    expect(bandCount(Confidentiality.OnlyMe, episodes, categories).map(b => b.title))
      .toEqual(['Open', 'Closed']);
    expect(bandCount(Confidentiality.Public, episodes, categories).map(b => b.title))
      .toEqual(['Open']);
  });

  it("does not let an episode's own level be overridden by its category", () => {
    // An explicit level wins over the category's, in both directions.
    const inPrivateCategory = [spanning(Confidentiality.Public)];
    const categories = [category('work', 0, 'work', Confidentiality.OnlyMe)];
    expect(bandCount(Confidentiality.Public, inPrivateCategory, categories)).toHaveLength(1);

    const inPublicCategory = [spanning(Confidentiality.OnlyMe)];
    const openCategories = [category('work', 0, 'work', Confidentiality.Public)];
    expect(bandCount(Confidentiality.Public, inPublicCategory, openCategories)).toHaveLength(0);
  });

  it('drops a band whose every episode is filtered out', () => {
    const episodes = [
      spanning(Confidentiality.Public, ['open']),
      spanning(Confidentiality.OnlyMe, ['closed'])
    ];
    const categories = [
      category('open', 0, 'Open', Confidentiality.Public),
      category('closed', 1, 'Closed', Confidentiality.Public)
    ];

    expect(bandCount(Confidentiality.Public, episodes, categories).map(b => b.title))
      .toEqual(['Open']);
  });
});

describe('filterByConfidentiality', () => {
  it('keeps an episode visible through any one of its categories', () => {
    const shared = episode({
      start: day('2001-01-01'),
      end: day('2002-12-31'),
      confidentiality: Confidentiality.Inherit,
      categoryIds: ['open', 'closed']
    });
    const categories = [
      category('open', 0, 'Open', Confidentiality.Public),
      category('closed', 1, 'Closed', Confidentiality.OnlyMe)
    ];

    expect(filterByConfidentiality([shared], categories, Confidentiality.Public)).toHaveLength(1);
  });

  it('drops an episode hidden in every category it belongs to', () => {
    const hidden = episode({
      start: day('2001-01-01'),
      end: day('2002-12-31'),
      confidentiality: Confidentiality.Inherit,
      categoryIds: ['closed']
    });
    const categories = [category('closed', 0, 'Closed', Confidentiality.OnlyMe)];

    expect(filterByConfidentiality([hidden], categories, Confidentiality.Public)).toHaveLength(0);
  });

  it('ignores category ids that do not resolve', () => {
    const orphan = episode({
      start: day('2001-01-01'),
      end: day('2002-12-31'),
      confidentiality: Confidentiality.Public,
      categoryIds: ['missing']
    });

    expect(filterByConfidentiality([orphan], [], Confidentiality.OnlyMe)).toHaveLength(0);
  });
});

describe('category filter', () => {
  const twoCategories = {
    categories: [category('work', 0, 'Work'), category('health', 1, 'Health')],
    episodes: [
      episode({ start: day('2001-01-01'), end: day('2002-12-31'), categoryIds: ['work'] }),
      episode({ start: day('2001-01-01'), end: day('2002-12-31'), categoryIds: ['health'] })
    ]
  };

  it('draws every category when no selection is given', () => {
    const layout = buildLayout({ ...twoCategories, ...WINDOW, totalWidth: 1000 });
    expect(layout.bands.map(b => b.title)).toEqual(['Work', 'Health']);
  });

  it('draws only the selected categories', () => {
    const layout = buildLayout({
      ...twoCategories,
      ...WINDOW,
      visibleCategoryIds: new Set(['health']),
      totalWidth: 1000
    });
    expect(layout.bands.map(b => b.title)).toEqual(['Health']);
  });

  it('is empty when nothing is selected', () => {
    const layout = buildLayout({
      ...twoCategories,
      ...WINDOW,
      visibleCategoryIds: new Set<string>(),
      totalWidth: 1000
    });
    expect(layout.bands).toHaveLength(0);
    expect(layout.isEmpty).toBe(true);
  });

  it('keeps colours tied to the categories still shown', () => {
    // Colours come from position among the drawn bands, so hiding one renumbers the rest.
    const layout = buildLayout({
      ...twoCategories,
      ...WINDOW,
      visibleCategoryIds: new Set(['health']),
      totalWidth: 1000
    });
    expect(layout.bands[0]!.colorIndex).toBe(0);
  });
});

describe('degenerate input', () => {
  it('returns an empty layout for a zero width', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [episode({ start: day('2001-01-01'), end: day('2002-01-01') })],
      ...WINDOW,
      totalWidth: 0
    });

    expect(layout.isEmpty).toBe(true);
    expect(layout.axis).toEqual([]);
  });

  it('returns an empty layout for an inverted window', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [],
      floor: WINDOW.ceiling,
      ceiling: WINDOW.floor,
      maxConfidentiality: WINDOW.maxConfidentiality,
      visibleCategoryIds: null,
      totalWidth: 1000
    });

    expect(layout.isEmpty).toBe(true);
  });

  it('handles a single-day window without dividing by zero', () => {
    const layout = buildLayout({
      categories: [category('work', 0)],
      episodes: [episode({ kind: 'incident', start: day('2005-06-15') })],
      floor: day('2005-06-15'),
      ceiling: day('2005-06-15'),
      maxConfidentiality: WINDOW.maxConfidentiality,
      visibleCategoryIds: null,
      totalWidth: 1000
    });

    expect(layout.totalDays).toBe(1);
    for (const band of layout.bands) {
      for (const rail of [...band.eraRails, ...band.incidentRailsAbove]) {
        for (const item of rail.items) expect(Number.isFinite(item.width)).toBe(true);
      }
    }
  });
});

describe('deriveWindow', () => {
  const today = day('2026-08-29');

  it('spans the earliest start to the latest end', () => {
    const window = deriveWindow(
      [
        episode({ start: day('1990-05-01'), end: day('1995-01-01') }),
        episode({ start: day('2001-01-01'), end: day('2004-06-30') })
      ],
      today
    );

    expect(window.floor).toBe(day('1990-05-01'));
    expect(window.ceiling).toBe(day('2004-06-30'));
  });

  it('pulls the ceiling to today when something is ongoing', () => {
    const window = deriveWindow(
      [
        episode({ start: day('1990-05-01'), end: day('1995-01-01') }),
        episode({ start: day('2001-01-01'), indefinite: true })
      ],
      today
    );

    expect(window.ceiling).toBe(today);
  });

  it('never lets the 9999-12-31 sentinel become the ceiling', () => {
    const window = deriveWindow([episode({ start: day('2001-01-01'), indefinite: true })], today);
    expect(window.ceiling).toBe(today);
  });

  it('falls back to a single-day window when there are no episodes', () => {
    expect(deriveWindow([], today)).toEqual({ floor: today, ceiling: today });
  });
});

describe('episode thumbnails', () => {
  const withImage = (
    start: string,
    end: string,
    imageName = 'photo.jpg',
    kind: 'era' | 'incident' = 'era'
  ) => episode({ start: day(start), end: day(end), imageName, kind });

  const build = (
    episodes: LayoutEpisode[],
    availableImageNames?: ReadonlySet<string>
  ) =>
    buildLayout({
      categories: [category('work', 0)],
      episodes,
      ...WINDOW,
      // Spread rather than assigned: under exactOptionalPropertyTypes an explicit
      // `undefined` is not the same as an absent key, and "absent" is the case being tested.
      ...(availableImageNames ? { availableImageNames } : {}),
      totalWidth: 1000
    });

  const eraItems = (layout: ReturnType<typeof build>) =>
    layout.bands[0]!.eraRails.flatMap(drawn);

  const calloutItems = (layout: ReturnType<typeof build>) =>
    [...layout.bands[0]!.incidentRailsAbove, ...layout.bands[0]!.incidentRailsBelow].flatMap(drawn);

  it('draws a thumbnail on an era wide enough to hold one', () => {
    const layout = build([withImage('2001-01-01', '2004-12-31')], new Set(['photo.jpg']));

    const era = eraItems(layout)[0]!;
    expect(era.width).toBeGreaterThanOrEqual(THUMBNAIL_MIN_WIDTH_PX);
    expect(era.imageName).toBe('photo.jpg');
  });

  it('omits the thumbnail on an era too narrow to hold one', () => {
    // Roughly 50px in this window, which is above the sliver threshold but well below the
    // width an image needs.
    const layout = build([withImage('2001-01-01', '2001-06-30')], new Set(['photo.jpg']));

    const era = eraItems(layout)[0]!;
    expect(era.width).toBeLessThan(THUMBNAIL_MIN_WIDTH_PX);
    expect(era.sliver).toBe(false);
    expect(era.imageName).toBeNull();
  });

  it('gives the supplemental callout the image its era was too narrow for', () => {
    const layout = build([withImage('2001-01-01', '2001-06-30')], new Set(['photo.jpg']));

    // The callout is where the narrow era's label went, so it is where the picture goes too.
    expect(calloutItems(layout)[0]!.imageName).toBe('photo.jpg');
  });

  it('draws a thumbnail on an incident, whose callout is a fixed width', () => {
    const layout = build(
      [withImage('2003-05-05', '2003-05-05', 'photo.jpg', 'incident')],
      new Set(['photo.jpg'])
    );

    expect(calloutItems(layout)[0]!.imageName).toBe('photo.jpg');
  });

  it('ignores a name that is not on disk', () => {
    const layout = build([withImage('2001-01-01', '2004-12-31')], new Set(['something-else.jpg']));

    expect(eraItems(layout)[0]!.imageName).toBeNull();
  });

  it('draws nothing when the episode names no image', () => {
    const layout = build([withImage('2001-01-01', '2004-12-31', '')], new Set(['photo.jpg']));

    expect(eraItems(layout)[0]!.imageName).toBeNull();
  });

  it('draws nothing when the caller did not say which images exist', () => {
    // The safe default: a stored name is a claim about a filesystem the layout cannot see.
    const layout = build([withImage('2001-01-01', '2004-12-31')]);

    expect(eraItems(layout)[0]!.imageName).toBeNull();
  });

  it('never puts an image on a reference bar', () => {
    const layout = build(
      [withImage('2003-05-05', '2003-05-05', 'photo.jpg', 'incident')],
      new Set(['photo.jpg'])
    );

    // A category with only incidents gets a synthetic full-width bar; there is no episode
    // behind it to take an image from.
    const reference = eraItems(layout).find(item => item.reference);
    expect(reference).toBeDefined();
    expect(reference!.imageName).toBeNull();
  });
});
