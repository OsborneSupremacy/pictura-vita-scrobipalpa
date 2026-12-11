using FluentAssertions;
using Pictura.Vita.Domain;

namespace Pictura.Vita.Data.Integration.Tests;

public class EpisodeOutsideTimelineTests
{
    private static readonly DateOnly Today = new(2026, 6, 15);

    private static readonly TimelineInfo Fixed = new()
    {
        Title = "Fixed",
        Subtitle = "",
        TimelineSubject = null!,
        Start = new DateOnly(2000, 1, 1),
        End = new DateOnly(2020, 12, 31),
        Ongoing = false
    };

    private static readonly TimelineInfo Ongoing = Fixed with { End = DateOnly.MaxValue, Ongoing = true };

    private static Episode Episode(DateOnly start, DateOnly end, bool indefinite = false) => new()
    {
        EpisodeId = Guid.CreateVersion7(),
        Confidentiality = Confidentiality.Public,
        Title = "Episode",
        Subtitle = "",
        Description = "",
        Url = "",
        UrlDescription = "",
        ImageName = "",
        NarrativeName = "",
        EpisodeType = EpisodeType.Era,
        StartPrecision = DatePrecision.Day,
        Start = start,
        EndPrecision = DatePrecision.Day,
        End = indefinite ? DateOnly.MaxValue : end,
        Indefinite = indefinite,
        CategoryIds = [Guid.CreateVersion7()]
    };

    [Fact]
    public void Check_GivenAnEpisodeOnTheEdges_Admits() =>
        EpisodeOutsideTimelineException.Check(Fixed, Episode(Fixed.Start, Fixed.End), Today)
            .IsSuccess.Should().BeTrue();

    [Fact]
    public void Check_GivenAStartBeforeTheTimeline_Refuses() =>
        EpisodeOutsideTimelineException.Check(Fixed, Episode(new(1999, 12, 31), new(2001, 1, 1)), Today)
            .Exception.Message.Should().Contain("starts on 2000-01-01");

    [Fact]
    public void Check_GivenAnEndAfterTheTimeline_Refuses() =>
        EpisodeOutsideTimelineException.Check(Fixed, Episode(new(2010, 1, 1), new(2021, 1, 1)), Today)
            .Exception.Message.Should().Contain("ends on 2020-12-31");

    [Fact]
    public void Check_GivenAnIndefiniteEpisodeStartingInside_Admits() =>
        EpisodeOutsideTimelineException.Check(Fixed, Episode(new(2010, 1, 1), default, indefinite: true), Today)
            .IsSuccess.Should().BeTrue();

    [Fact]
    public void Check_GivenFutureDatesOnATimelineThatIsNotOngoing_Refuses()
    {
        // A fixed end in the future is refused by the timeline validator, but a file written
        // before that rule could still carry one; the episode check stands on its own.
        var endsLater = Fixed with { End = new DateOnly(2030, 1, 1) };

        EpisodeOutsideTimelineException.Check(endsLater, Episode(new(2026, 1, 1), new(2026, 7, 1)), Today)
            .Exception.Message.Should().Contain("Only an ongoing timeline");
    }

    [Fact]
    public void Check_GivenFutureDatesOnAnOngoingTimeline_Admits() =>
        EpisodeOutsideTimelineException.Check(Ongoing, Episode(new(2027, 1, 1), new(2028, 1, 1)), Today)
            .IsSuccess.Should().BeTrue();
}
