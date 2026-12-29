
const BASE_URL = "https://sportscore.com/api/v1";

// Extract the provider's match slug from its URL.
function getMatchSlug(url) {
  if (!url) {
    throw new Error("SportScore match URL is missing");
  }

  return url.split("/").filter(Boolean).pop();
}

// Fetch live matches from SportScore.
async function fetchSecondaryLiveMatches() {
  const response = await fetch(
    `${BASE_URL}/cricket/live/`,
    { signal: AbortSignal.timeout(10000) }
  );

  if (!response.ok) {
    throw new Error(`SportScore API error: ${response.status}`);
  }

  const data = await response.json();

  const matches = (data.matches || []).map((match) => {
    const slug = getMatchSlug(match.url);

    return {
      matchInfo: {
        matchId: slug,
        secondarySlug: slug,
        provider: "sportscore",
        matchDesc: `${match.home || ""} vs ${match.away || ""}`,
        seriesName: match.competition || "",
        matchFormat: "",
        state: match.status || "",
        stateTitle: match.status_text || "",
        status: match.result_text || "",
        team1: {
          teamName: match.home || "",
          teamSName: match.home_slug || ""
        },
        team2: {
          teamName: match.away || "",
          teamSName: match.away_slug || ""
        },
        venueInfo: {
          ground: "",
          city: ""
        },
        startDate: match.time
          ? new Date(match.time).getTime()
          : null
      },

      matchScore: {
        team1Score: match.home_score || "",
        team2Score: match.away_score || ""
      }
    };
  });

  return {
    typeMatches: [
      {
        seriesMatches: [
          {
            seriesAdWrapper: {
              matches
            }
          }
        ]
      }
    ],
    source: "sportscore",
    isDemo: false
  };
}

// Fetch one SportScore match using its slug.
async function fetchSecondaryMatch(matchSlug) {
  if (!matchSlug) {
    throw new Error("Match slug is required");
  }

  const params = new URLSearchParams({
    sport: "cricket",
    slug: String(matchSlug)
  });

  const response = await fetch(
    `${BASE_URL}/match/?${params.toString()}`,
    { signal: AbortSignal.timeout(10000) }
  );

  if (!response.ok) {
    throw new Error(`SportScore API error: ${response.status}`);
  }

  const data = await response.json();

  if (!data?.match) {
    throw new Error("SportScore match details unavailable");
  }

  return data;
}

module.exports = {
  fetchSecondaryLiveMatches,
  fetchSecondaryMatch
};
