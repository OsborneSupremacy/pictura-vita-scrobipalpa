namespace Pictura.Vita.Data;

/// <summary>
/// Refuses timeline bounds that would leave episodes outside them, where they would be drawn
/// nowhere and so could not be reached to edit. Returned in a <see cref="Result"/> rather than
/// thrown; the API answers it with 400 rather than 500, because the request is at fault.
/// </summary>
public class EpisodesOutsideTimelineException : Exception
{
    public EpisodesOutsideTimelineException(TimelineInfo info, IReadOnlyList<Episode> outside)
        : base(Describe(info, outside))
    {
        Outside = outside;
    }

    public IReadOnlyList<Episode> Outside { get; }

    private static string Describe(TimelineInfo info, IReadOnlyList<Episode> outside)
    {
        var earliest = outside.Min(e => e.Start);
        var latest = outside
            .Select(e => e.Indefinite ? e.Start : e.End)
            .Max();

        var needed = new List<string>();
        if (earliest < info.Start) needed.Add($"start on or before {earliest:yyyy-MM-dd}");
        if (!info.Ongoing && latest > info.End) needed.Add($"end on or after {latest:yyyy-MM-dd}");

        var count = outside.Count == 1 ? "1 episode falls" : $"{outside.Count} episodes fall";

        return $"{count} outside the timeline's dates. The timeline must {string.Join(" and ", needed)}.";
    }
}
