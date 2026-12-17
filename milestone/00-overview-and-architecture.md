# Group Restaurant Finder — Project Overview & Architecture

## 1. What We Are Building
**Group Restaurant Finder** is a real-time web application that helps a group of friends in different locations find the **fairest, highest-quality restaurant** to meet at—and vote on it live.

Instead of guessing neighborhoods in a group chat, one person creates a room link, shares it, and everyone drops their location, travel mode, and preferences. The app computes an optimal meeting point using **Welzl's Minimum Enclosing Circle ($O(n)$ expected time)**, searches nearby restaurants, calculates real travel times for every person, ranks restaurants by fairness, and lets the group vote in real time.

---

## 2. Why Web (Instead of iOS-Only)
* **Zero install friction:** Anyone (iPhone, Android, laptop) joins via a single link (`/room/abc123`).
* **Windows-friendly development:** Runs natively on Windows using Node.js, Next.js, and any browser.
* **Cross-platform demo:** Easy to host live on Vercel and test from your phone + laptop simultaneously.

---

## 3. Minimal "Anti-Bloat" File Blueprint (~11 Core Files)
This project is intentionally structured with minimal files so you can read and understand **every single line**:

```text
GroupRestaurantFinder/
├── milestone/                     # Documentation & learning roadmap (this folder)
├── src/
│   ├── lib/
│   │   ├── types.ts               # All TypeScript interfaces (Point, Circle, Member, Restaurant, Room)
│   │   ├── welzl.ts               # Lat/Lng projection + Welzl's MEC algorithm (O(n) expected)
│   │   ├── scoring.ts             # Travel-time fairness & quality scoring formula
│   │   └── firebase.ts            # Firebase init + 5 clean Firestore helper functions
│   ├── components/
│   │   └── MapView.tsx            # Interactive Leaflet map (pins, Welzl circle, restaurant markers)
│   └── app/
│       ├── layout.tsx             # Global layout & styles
│       ├── page.tsx               # Landing page: Create Room or Join by Code
│       ├── room/[id]/page.tsx     # Main Room UI (members, filters, ranked restaurants, voting)
│       └── api/recommend/route.ts # Server endpoint: fetch restaurants + travel times + cache + score
├── tests/
│   └── core.test.ts               # Unit tests for Welzl's MEC & fairness scoring
└── firestore.rules                # Firestore access control rules
```

---

## 4. Visual Design Direction (Dark Operations-Style Map HUD)
The final UI uses a **matte dark-mode map-first dashboard** inspired by modern telemetry/operations interfaces:
* **Color Palette:** Deep obsidian background (`#0F0F11`), elevated dark slate cards (`#18181B`) with `1px` subtle borders (`#27272A`), warm amber (`#EAB308`) for routes/MEC highlights, and mint green (`#4ADE80`) for active toggles & high fairness badges.
* **Dark Map Canvas:** Leaflet configured with **CartoDB Dark Matter** (`dark_all`) tiles (100% free, zero API key) so the map blends seamlessly with the dark UI.
* **Layout Structure:**
  1. **Slim Left Icon Rail:** Brand mark + quick view switchers (Dashboard, Members, Restaurants, Algorithm Info/Help).
  2. **Top Live Telemetry Bar:** Compact status pills (`Members`, `MEC Radius`, `Top Fairness`, `Avg ETA`, `Algorithm`) + Search bar (`⌘K`) + Room badge / Copy Invite Link.
  3. **Filter & Toggle Header:** Cuisine/status filter pills with counts + mint green switches (`Show MEC Circle`, `Show Routes`).
  4. **Full-Bleed Map + Floating Glass Card:** Selected/top restaurant detail card floats over the left side of the map featuring radial gauges (**Fairness Score** & **ETA Spread**), per-member ETA bar, and live Vote / Directions actions.

---

## 5. Tech Stack & Why Each Tool Was Chosen

| Layer | Choice | Why This Choice | Alternative (Swap-In) |
| :--- | :--- | :--- | :--- |
| **App Framework** | **Next.js (App Router) + TypeScript** | Gives both React UI and backend API routes (`/api/recommend`) in one repo. | Vite + Express |
| **Styling** | **Tailwind CSS** | Fast, responsive mobile-first UI without separate CSS files. | CSS Modules |
| **Map UI** | **Leaflet + OpenStreetMap** | 100% free, zero API key or credit card needed. | Google Maps JS / Mapbox |
| **Place Search** | **Overpass API (OpenStreetMap)** | Free restaurant search by radius & tags; isolated in 1 server file. | Google Places / Foursquare |
| **Travel Times** | **OSRM Table API** | Free travel-time matrix (`N members x M restaurants`) in 1 request. | Google Routes / OpenRouteService |
| **Real-Time DB** | **Firebase Firestore + Anonymous Auth** | Instant live updates via `onSnapshot` without writing a WebSocket server. | Supabase Realtime |
| **Testing** | **Vitest** | Fast TypeScript unit testing for geometry and scoring logic. | Jest |
| **Hosting** | **Vercel** | Zero-config deployment for Next.js. | Netlify / Render |

---

## 6. End-to-End Data Flow

```text
[User Browser]
   │
   ├──► (1) Writes own pin / travelMode / vote ──► [Firebase Firestore]
   │                                                      │
   ◄── (2) Live updates via onSnapshot() ◄────────────────┘
   │
   ├──► (3) Runs welzlMEC(memberCoords) locally ──► Draws Circle + Center instantly
   │
   └──► (4) Clicks "Find Restaurants" ──► POST /api/recommend
                                                │
                                    ┌───────────┴───────────┐
                                    ▼                       ▼
                            [Overpass API]            [OSRM Table API]
                         (Find candidates)         (Real travel times)
                                    └───────────┬───────────┘
                                                ▼
                                        [scoring.ts + Cache]
                                                │
                                                ▼
                                    Ranked Restaurants + ETAs
```

---

## 7. Milestone Index
1. **[01-milestone-geometry-core.md](./01-milestone-geometry-core.md)** — Project setup, TypeScript types, geodesic projection, Welzl's MEC algorithm, unit tests.
2. **[02-milestone-interactive-map.md](./02-milestone-interactive-map.md)** — Client-side Leaflet map, GPS + manual pin + address search, live circle drawing.
3. **[03-milestone-realtime-rooms.md](./03-milestone-realtime-rooms.md)** — Firebase Anonymous Auth, Firestore schema, real-time `onSnapshot` sync, Security Rules.
4. **[04-milestone-recommendations-scoring.md](./04-milestone-recommendations-scoring.md)** — Two-stage recommendation pipeline, Overpass + OSRM integration, caching, fairness scoring.
5. **[05-milestone-voting-polish-deploy.md](./05-milestone-voting-polish-deploy.md)** — Live voting, tie-breaking, outlier handling (Geometric Median), edge cases, Vercel deployment.
