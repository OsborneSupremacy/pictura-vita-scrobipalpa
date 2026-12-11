import type { ApiEpisode, ApiTimelineInfo } from '../api/types';
import { MAX_DATE_ISO } from '../layout';

/** Files written before the flag existed carry only the sentinel end, as `TimelineView` reads them. */
const isOngoing = (info: ApiTimelineInfo) => info.ongoing || info.end === MAX_DATE_ISO;

/** Timeline bounds as yyyy-MM-dd strings, the shape both dialogs hold them in. */
export interface Bounds {
  start: string;
  /** Ignored when `ongoing`. */
  end: string;
  ongoing: boolean;
}

/** The dates of an episode; `end` is ignored when `indefinite`. */
export type EpisodeDates = Pick<ApiEpisode, 'start' | 'end' | 'indefinite'>;

/**
 * True when the episode lies wholly inside the bounds.
 *
 * The bounds decide what is drawn, and an episode drawn nowhere cannot be clicked, so it
 * cannot be edited either. An indefinite episode only has to start inside, because it is
 * drawn running out past the end of the timeline; an ongoing timeline has no fixed end.
 * Mirrors `TimelineInfoExtensions.Contains` on the server. ISO dates compare as strings.
 */
export function contains(bounds: Bounds, episode: EpisodeDates): boolean {
  if (episode.start < bounds.start) return false;
  if (bounds.ongoing) return true;
  if (episode.start > bounds.end) return false;
  return episode.indefinite || episode.end <= bounds.end;
}

/**
 * Why the bounds cannot be saved over these episodes, or null. Names the dates that would
 * fix it, since the episodes that are in the way are exactly the ones the user cannot see.
 */
export function boundsProblem(bounds: Bounds, episodes: readonly ApiEpisode[]): string | null {
  const outside = episodes.filter(episode => !contains(bounds, episode));
  if (outside.length === 0) return null;

  const earliest = outside
    .map(e => e.start)
    .reduce((min, date) => (date < min ? date : min));
  const latest = outside
    .map(e => (e.indefinite ? e.start : e.end))
    .reduce((max, date) => (date > max ? date : max));

  const needed: string[] = [];
  if (earliest < bounds.start) needed.push(`start on or before ${earliest}`);
  if (!bounds.ongoing && latest > bounds.end) needed.push(`end on or after ${latest}`);

  const count = outside.length === 1 ? '1 episode falls' : `${outside.length} episodes fall`;

  return `${count} outside these dates. The timeline must ${needed.join(' and ')}.`;
}

/**
 * Why the timeline cannot hold an episode with these dates, or null. Mirrors
 * `EpisodeOutsideTimelineException.Check` on the server.
 *
 * Only an ongoing timeline may hold future dates: it is the only kind still being lived, and
 * so the only kind with a future to plan for. The info dialog refuses a fixed end after today,
 * so on a timeline saved since then the bounds check catches this first; the separate check
 * covers a file written before that rule.
 */
export function episodeProblem(info: ApiTimelineInfo, episode: EpisodeDates, today: string): string | null {
  const end = episode.indefinite ? episode.start : episode.end;
  const ongoing = isOngoing(info);

  if (episode.start < info.start) {
    return `The timeline starts on ${info.start}; the episode cannot start before then.`;
  }
  if (!ongoing && end > info.end) {
    return `The timeline ends on ${info.end}; the episode cannot run past then.`;
  }
  if (!ongoing && end > today) {
    return 'Only an ongoing timeline can hold future dates. Mark the timeline as ongoing first.';
  }
  return null;
}

/**
 * `today`, moved inside the timeline if it falls outside: where a new episode starts, so the
 * dialog does not open on a date it would then refuse.
 */
export function clampIntoTimeline(info: ApiTimelineInfo, today: string): string {
  if (today < info.start) return info.start;
  if (!isOngoing(info) && today > info.end) return info.end;
  return today;
}
