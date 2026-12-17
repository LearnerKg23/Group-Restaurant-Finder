import type { Circle2D, GeoCircle, LatLng, Point2D } from './types';

const METERS_PER_DEGREE_LAT = 111_320;
const EARTH_RADIUS_METERS = 6_371_000;
const EPSILON = 1e-6;

/**
 * Exact great-circle distance between two GPS coordinates in meters.
 */
export function haversineMeters(a: LatLng, b: LatLng): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;

  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(h));
}

/**
 * Projects GPS coordinates onto a flat local tangent plane (in meters)
 * centered at the group's average lat/lng so 2D circle geometry is accurate.
 */
export function projectToLocalMeters(coords: LatLng[]): {
  points: Point2D[];
  origin: LatLng;
  metersPerDegLng: number;
} {
  const origin: LatLng = {
    lat: coords.reduce((sum, p) => sum + p.lat, 0) / coords.length,
    lng: coords.reduce((sum, p) => sum + p.lng, 0) / coords.length,
  };

  const cosLat = Math.max(Math.abs(Math.cos((origin.lat * Math.PI) / 180)), 1e-6);
  const metersPerDegLng = METERS_PER_DEGREE_LAT * cosLat;

  const points = coords.map((c) => ({
    x: (c.lng - origin.lng) * metersPerDegLng,
    y: (c.lat - origin.lat) * METERS_PER_DEGREE_LAT,
  }));

  return { points, origin, metersPerDegLng };
}

export function unprojectFromLocalMeters(
  point: Point2D,
  origin: LatLng,
  metersPerDegLng: number
): LatLng {
  return {
    lat: origin.lat + point.y / METERS_PER_DEGREE_LAT,
    lng: origin.lng + point.x / metersPerDegLng,
  };
}

function distance2D(a: Point2D, b: Point2D): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function isInsideCircle(circle: Circle2D, p: Point2D): boolean {
  return distance2D(circle.center, p) <= circle.radius + EPSILON;
}

function circleFromTwoPoints(a: Point2D, b: Point2D): Circle2D {
  return {
    center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    radius: distance2D(a, b) / 2,
  };
}

function circleFromThreePoints(a: Point2D, b: Point2D, c: Point2D): Circle2D {
  // Check if any 2-point diameter circle already encloses the 3rd point
  // (handles obtuse triangles and collinear points cleanly).
  const ab = circleFromTwoPoints(a, b);
  if (isInsideCircle(ab, c)) return ab;
  const ac = circleFromTwoPoints(a, c);
  if (isInsideCircle(ac, b)) return ac;
  const bc = circleFromTwoPoints(b, c);
  if (isInsideCircle(bc, a)) return bc;

  // Translate `a` to the origin (0, 0) for numerical stability.
  const bx = b.x - a.x;
  const by = b.y - a.y;
  const cx = c.x - a.x;
  const cy = c.y - a.y;

  const d = 2 * (bx * cy - by * cx);
  if (Math.abs(d) < 1e-9) {
    // Collinear fallback: return the largest pair diameter circle.
    return [ab, ac, bc].reduce((best, cur) => (cur.radius > best.radius ? cur : best));
  }

  const bSq = bx * bx + by * by;
  const cSq = cx * cx + cy * cy;
  const ux = (cy * bSq - by * cSq) / d;
  const uy = (bx * cSq - cx * bSq) / d;

  return {
    center: { x: a.x + ux, y: a.y + uy },
    radius: Math.hypot(ux, uy),
  };
}

function trivialCircle(boundary: Point2D[]): Circle2D {
  if (boundary.length === 0) return { center: { x: 0, y: 0 }, radius: 0 };
  if (boundary.length === 1) return { center: { ...boundary[0] }, radius: 0 };
  if (boundary.length === 2) return circleFromTwoPoints(boundary[0], boundary[1]);
  return circleFromThreePoints(boundary[0], boundary[1], boundary[2]);
}

/**
 * Welzl's recursive helper.
 * Operates on `points[0 .. n - 1]` with boundary constraint set `R` (|R| <= 3).
 */
function welzlRecursive(points: Point2D[], n: number, boundary: Point2D[]): Circle2D {
  if (n === 0 || boundary.length === 3) {
    return trivialCircle(boundary);
  }

  const p = points[n - 1];
  const candidate = welzlRecursive(points, n - 1, boundary);

  if (isInsideCircle(candidate, p)) {
    return candidate;
  }

  // `p` lies outside `candidate`, so `p` must lie on the boundary of the true MEC.
  return welzlRecursive(points, n - 1, [...boundary, p]);
}

/**
 * Computes the Minimum Enclosing Circle in O(n) expected time using Welzl's algorithm.
 */
export function welzlMEC2D(inputPoints: Point2D[]): Circle2D | null {
  if (inputPoints.length === 0) return null;

  // Fisher-Yates shuffle ensures O(n) expected time regardless of input ordering.
  const pts = inputPoints.map((p) => ({ ...p }));
  for (let i = pts.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pts[i], pts[j]] = [pts[j], pts[i]];
  }

  return welzlRecursive(pts, pts.length, []);
}

/**
 * Computes the geographic Minimum Enclosing Circle for a list of GPS coordinates.
 * Minimizes the worst-case straight-line distance any member travels (minimax fairness).
 */
export function computeWelzlGeoCircle(coords: LatLng[]): GeoCircle | null {
  if (coords.length === 0) return null;
  if (coords.length === 1) return { center: { ...coords[0] }, radiusMeters: 0 };

  const { points, origin, metersPerDegLng } = projectToLocalMeters(coords);
  const mec = welzlMEC2D(points);
  if (!mec) return null;

  return {
    center: unprojectFromLocalMeters(mec.center, origin, metersPerDegLng),
    radiusMeters: mec.radius,
  };
}

/**
 * Computes the Geometric Median via Weiszfeld's iterative algorithm.
 * Minimizes total sum of distances (useful when 1 outlier friend is very far away).
 * Uses max distance from median as the bounding circle radius for search visualization.
 */
export function computeGeometricMedianCircle(coords: LatLng[]): GeoCircle | null {
  if (coords.length === 0) return null;
  if (coords.length === 1) return { center: { ...coords[0] }, radiusMeters: 0 };

  const { points, origin, metersPerDegLng } = projectToLocalMeters(coords);
  let current: Point2D = { x: 0, y: 0 }; // Start at centroid

  for (let iter = 0; iter < 50; iter++) {
    let numX = 0;
    let numY = 0;
    let denom = 0;
    let exactMatch: Point2D | null = null;

    for (const p of points) {
      const d = distance2D(current, p);
      if (d < 1e-4) {
        exactMatch = p;
        break;
      }
      const w = 1 / d;
      numX += p.x * w;
      numY += p.y * w;
      denom += w;
    }

    if (exactMatch || denom === 0) break;

    const next: Point2D = { x: numX / denom, y: numY / denom };
    if (distance2D(current, next) < 0.01) {
      current = next;
      break;
    }
    current = next;
  }

  const maxRadius = Math.max(...points.map((p) => distance2D(current, p)));
  return {
    center: unprojectFromLocalMeters(current, origin, metersPerDegLng),
    radiusMeters: maxRadius,
  };
}
