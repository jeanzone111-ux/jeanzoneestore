/**
 * Rating statistics — ONE shared utility (RULE SSOT1) for review averages and
 * star-distribution percentages across storefront + admin surfaces.
 *
 * All percentages are computed with the largest-remainder method so a 5-bar
 * breakdown always sums to exactly 100% when at least one rating exists, and
 * every empty state resolves to a real 0 — never a fabricated 4.9 / 5.0.
 */

export type StarValue = 1 | 2 | 3 | 4 | 5;

export const ALL_STARS: StarValue[] = [5, 4, 3, 2, 1];

export type RatingDistribution = Record<number, number>;

export function createEmptyRatingDistribution(): RatingDistribution {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

export function addRatingToDistribution(
  distribution: RatingDistribution,
  rating: number | string | null | undefined,
  weight = 1
): void {
  const numeric = Number(rating);
  if (!Number.isFinite(numeric)) return;
  const star = Math.min(5, Math.max(1, Math.round(numeric)));
  distribution[star] = (distribution[star] || 0) + weight;
}

export function getDistributionTotal(distribution: RatingDistribution): number {
  return [1, 2, 3, 4, 5].reduce((sum, star) => sum + Math.max(0, distribution[star] || 0), 0);
}

/** Weighted average rounded to one decimal. Returns 0 when there are no ratings. */
export function getAverageFromDistribution(distribution: RatingDistribution): number {
  let total = 0;
  let weighted = 0;
  for (const star of [1, 2, 3, 4, 5]) {
    const count = Math.max(0, distribution[star] || 0);
    total += count;
    weighted += count * star;
  }
  if (total === 0) return 0;
  return Math.round((weighted / total) * 10) / 10;
}

/**
 * Convert raw counts to integer percentages that sum to 100 (largest remainder),
 * or all-zero when there are no ratings.
 */
export function getRatingPercentages(distribution: RatingDistribution): Record<number, number> {
  const total = getDistributionTotal(distribution);
  const result: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  if (total === 0) return result;

  const entries = ALL_STARS.map((star) => {
    const exact = ((distribution[star] || 0) / total) * 100;
    const floor = Math.floor(exact);
    return { star, pct: floor, remainder: exact - floor };
  });

  let remaining = 100 - entries.reduce((sum, entry) => sum + entry.pct, 0);
  const byRemainder = [...entries].sort((a, b) => b.remainder - a.remainder || b.star - a.star);
  let index = 0;
  while (remaining > 0 && byRemainder.length > 0) {
    byRemainder[index % byRemainder.length].pct += 1;
    remaining -= 1;
    index += 1;
  }

  for (const entry of entries) result[entry.star] = entry.pct;
  return result;
}

export function buildRatingDistribution(
  ratings: Array<number | string | null | undefined>,
  socialProofCount = 0
): RatingDistribution {
  const distribution = createEmptyRatingDistribution();
  if (socialProofCount > 0) distribution[5] = socialProofCount;
  for (const rating of ratings) addRatingToDistribution(distribution, rating);
  return distribution;
}
