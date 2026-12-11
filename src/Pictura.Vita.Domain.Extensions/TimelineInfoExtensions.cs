namespace Pictura.Vita.Domain.Extensions;

public static class TimelineInfoExtensions
{
    extension(TimelineInfo input)
    {
        /// <summary>
        /// True when the episode lies wholly inside the timeline's bounds.
        /// <para>
        /// The bounds decide what is drawn, and an episode drawn nowhere cannot be clicked, so
        /// it cannot be edited either: moving a bound past an episode would hide it until the
        /// bound was moved back. An indefinite episode only has to start inside the bounds,
        /// because it is drawn running out past the end of the timeline. An ongoing timeline
        /// has no fixed end to check against.
        /// </para>
        /// </summary>
        public bool Contains(Episode episode)
        {
            if (episode.Start < input.Start) return false;
            if (input.Ongoing) return true;
            if (episode.Start > input.End) return false;

            return episode.Indefinite || episode.End <= input.End;
        }

        /// <summary>
        /// True when the episode carries a date after <paramref name="today"/> that this
        /// timeline may not hold. Only an ongoing timeline may hold future dates: it is the
        /// only kind still being lived, and so the only kind with a future to plan for. The
        /// end of an indefinite episode is the "no known end" sentinel, not a date, so it does
        /// not count. A file written before the ongoing flag existed carries only the
        /// sentinel end, which is read as ongoing here, as the client draws it.
        /// </summary>
        public bool ForbidsFutureDatesOf(Episode episode, DateOnly today) =>
            !input.Ongoing
            && input.End != DateOnly.MaxValue
            && (episode.Start > today || (!episode.Indefinite && episode.End > today));
    }
}
