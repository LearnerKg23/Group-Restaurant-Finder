# Milestone 4: Two-Stage Recommendation & Fairness Engine

## 1. Goal
Combine the Welzl geometric meeting point with real-world restaurant discovery and actual travel times for every group member, ranked by a transparent fairness score.

---

## 2. Files Created / Updated in This Milestone
* `src/lib/scoring.ts` — Pure TypeScript fairness & quality ranking functions
* `src/app/api/recommend/route.ts` — Next.js Server Route orchestrating search, routing, caching, and scoring
* `src/app/room/[id]/page.tsx` — Wire "Find Restaurants" button + ranked results panel + per-member ETA breakdown
* `tests/core.test.ts` — Add unit tests for `scoring.ts`

---

## 3. Core Concepts Explained Bottom-to-Top

### A. Why a Two-Stage Pipeline?
If we fetched 50 restaurants around the center and requested individual routes from 5 members to all 50 restaurants, that would be $5 \times 50 = 250$ route lookups—slow and likely to get rate-limited!
Instead, `api/recommend/route.ts` runs **2 fast stages**:

1. **Stage 1 — Spatial Discovery (Overpass API / OpenStreetMap):**
   * Query restaurants/cafes within `searchRadius = clamp(welzlRadius, 800m, 8000m)` of `(center.lat, center.lng)`.
   * Apply cuisine/amenity filters (e.g., `amenity=restaurant|cafe|fast_food`).
   * **Empty-area fallback:** If fewer than 5 places are found, automatically double the search radius (up to 15 km) once.
   * Pre-sort candidates by closeness to the Welzl center and take the **top 10 candidates**.

2. **Stage 2 — Travel-Time Matrix (OSRM Table API):**
   * Call OSRM's `/table/v1/{profile}/...` endpoint with `sources` = all members and `destinations` = the 10 finalist restaurants.
   * That gives us an exact $N \times 10$ matrix of real road/path travel times in **1 single HTTP request per travel mode** (instead of 50 separate requests!).
   * *(If a member uses a different travel mode—e.g. Alice drives while Bob walks—we batch one Table request per active travel mode and merge the rows.)*

### B. The Fairness Scoring Formula (`src/lib/scoring.ts`)
For each candidate restaurant $r$ with member travel times $T = [t_1, t_2, \dots, t_n]$ (in minutes):
1. **Worst-case commute:** $t_{\max} = \max(T)$
2. **Average commute:** $\bar{t} = \frac{1}{n} \sum t_i$
3. **Commute imbalance (spread):** $\sigma = \sqrt{\frac{1}{n} \sum (t_i - \bar{t})^2}$

We compute a **penalty score (lower = better)**:
$$\text{penalty}(r) = 0.45 \cdot t_{\max} + 0.35 \cdot \sigma + 0.20 \cdot \bar{t}$$

And convert it to a readable **0–100 Fairness Score** for the UI so users immediately understand *why* a spot is #1 (e.g., *"92% Fair — Everyone arrives within 11–15 mins"*).

### C. Why Run This in `api/recommend/route.ts` (Server-Side)?
1. **API Key Protection:** If you ever swap Overpass/OSRM for Google Places or Foursquare, your secret API key stays on the server and is never visible in Browser DevTools.
2. **Rate-Limit & Timeout Control:** We attach an `AbortController` timeout (e.g., 8 seconds) and clean error responses if a free public API is slow.
3. **In-Memory Caching:** Cache responses in a server `Map` keyed by rounded center `(lat, lng)` + member positions + cuisine filter for 5 minutes—making repeated clicks instantaneous and avoiding API throttling.

---

## 4. Verification Checklist
* [ ] `scoring.ts` unit tests verify that a balanced spot (`[15, 16, 14]` min) outranks an imbalanced spot (`[2, 2, 41]` min) even though both have the same 15-minute average!
* [ ] Calling `POST /api/recommend` with 3 real city coordinates returns top restaurants with accurate per-member ETAs.
* [ ] Repeating the same query hits the server cache immediately.

---

## 5. Interview Q&A You Will Master
* **Q: Why does `[15, 16, 14]` beat `[2, 2, 41]` in your ranking even though both average 15 minutes?**
  * *A:* Pure average travel time ignores inequality. By weighting `max(t)` (45%) and standard deviation (35%) alongside mean time (20%), the algorithm penalizes lopsided trips and rewards spots where everyone arrives around the same time.
* **Q: How did you prevent hitting API rate limits or slow latency when computing routes for $N$ users and $M$ restaurants?**
  * *A:* First, I pre-filter to the top 10 spatial candidates near the Welzl center; second, I use a Distance/Table Matrix API grouped by travel mode to get $N \times M$ durations in $O(\text{modes})$ requests instead of $N \times M$ requests; third, I cache results server-side with a short TTL.
* **Q: Can you upgrade from OpenStreetMap data to Google Places later?**
  * *A:* Yes—all place fetching and routing sit behind one interface inside `api/recommend/route.ts`. Swapping the provider doesn't require touching `welzl.ts`, `scoring.ts`, `firebase.ts`, or the React UI.
