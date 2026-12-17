# Group Restaurant Finder

A dark-mode, real-time web application that helps groups find the **fairest restaurant** to meet at using **Welzl's Minimum Enclosing Circle ($O(n)$ expected time)**, **OSRM travel-time matrices**, and **live Firestore voting**.

## Highlights
- **Computational Geometry Core:** Converts GPS `(lat, lng)` coordinates to a local tangent-plane projection in meters and computes the minimax optimal center via **Welzl's MEC ($O(n)$ expected)**, with a **Geometric Median (Weiszfeld's algorithm)** toggle for extreme outliers.
- **Two-Stage Recommendation Engine:** Discovers nearby restaurants via OpenStreetMap Overpass API (with automatic radius expansion) and evaluates actual per-member travel times (`driving`, `walking`, `cycling`) via OSRM Table API with 5-minute server-side TTL caching.
- **Fairness Scoring:** Ranks restaurants by worst-case commute (45%), commute spread/std-dev (35%), and mean commute (20%)—so balanced commutes beat lopsided ones.
- **Real-Time Group Rooms:** Firebase Anonymous Auth + Firestore `onSnapshot` listeners + `firestore.rules` (with automatic Local Multi-Tab Sync fallback when `.env.local` is not configured).
- **Dark Operations-Style Map HUD:** Full-bleed CartoDB Dark Matter map with glowing member halos, dashed route overlays, SVG radial gauges, and live tie-broken voting.

## Minimal File Structure
```text
GroupRestaurantFinder/
├── milestone/                     # Step-by-step architecture & interview docs
├── src/
│   ├── lib/
│   │   ├── types.ts               # Shared TypeScript interfaces
│   │   ├── welzl.ts               # Local projection, Welzl MEC, Geometric Median, Haversine
│   │   ├── scoring.ts             # Fairness score & vote tie-breaking
│   │   └── firebase.ts            # Firebase Auth/Firestore + local multi-tab fallback
│   ├── components/
│   │   └── MapView.tsx            # Client-only Leaflet dark map & floating controls
│   └── app/
│       ├── layout.tsx             # Root dark theme & Leaflet CSS
│       ├── page.tsx               # Create / Join room landing page
│       ├── room/[id]/page.tsx     # Real-time group HUD, gauges, and live voting
│       └── api/recommend/route.ts # Server route: Overpass + OSRM + TTL cache + ranking
├── tests/
│   └── core.test.ts               # Unit tests for Welzl MEC, Median, and fairness scoring
└── firestore.rules                # Cloud Firestore Security Rules
```

## Quick Start (Windows / macOS / Linux)
1. Install dependencies:
   ```bash
   npm install
   ```
2. Run unit tests:
   ```bash
   npm test
   ```
3. Start the dev server:
   ```bash
   npm run dev
   ```
4. Open `http://localhost:3000`. Create a room, then open the same room URL in an incognito tab to test live multi-user sync immediately.

## Optional: Cloud Firebase & Vercel Deployment
1. Copy `.env.example` to `.env.local` and fill in your Firebase Web App config (`NEXT_PUBLIC_FIREBASE_*`).
2. Enable **Anonymous Authentication** and **Cloud Firestore** in the Firebase Console, then deploy `firestore.rules`.
3. Push to GitHub and import into **Vercel** with the same `NEXT_PUBLIC_FIREBASE_*` environment variables.
