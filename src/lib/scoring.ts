import type { RestaurantCandidate, VoteRecord } from './types';

export interface FairnessMetrics {
  maxEta: number;
  meanEta: number;
  stdDevEta: number;
  penaltyScore: number;
  fairnessScore: number;
}

/**
 * Evaluates commute fairness across all members for a candidate restaurant.
 * Balances worst-case travel time (45%), commute spread/imbalance (35%), and mean time (20%).
 */
export function computeFairnessMetrics(
  etasMinutes: Record<string, number>
): FairnessMetrics {
  const values = Object.values(etasMinutes);
  if (values.length === 0) {
    return { maxEta: 0, meanEta: 0, stdDevEta: 0, penaltyScore: 0, fairnessScore: 100 };
  }

  const maxEta = Math.max(...values);
  const meanEta = values.reduce((sum, t) => sum + t, 0) / values.length;
  const variance =
    values.reduce((sum, t) => sum + (t - meanEta) ** 2, 0) / values.length;
  const stdDevEta = Math.sqrt(variance);

  const penaltyScore = 0.45 * maxEta + 0.35 * stdDevEta + 0.2 * meanEta;
  const fairnessScore = Math.max(0, Math.min(100, Math.round(100 - penaltyScore * 1.6)));

  return {
    maxEta: Math.round(maxEta * 10) / 10,
    meanEta: Math.round(meanEta * 10) / 10,
    stdDevEta: Math.round(stdDevEta * 10) / 10,
    penaltyScore: Math.round(penaltyScore * 100) / 100,
    fairnessScore,
  };
}

export function rankRestaurants(
  candidates: RestaurantCandidate[]
): RestaurantCandidate[] {
  return [...candidates].sort((a, b) => a.penaltyScore - b.penaltyScore);
}

/**
 * Sorts candidates by live vote count descending, breaking ties by fairness (lowest penalty).
 */
export function sortWithVotes(
  candidates: RestaurantCandidate[],
  votes: VoteRecord[]
): Array<RestaurantCandidate & { voteCount: number; voterIds: string[] }> {
  const voteMap = new Map(votes.map((v) => [v.placeId, v.voterIds]));
  return candidates
    .map((c) => {
      const voterIds = voteMap.get(c.id) ?? [];
      return { ...c, voterIds, voteCount: voterIds.length };
    })
    .sort((a, b) => b.voteCount - a.voteCount || a.penaltyScore - b.penaltyScore);
}
