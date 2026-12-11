import { describe, expect, it } from 'vitest';
import {
  boundsProblem,
  clampIntoTimeline,
  contains,
  episodeProblem,
  type Bounds
} from './timelineBounds';
import type { ApiEpisode, ApiTimelineInfo } from '../api/types';

const episode = (start: string, end: string, indefinite = false) =>
  ({ start, end: indefinite ? '9999-12-31' : end, indefinite }) as unknown as ApiEpisode;

const fixed: Bounds = { start: '2000-01-01', end: '2010-12-31', ongoing: false };
const ongoing: Bounds = { start: '2000-01-01', end: '9999-12-31', ongoing: true };

describe('contains', () => {
  it('accepts an episode on the very edges', () => {
    expect(contains(fixed, episode('2000-01-01', '2010-12-31'))).toBe(true);
  });

  it('refuses an episode starting before the timeline', () => {
    expect(contains(fixed, episode('1999-12-31', '2005-01-01'))).toBe(false);
  });

  it('refuses an episode ending after the timeline', () => {
    expect(contains(fixed, episode('2005-01-01', '2011-01-01'))).toBe(false);
  });

  it('needs only the start of an indefinite episode inside', () => {
    expect(contains(fixed, episode('2005-01-01', '', true))).toBe(true);
    expect(contains(fixed, episode('2011-01-01', '', true))).toBe(false);
  });

  it('has no end to check on an ongoing timeline', () => {
    expect(contains(ongoing, episode('2020-01-01', '2030-01-01'))).toBe(true);
    expect(contains(ongoing, episode('1999-01-01', '2030-01-01'))).toBe(false);
  });
});

describe('boundsProblem', () => {
  it('is null when everything fits', () => {
    expect(boundsProblem(fixed, [episode('2001-01-01', '2002-01-01')])).toBeNull();
  });

  it('names the date the start has to move back to', () => {
    expect(boundsProblem(fixed, [
      episode('1998-05-01', '2001-01-01'),
      episode('1999-05-01', '2001-01-01')
    ])).toBe('2 episodes fall outside these dates. The timeline must start on or before 1998-05-01.');
  });

  it('names both ends when both are wrong', () => {
    expect(boundsProblem(fixed, [
      episode('1999-05-01', '2001-01-01'),
      episode('2009-01-01', '2012-03-04')
    ])).toBe(
      '2 episodes fall outside these dates. ' +
      'The timeline must start on or before 1999-05-01 and end on or after 2012-03-04.'
    );
  });
});

describe('episodeProblem', () => {
  const info = (bounds: Bounds) => bounds as unknown as ApiTimelineInfo;
  const today = '2026-06-15';
  const dates = (start: string, end: string, indefinite = false) =>
    ({ start, end: indefinite ? '9999-12-31' : end, indefinite });

  it('is null inside the timeline', () => {
    expect(episodeProblem(info(fixed), dates('2001-01-01', '2002-01-01'), today)).toBeNull();
  });

  it('refuses a start before the timeline', () => {
    expect(episodeProblem(info(fixed), dates('1999-01-01', '2002-01-01'), today))
      .toBe('The timeline starts on 2000-01-01; the episode cannot start before then.');
  });

  it('refuses an end after the timeline', () => {
    expect(episodeProblem(info(fixed), dates('2005-01-01', '2011-01-01'), today))
      .toBe('The timeline ends on 2010-12-31; the episode cannot run past then.');
  });

  it('refuses an indefinite episode starting after the timeline ends', () => {
    expect(episodeProblem(info(fixed), dates('2011-01-01', '', true), today)).not.toBeNull();
    expect(episodeProblem(info(fixed), dates('2005-01-01', '', true), today)).toBeNull();
  });

  it('refuses future dates unless the timeline is ongoing', () => {
    const endsLater = info({ ...fixed, end: '2030-01-01' });
    expect(episodeProblem(endsLater, dates('2026-01-01', '2026-07-01'), today))
      .toMatch(/^Only an ongoing timeline/);
    expect(episodeProblem(info(ongoing), dates('2027-01-01', '2028-01-01'), today)).toBeNull();
  });

  it('reads the sentinel end as ongoing in files written before the flag', () => {
    const legacy = info({ start: '2000-01-01', end: '9999-12-31', ongoing: false });
    expect(episodeProblem(legacy, dates('2027-01-01', '2028-01-01'), today)).toBeNull();
  });
});

describe('clampIntoTimeline', () => {
  const info = (bounds: Bounds) => bounds as unknown as ApiTimelineInfo;

  it('keeps today when the timeline covers it', () => {
    expect(clampIntoTimeline(info(ongoing), '2026-06-15')).toBe('2026-06-15');
  });

  it('moves today back to the end of a timeline that has ended', () => {
    expect(clampIntoTimeline(info(fixed), '2026-06-15')).toBe('2010-12-31');
  });

  it('moves today up to the start of a timeline that has not begun', () => {
    expect(clampIntoTimeline(info({ ...ongoing, start: '2030-01-01' }), '2026-06-15')).toBe('2030-01-01');
  });
});
