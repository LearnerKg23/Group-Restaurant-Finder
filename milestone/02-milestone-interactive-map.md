# Milestone 2: Interactive Map & Live Circle Visualizer

## 1. Goal
Build a responsive, interactive map component on Windows where dropping pins immediately computes and draws the Welzl Minimum Enclosing Circle and optimal center in real time.

---

## 2. Files Created / Updated in This Milestone
* `src/app/layout.tsx` — Root HTML shell, Tailwind CSS, and Leaflet stylesheet
* `src/components/MapView.tsx` — Self-contained interactive Leaflet map component
* `src/app/page.tsx` — Temporary local sandbox mode (before adding Firebase rooms in Milestone 3)

---

## 3. Core Concepts Explained Bottom-to-Top

### A. Why Leaflet Needs Client-Only Rendering in Next.js (`ssr: false`)
* Next.js App Router renders components on the **server (Node.js)** first by default to generate HTML quickly.
* Leaflet (`leaflet`) directly accesses browser globals like `window` and `document` as soon as it is imported, which crashes on the Node.js server (`ReferenceError: window is not defined`).
* **Our solution:**
  1. Mark `MapView.tsx` with `'use client'`.
  2. Import `MapView` inside pages using `next/dynamic(() => import('@/components/MapView'), { ssr: false })` with a clean loading placeholder.

### B. Three Ways Users Can Set Their Location
Never rely solely on browser GPS! On Windows laptops/desktops, `navigator.geolocation` often uses Wi-Fi/IP triangulation, which can be off by several kilometers—or users may deny permission for privacy.
We support all three cleanly:
1. **Browser GPS Button:** Calls `navigator.geolocation.getCurrentPosition(...)` with clear error handling for permission denied / timeout.
2. **Click-on-Map Pin Drop:** Clicking anywhere on the map sets/moves your marker immediately (also acts as a privacy-preserving "approximate neighborhood" mode).
3. **Address / Neighborhood Search:** A lightweight search input querying OpenStreetMap's free **Nominatim** geocoding endpoint (`https://nominatim.openstreetmap.org/search?format=json&q=...`) with debouncing so we don't fire a request on every keystroke.

### C. Dark Operations HUD Styling & What `MapView.tsx` Draws
To match the sleek dark-mode map dashboard design cleanly without extra UI libraries:
* **Dark Map Tiles:** Use CartoDB Dark Matter (`https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png`) in Leaflet so roads and blocks appear in matte charcoal gray.
* **Map Layers Rendered:**
  * **Member Markers:** Custom glowing pins with soft halo rings and name + travel mode tooltips.
  * **Welzl Enclosing Circle:** Leaflet `<Circle center={[lat, lng]} radius={radiusMeters} />` with an amber/mint dashed stroke and subtle translucent fill (`Show MEC Circle` toggle).
  * **Optimal Meeting Center:** Glowing white/amber target marker at `circle.center`.
  * **Route Lines (`Show Routes` toggle):** Glowing amber polylines connecting each member to the currently selected restaurant.
  * **Restaurant Markers:** Numbered/highlighted dark badges; clicking one opens the floating restaurant detail card.
* **Floating Map Controls:** Right-edge vertical pill toolbar (Zoom `+`/`-`, Re-center on Welzl Circle, Layer toggle) + subtle bottom status hint (`Click map to move pin · Scroll to zoom`).
* **Auto-fit Bounds:** When members join or recommendations load, smoothly fit the map viewport (`map.fitBounds`) so everyone sees the full group without manual zooming.

---

## 4. Verification Checklist
* [ ] `localhost:3000` loads without SSR `window is not defined` errors.
* [ ] Clicking 1, 2, 3, 5 points on the map draws the enclosing circle live and updates its center.
* [ ] Address search pans the map and drops a pin accurately.
* [ ] GPS button works when allowed and shows a friendly message (not a crash) when blocked.

---

## 5. Interview Q&A You Will Master
* **Q: Why did you use `dynamic(..., { ssr: false })` for the map component?**
  * *A:* Next.js pre-renders components on the server where DOM APIs (`window`, `document`) don't exist. Since Leaflet binds directly to DOM APIs at module evaluation time, disabling SSR for `MapView` keeps server rendering intact for the rest of the page while loading the map safely in the browser.
* **Q: How did you handle geolocation privacy and desktop inaccuracies?**
  * *A:* Browser GPS is optional—users can search a nearby landmark or click a general neighborhood on the map instead of sharing their exact home coordinates.
