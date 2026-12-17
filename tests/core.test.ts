import { describe, expect, it } from 'vitest';
import { computeFairnessMetrics, rankRestaurants } from '../src/lib/scoring';
import type { LatLng, Point2D, RestaurantCandidate } from '../src/lib/types';
import {
  computeGeometricMedianCircle,
  computeWelzlGeoCircle,
  haversineMeters,
  welzlMEC2D,
} from '../src/lib/welzl';

describe('Welzl Minimum Enclosing Circle (2D)', () => {
  it('returns null for empty input', () => {
    expect(welzlMEC2D([])).toBeNull();
  });

  it('handles single point with radius 0', () => {
    const circle = welzlMEC2D([{ x: 42, y: -17 }]);
    expect(circle).toEqual({ center: { x: 42, y: -17 }, radius: 0 });
  });

  it('handles duplicate identical points cleanly without NaN', () => {
    const pts: Point2D[] = [
      { x: 10, y: 20 },
      { x: 10, y: 20 },
      { x: 10, y: 20 },
    ];
    const circle = welzlMEC2D(pts)!;
    expect(circle.radius).toBeCloseTo(0, 6);
    expect(circle.center.x).toBeCloseTo(10, 6);
    expect(circle.center.y).toBeCloseTo(20, 6);
  });

  it('handles obtuse triangle using two farthest points instead of circumcircle', () => {
    // Points (-10, 0), (10, 0), and (0, 2): optimal circle is centered at (0, 0) with radius 10.
    const pts: Point2D[] = [
      { x: -10, y: 0 },
      { x: 10, y: 0 },
      { x: 0, y: 2 },
    ];
    const circle = welzlMEC2D(pts)!;
    expect(circle.center.x).toBeCloseTo(0, 4);
    expect(circle.center.y).toBeCloseTo(0, 4);
    expect(circle.radius).toBeCloseTo(10, 4);
  });

  it('handles collinear points along a straight line', () => {
    const pts: Point2D[] = [
      { x: 0, y: 0 },
      { x: 3, y: 4 },
      { x: 6, y: 8 },
      { x: 9, y: 12 },
    ];
    const circle = welzlMEC2D(pts)!;
    expect(circle.center.x).toBeCloseTo(4.5, 4);
    expect(circle.center.y).toBeCloseTo(6, 4);
    expect(circle.radius).toBeCloseTo(7.5, 4);
  });

  it('encloses every point in random stress tests', () => {
    for (let trial = 0; trial < 20; trial++) {
      const pts: Point2D[] = Array.from({ length: 30 }, (_, idx) => ({
        x: Math.sin(idx * 17 + trial) * 5000,
        y: Math.cos(idx * 31 + trial) * 5000,
      }));
      const circle = welzlMEC2D(pts)!;
      for (const p of pts) {
        const d = Math.hypot(p.x - circle.center.x, p.y - circle.center.y);
        expect(d).toBeLessThanOrEqual(circle.radius + 1e-4);
      }
    }
  });
});

describe('Geographic MEC & Geometric Median', () => {
  const sfPoints: LatLng[] = [
    { lat: 37.7749, lng: -122.4194 },
    { lat: 37.7897, lng: -122.4014 },
    { lat: 37.7644, lng: -122.4337 },
  ];

  it('encloses all San Francisco GPS coordinates within radiusMeters', () => {
    const circle = computeWelzlGeoCircle(sfPoints)!;
    expect(circle.radiusMeters).toBeGreaterThan(1000);
    for (const p of sfPoints) {
      const dist = haversineMeters(circle.center, p);
      expect(dist).toBeLessThanOrEqual(circle.radiusMeters + 25); // local projection tolerance
    }
  });

  it('keeps Geometric Median closer to dense cluster when 1 outlier exists', () => {
    const withOutlier: LatLng[] = [
      { lat: 37.7749, lng: -122.4194 },
      { lat: 37.7755, lng: -122.418 },
      { lat: 37.774, lng: -122.42 },
      { lat: 37.55, lng: -122.27 }, // ~28km away outlier
    ];

    const mec = computeWelzlGeoCircle(withOutlier)!;
    const median = computeGeometricMedianCircle(withOutlier)!;

    const mecToCluster = haversineMeters(mec.center, withOutlier[0]);
    const medianToCluster = haversineMeters(median.center, withOutlier[0]);
    expect(medianToCluster).toBeLessThan(mecToCluster);
  });
});

describe('Fairness Scoring Engine', () => {
  it('ranks balanced travel times higher than lopsided ones with same mean', () => {
    const balanced = computeFairnessMetrics({ a: 15, b: 16, c: 14 });
    const lopsided = computeFairnessMetrics({ a: 2, b: 2, c: 41 });

    expect(balanced.meanEta).toBe(15);
    expect(lopsided.meanEta).toBe(15);
    expect(balanced.fairnessScore).toBeGreaterThan(lopsided.fairnessScore);
    expect(balanced.penaltyScore).toBeLessThan(lopsided.penaltyScore);
  });

  it('sorts candidates ascending by penaltyScore', () => {
    const mk = (id: string, etas: Record<string, number>): RestaurantCandidate => ({
      id,
      name: id,
      cuisine: 'Italian',
      category: 'italian',
      location: { lat: 0, lng: 0 },
      etasMinutes: etas,
      ...computeFairnessMetrics(etas),
    });

    const ranked = rankRestaurants([
      mk('unfair', { a: 2, b: 40 }),
      mk('fair', { a: 14, b: 16 }),
    ]);
    expect(ranked[0].id).toBe('fair');
  });
});
