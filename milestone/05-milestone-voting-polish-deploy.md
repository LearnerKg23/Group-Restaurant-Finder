# Milestone 5: Live Voting, Edge-Case Polish & Deployment

## 1. Goal
Complete the collaborative voting flow, harden every real-world edge case (outliers, empty results, mobile layout), and deploy the live app to Vercel.

---

## 2. Files Updated / Created in This Milestone
* `src/lib/welzl.ts` — Add optional **Geometric Median (Weiszfeld's algorithm)** mode for extreme outlier handling
* `src/app/room/[id]/page.tsx` — Live voting UI, Winner Banner, "Get Directions" links, mobile-friendly layout, loading/error states
* `README.md` — Concise project documentation, architecture diagram, complexity notes, and local setup guide

---

## 3. Core Concepts & Features Completed

### A. Live Voting & Tie-Breaking
* Each member can upvote their favorite shortlisted restaurants (synced via `rooms/{id}/votes/{placeId}` in Firestore).
* **Tie-breaking rule:** Sort candidates by `(voteCount DESC, fairnessScore DESC)`—so if two restaurants tie on votes, the fairer commute wins automatically.
* **Winner Card + Deep Links:** Clicking **"Get Directions"** opens `https://www.google.com/maps/dir/?api=1&destination={lat},{lng}` on any phone or desktop.

### B. Outlier Handling: Welzl MEC vs. Geometric Median Toggle
* **The Outlier Problem:** Suppose 3 friends are in downtown Seattle and 1 friend is 50 km away in Tacoma.
  * Welzl's MEC centers halfway between Seattle and Tacoma—potentially an industrial highway zone where 3 people now have to drive 25 km!
* **Our Solution (20 lines in `welzl.ts`):**
  * Add an optional **"Minimize Total Travel (Geometric Median)"** toggle alongside **"Minimize Max Distance (Welzl MEC)"**.
  * **Weiszfeld's algorithm** iteratively finds the point minimizing $\sum \|p_i - c\|$ (sum of distances), which naturally stays near the dense cluster while still pulling slightly toward the outlier.
  * Being able to toggle both algorithms live on the map makes your project an unforgettable demo!

### C. Floating Restaurant Detail Card & Edge Cases Hardened
* **Floating Detail Card (over the dark map):**
  * Header with restaurant name, cuisine/price/rating, and green fairness badge (e.g. `94% Fair`).
  * **Two side-by-side SVG radial gauges** (no heavy chart library needed—just clean 30-line SVG arcs):
    * **Fairness Score Gauge (`0–100`)**
    * **Avg ETA & Spread Gauge** (e.g., `14 min avg · ±2m spread`)
  * Amber callout bar listing each member's ETA (`Alice: 14m · Bob: 16m · Charlie: 12m`) + **Upvote** and **Directions** buttons.
* **Single user in room:** Shows a friendly prompt ("Share link to add friends") and searches right around that 1 user.
* **Overpass / OSRM timeout or rate limit:** Displays a clear retry banner without losing room state.
* **Zero restaurants matching cuisine filter:** Suggests clearing the cuisine filter or expanding radius.
* **Mobile UX:** Responsive layout—map on top (or toggleable Map/List tabs on small screens) and member/restaurant cards below.

### D. Deployment & Verification
1. Set Firebase public env vars (`NEXT_PUBLIC_FIREBASE_*`) in Vercel project settings.
2. Deploy `firestore.rules` to Firebase project.
3. Run `npx vitest run` and `npm run build` locally to confirm zero warnings/errors.
4. Test the live Vercel URL simultaneously on your Windows browser and your smartphone.

---

## 4. Final Interview Mastery Checklist
Before calling the project "done", verify you can answer all of these cleanly from memory:
1. **Architecture:** Walk through what happens from the moment a user drops a pin to the moment ranked restaurants appear on everyone's screen.
2. **Algorithms:** Compare **Centroid** vs. **Welzl's MEC** vs. **Geometric Median** (formulas, time complexity, pros/cons, outlier behavior).
3. **Geodesy:** Why projecting `(lat, lng)` to local meters matters and where it breaks down (global/polar scale vs. city scale).
4. **Systems & APIs:** How two-stage filtering + Table Matrix + TTL caching solves rate limits and latency.
5. **Real-Time & Security:** Why Firestore subcollections + Anonymous Auth + `arrayUnion` + Security Rules prevent race conditions and spoofing.
6. **Trade-offs:** What you would add next at scale (e.g., Redis cache instead of in-memory `Map`, Google Places / Foursquare for richer ratings & opening hours, Cloud Function TTL cleanup for expired rooms).
