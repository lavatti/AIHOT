// Selection thresholds. Scoring criteria live in prompts/selection-score.md; this file sets score floors.
// Each item is scored twice (0-100); sum >= 2 * threshold qualifies as a Top Pick candidate.

export const SELECTION = {
  /**
   * Source tier -> Top Pick threshold (average score):
   *   T1 Official first-party (institutions, agencies, official blogs) · T1_5 Semi-official · T2 Media & analysts
   */
  thresholds: { T1: 45, T1_5: 50, T2: 58 } as Record<string, number>,
  /**
   * Source class -> minimum threshold floor for specialized technical/index sources.
   */
  classes: {
    ecosystem: { label: "Ecosystem & Infrastructure", threshold: 55 },
    leaderboard: { label: "Benchmarks & Indices", threshold: 60 },
  } as Record<string, { label: string; threshold: number }>,
  /** Minimum average score for full editorial understanding on non-Top-Pick items. */
  understandFloor: 30,
  /** Minimum average score shown in public "All" browsing feeds. */
  browseFloor: 30,
} as const;
