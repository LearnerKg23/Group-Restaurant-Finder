# Milestone 1: Project Setup & Core Geometry Engine

## 1. Goal
Build and mathematically verify the core recommendation geometry in pure TypeScript **before** adding any map UI, database, or external APIs.

---

## 2. Files Created in This Milestone
* `package.json`, `tsconfig.json`, `next.config.*` (via Next.js scaffold)
* `src/lib/types.ts` — Shared TypeScript data contracts
* `src/lib/welzl.ts` — Geodesic projection + Welzl's Minimum Enclosing Circle
* `tests/core.test.ts` — Automated unit tests for geometry edge cases

---

## 3. Core Concepts Explained Bottom-to-Top

### A. Why Can't We Run 2D Geometry Directly on `(lat, lng)`?
* Latitude and longitude are **angles on a sphere**, not flat grid coordinates.
* `1 degree` of latitude is always ~111.32 km, whereas `1 degree` of longitude shrinks as you move away from the equator:
  $$\Delta x \approx \Delta \text{lng} \cdot 111{,}320 \cdot \cos(\text{lat}_0)$$
  $$\Delta y \approx \Delta \text{lat} \cdot 111{,}320$$
* **Our solution:** Pick the centroid `(lat0, lng0)` of the group as a local origin `(0, 0)`, convert all points to `(x, y)` **in meters**, run Welzl's 2D circle math in meters, and convert the resulting circle center `(cx, cy)` back to `(lat, lng)`.
* For city/metro distances (up to ~100 km), this local equirectangular projection is accurate to within a fraction of a percent while keeping all circle math simple and fast.

### B. What Is a Minimum Enclosing Circle (MEC)?
* Given $n$ points on a 2D plane, the MEC is the **unique circle of smallest radius** that contains every point (either strictly inside or on the boundary).
* **Why MEC for group dining?** It gives **minimax fairness**: it minimizes the *maximum straight-line distance* any single member has to travel to reach the center.

### C. How Welzl's Algorithm Works ($O(n)$ Expected Time)
Instead of checking every pair and triplet of points ($O(n^3)$ brute force), Welzl's algorithm builds the circle incrementally:
1. **Shuffle** the input points randomly (Fisher-Yates shuffle). This guarantees $O(n)$ expected runtime regardless of input order.
2. Maintain two sets: remaining points $P$, and **boundary points** $R$ (points forced to lie on the circle's edge, $|R| \le 3$).
3. **Base cases** (when $P$ is empty or $|R| = 3$):
   * $|R| = 0$: Empty circle.
   * $|R| = 1$: Circle centered at $R_0$ with radius $0$.
   * $|R| = 2$: Diameter circle between $R_0$ and $R_1$ (center = midpoint, radius = half distance).
   * $|R| = 3$: Unique circumcircle passing through all 3 points (if collinear, fall back to the 2 farthest points).
4. **Recursive step:**
   * Pop point $p$ from $P$.
   * Recursively compute `D = welzl(P, R)`.
   * If $p$ is already inside or on `D`, return `D`!
   * Otherwise, $p$ **must** lie on the boundary of the true MEC, so recompute `welzl(P, R ∪ {p})`.

### D. Why Is It $O(n)$ Expected Time? (Backwards Analysis)
* When we add the $i$-th point after a random shuffle, the probability that it falls *outside* the previous circle (forcing a recursive rebuild) is at most $3 / i$, because a circle is defined by at most 3 boundary points.
* Summing that cost over $i = 1 \dots n$ gives $O(n)$ expected operations.
* *(Note on call stack: For huge $n$, recursion depth is $n$; for group sizes like $2 \dots 100$ or even $1{,}000$, recursion is safe, or we can write the outer loop iteratively / keep $n$ bounded.)*

---

## 4. Data Contracts (`src/lib/types.ts`)
Key types defined once and reused across frontend, backend, and tests:
* `LatLng`: `{ lat: number; lng: number }`
* `Point2D`: `{ x: number; y: number }`
* `Circle2D` / `GeoCircle`: `{ center: LatLng; radiusMeters: number }`
* `TravelMode`: `'driving' | 'walking' | 'cycling'`
* `Member`: `{ id: string; name: string; location: LatLng; travelMode: TravelMode; updatedAt: number }`
* `RestaurantCandidate`: `{ id: string; name: string; cuisine?: string; location: LatLng; etasMinutes: Record<string, number>; maxEta: number; meanEta: number; stdDevEta: number; fairnessScore: number }`
* `Room`: `{ id: string; createdAt: number; cuisineFilter: string; mode: 'mec' | 'median' }`

---

## 5. Edge Cases to Test in `tests/core.test.ts`
1. **0 points:** Returns `null`.
2. **1 point:** Center = that point, `radiusMeters = 0`.
3. **2 identical points:** Radius = `0` (no `NaN` or division by zero).
4. **3 points forming an obtuse triangle:** True MEC uses the **2 farthest points** as diameter, NOT the 3-point circumcircle! (Welzl handles this naturally because the 3rd point is inside the 2-point circle, or collinear fallback catches degenerate triangles.)
5. **Collinear points** (e.g., 5 points along a straight street): Circumcircle determinant is `0`; fallback returns the circle spanning the two endpoints.
6. **Random stress test (e.g., 50 points):** Verify every single point has `distance(center, p) <= radius + 1e-6`, and verify radius matches brute-force MEC on small $n$ ($n \le 12$).

---

## 6. Verification Checklist
* [ ] `npm run build` compiles TypeScript cleanly.
* [ ] `npx vitest run` passes 100% of geometry tests.

---

## 7. Interview Q&A You Will Master
* **Q: Why didn't you just average everyone's latitude and longitude (centroid)?**
  * *A:* The arithmetic mean minimizes sum of squared distances, which can leave one far-away friend with a very long commute. Welzl's MEC minimizes the **maximum** distance anyone travels (minimax fairness) and directly gives us a bounding search radius. (Later in Milestone 5, we also compare it with the Geometric Median for outlier handling.)
* **Q: What happens if 3 points are on a straight line when computing the circumcircle?**
  * *A:* The determinant in the circumcircle formula becomes `0` (division by zero). We detect `Math.abs(d) < EPSILON` and return the smallest 2-point diameter circle among the 3 pairs.
* **Q: What is the time and space complexity of your Welzl implementation?**
  * *A:* $O(n)$ expected time (worst-case $O(n^2)$ if unshuffled, prevented by Fisher-Yates shuffle) and $O(n)$ stack/array space.
