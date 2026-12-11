namespace Pictura.Vita.Data;

/// <summary>
/// Refuses an episode whose dates the timeline cannot hold: outside its bounds, where it would
/// be drawn nowhere and so could not be reached to edit, or in the future on a timeline that
/// is not ongoing. Returned in a <see cref="Result"/> rather than thrown; the API answers it
/// with 400, because the request is at fault.
/// </summary>
public class EpisodeOutsideTimelineException : Exception
{
    public EpisodeOutsideTimelineException(string message) : base(message)
    {
    }

    /// <summary>Why the timeline cannot hold the episode, or no exception when it can.</summary>
    public static Result Check(TimelineInfo info, Episode episode, DateOnly today)
    {
        var end = episode.Indefinite ? episode.Start : episode.End;

        if (episode.Start < info.Start)
            return new EpisodeOutsideTimelineException(
                $"The timeline starts on {info.Start:yyyy-MM-dd}; the episode cannot start before then.");

        if (!info.Ongoing && end > info.End)
            return new EpisodeOutsideTimelineException(
                $"The timeline ends on {info.End:yyyy-MM-dd}; the episode cannot run past then.");

        if (info.ForbidsFutureDatesOf(episode, today))
            return new EpisodeOutsideTimelineException(
                "Only an ongoing timeline can hold future dates.");

        return Results.Success;
    }
}
