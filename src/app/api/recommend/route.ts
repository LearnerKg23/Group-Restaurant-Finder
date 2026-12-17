import { NextRequest, NextResponse } from 'next/server';
import { computeFairnessMetrics, rankRestaurants } from '@/lib/scoring';
import type {
  CuisineFilter,
  LatLng,
  Member,
  RestaurantCandidate,
  TravelMode,
} from '@/lib/types';
import { haversineMeters } from '@/lib/welzl';

interface CacheEntry {
  expiresAt: number;
  restaurants: RestaurantCandidate[];
}

const CACHE_TTL_MS = 5 * 60 * 1000;
const recommendCache = new Map<string, CacheEntry>();

const OSRM_PROFILE: Record<TravelMode, string> = {
  driving: 'driving',
  walking: 'foot',
  cycling: 'bike',
};

const FALLBACK_SPEED_MPM: Record<TravelMode, number> = {
  driving: 550, // ~33 km/h urban driving with road detour factor
  cycling: 230, // ~14 km/h
  walking: 78, // ~4.7 km/h
};

function categorizeOsmPlace(tags: Record<string, string | undefined>): {
  category: CuisineFilter;
  cuisineLabel: string;
} {
  const amenity = (tags.amenity || '').toLowerCase();
  const rawCuisine = (tags.cuisine || '').toLowerCase();

  if (amenity === 'cafe' || rawCuisine.includes('coffee') || rawCuisine.includes('cafe')) {
    return { category: 'cafe', cuisineLabel: tags.cuisine || 'Cafe' };
  }
  if (amenity === 'fast_food' || rawCuisine.includes('burger') || rawCuisine.includes('sandwich')) {
    return { category: 'fast_food', cuisineLabel: tags.cuisine || 'Quick Bites' };
  }
  if (rawCuisine.includes('italian') || rawCuisine.includes('pizza') || rawCuisine.includes('pasta')) {
    return { category: 'italian', cuisineLabel: tags.cuisine || 'Italian' };
  }
  if (rawCuisine.includes('indian') || rawCuisine.includes('curry') || rawCuisine.includes('biryani')) {
    return { category: 'indian', cuisineLabel: tags.cuisine || 'Indian' };
  }
  if (
    rawCuisine.includes('asian') ||
    rawCuisine.includes('chinese') ||
    rawCuisine.includes('japanese') ||
    rawCuisine.includes('sushi') ||
    rawCuisine.includes('thai') ||
    rawCuisine.includes('korean')
  ) {
    return { category: 'asian', cuisineLabel: tags.cuisine || 'Asian' };
  }
  if (rawCuisine.includes('mexican') || rawCuisine.includes('taco') || rawCuisine.includes('burrito')) {
    return { category: 'mexican', cuisineLabel: tags.cuisine || 'Mexican' };
  }

  return {
    category: 'all',
    cuisineLabel: tags.cuisine ? tags.cuisine.replace(/;/g, ', ') : 'Restaurant',
  };
}

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

async function fetchFromPhotonFallback(
  center: LatLng,
  radiusMeters: number
): Promise<
  Array<{
    id: string;
    name: string;
    cuisine: string;
    category: CuisineFilter;
    address?: string;
    location: LatLng;
  }>
> {
  const queries = ['restaurant', 'cafe'];
  const results = await Promise.all(
    queries.map(async (q) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const url = `https://photon.komoot.io/api/?q=${q}&lat=${center.lat}&lon=${center.lng}&limit=20`;
        const res = await fetch(url, {
          headers: { Accept: 'application/json', 'User-Agent': 'GroupRestaurantFinder/1.0' },
          signal: controller.signal,
        });
        if (!res.ok) return [];
        const data = await res.json();
        const features: Array<{
          geometry?: { coordinates?: [number, number] };
          properties?: Record<string, string | number | undefined>;
        }> = data.features || [];

        return features
          .map((f) => {
            const coords = f.geometry?.coordinates;
            const props = f.properties || {};
            const name = typeof props.name === 'string' ? props.name : '';
            if (!coords || !name) return null;
            const location = { lat: coords[1], lng: coords[0] };
            if (haversineMeters(center, location) > Math.max(radiusMeters, 5000)) {
              return null;
            }
            const osmValue = typeof props.osm_value === 'string' ? props.osm_value : q;
            const { category, cuisineLabel } = categorizeOsmPlace({
              amenity: osmValue,
              cuisine: typeof props.cuisine === 'string' ? props.cuisine : undefined,
            });
            const street = [props.housenumber, props.street].filter(Boolean).join(' ');
            return {
              id: `photon_${props.osm_id ?? `${location.lat.toFixed(5)}_${location.lng.toFixed(5)}`}`,
              name,
              cuisine: cuisineLabel,
              category,
              address: street || (typeof props.district === 'string' ? props.district : undefined),
              location,
            };
          })
          .filter((x): x is NonNullable<typeof x> => x !== null);
      } catch {
        return [];
      } finally {
        clearTimeout(timer);
      }
    })
  );

  const deduped = new Map<string, (typeof results)[number][number]>();
  for (const list of results) {
    for (const item of list) {
      deduped.set(item.name.toLowerCase(), item);
    }
  }
  return Array.from(deduped.values());
}

async function fetchOverpassPlaces(
  center: LatLng,
  radiusMeters: number
): Promise<
  Array<{
    id: string;
    name: string;
    cuisine: string;
    category: CuisineFilter;
    address?: string;
    location: LatLng;
  }>
> {
  const query = `[out:json][timeout:8];(
    node["amenity"~"restaurant|cafe|fast_food"]["name"](around:${radiusMeters},${center.lat},${center.lng});
    way["amenity"~"restaurant|cafe|fast_food"]["name"](around:${radiusMeters},${center.lat},${center.lng});
  );out center 60;`;

  let lastError: Error | null = null;

  for (const endpoint of OVERPASS_ENDPOINTS) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded; charset=UTF-8',
          Accept: 'application/json, text/plain, */*',
          'User-Agent': 'GroupRestaurantFinder/1.0 (https://github.com/LearnerKg23/Group-Restaurant-Finder)',
        },
        body: `data=${encodeURIComponent(query)}`,
        signal: controller.signal,
      });
      if (!res.ok) {
        lastError = new Error(`Overpass HTTP ${res.status}`);
        continue;
      }
      const data = await res.json();
      const elements: Array<{
        id: number;
        type: string;
        lat?: number;
        lon?: number;
        center?: { lat: number; lon: number };
        tags?: Record<string, string>;
      }> = data.elements || [];

      return elements
        .map((el) => {
          const lat = el.lat ?? el.center?.lat;
          const lng = el.lon ?? el.center?.lon;
          const tags = el.tags || {};
          if (lat === undefined || lng === undefined || !tags.name) return null;
          const { category, cuisineLabel } = categorizeOsmPlace(tags);
          const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
          return {
            id: `${el.type}_${el.id}`,
            name: tags.name,
            cuisine: cuisineLabel,
            category,
            address: street || tags['addr:suburb'] || undefined,
            location: { lat, lng },
          };
        })
        .filter((x): x is NonNullable<typeof x> => x !== null);
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Overpass mirror failed');
    } finally {
      clearTimeout(timer);
    }
  }

  // Fallback to Komoot Photon (OpenStreetMap) if Overpass mirrors reject serverless IP or time out
  const photonPlaces = await fetchFromPhotonFallback(center, radiusMeters);
  if (photonPlaces.length > 0) return photonPlaces;

  throw lastError ?? new Error('Unable to reach OpenStreetMap restaurant services');
}

async function fetchOsrmMatrixForMode(
  modeMembers: Member[],
  candidates: Array<{ location: LatLng }>,
  mode: TravelMode
): Promise<number[][] | null> {
  if (modeMembers.length === 0 || candidates.length === 0) return [];
  const profile = OSRM_PROFILE[mode];
  const allCoords = [
    ...modeMembers.map((m) => `${m.location.lng},${m.location.lat}`),
    ...candidates.map((c) => `${c.location.lng},${c.location.lat}`),
  ].join(';');

  const sources = modeMembers.map((_, idx) => idx).join(';');
  const destinations = candidates
    .map((_, idx) => modeMembers.length + idx)
    .join(';');

  const url = `https://router.project-osrm.org/table/v1/${profile}/${allCoords}?sources=${sources}&destinations=${destinations}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);

  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const json = await res.json();
    if (!Array.isArray(json.durations)) return null;
    return json.durations as number[][];
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      members: Member[];
      center: LatLng;
      radiusMeters: number;
      cuisineFilter?: CuisineFilter;
    };

    const { members, center, radiusMeters, cuisineFilter = 'all' } = body;
    if (!Array.isArray(members) || members.length === 0 || !center) {
      return NextResponse.json(
        { error: 'At least one member and a center coordinate are required.' },
        { status: 400 }
      );
    }

    const cacheKey = JSON.stringify({
      c: [center.lat.toFixed(3), center.lng.toFixed(3)],
      r: Math.round((radiusMeters || 1500) / 250) * 250,
      f: cuisineFilter,
      m: members
        .map((m) => `${m.id}:${m.location.lat.toFixed(3)},${m.location.lng.toFixed(3)},${m.travelMode}`)
        .sort(),
    });

    const cached = recommendCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json({ restaurants: cached.restaurants, cached: true });
    }

    // Stage 1: Spatial discovery around Welzl/Median center with auto-expansion
    const baseRadius = Math.max(900, Math.min(8000, Math.round(radiusMeters || 1500)));
    let rawPlaces = await fetchOverpassPlaces(center, baseRadius);
    if (rawPlaces.length < 5) {
      rawPlaces = await fetchOverpassPlaces(center, Math.min(15000, baseRadius * 2));
    }

    const filtered =
      cuisineFilter === 'all'
        ? rawPlaces
        : rawPlaces.filter((p) => p.category === cuisineFilter);

    const topCandidates = (filtered.length > 0 ? filtered : rawPlaces)
      .sort(
        (a, b) =>
          haversineMeters(center, a.location) - haversineMeters(center, b.location)
      )
      .slice(0, 10);

    if (topCandidates.length === 0) {
      return NextResponse.json({ restaurants: [], cached: false });
    }

    // Stage 2: Travel-time matrix batched by travelMode (with Haversine fallback)
    const etasByCandidate: Record<string, number>[] = topCandidates.map(() => ({}));
    const modes: TravelMode[] = ['driving', 'walking', 'cycling'];

    await Promise.all(
      modes.map(async (mode) => {
        const group = members.filter((m) => m.travelMode === mode);
        if (group.length === 0) return;

        const matrix = await fetchOsrmMatrixForMode(group, topCandidates, mode);
        group.forEach((member, mIdx) => {
          topCandidates.forEach((cand, cIdx) => {
            const rawSec = matrix?.[mIdx]?.[cIdx];
            const minutes =
              typeof rawSec === 'number' && Number.isFinite(rawSec)
                ? Math.max(1, Math.round(rawSec / 60))
                : Math.max(
                    1,
                    Math.round(
                      (haversineMeters(member.location, cand.location) * 1.25) /
                        FALLBACK_SPEED_MPM[mode]
                    )
                  );
            etasByCandidate[cIdx][member.id] = minutes;
          });
        });
      })
    );

    // Stage 3: Fairness scoring & ranking
    const scored: RestaurantCandidate[] = topCandidates.map((cand, idx) => {
      const etasMinutes = etasByCandidate[idx];
      const metrics = computeFairnessMetrics(etasMinutes);
      return {
        id: cand.id,
        name: cand.name,
        cuisine: cand.cuisine,
        category: cand.category,
        address: cand.address,
        location: cand.location,
        etasMinutes,
        ...metrics,
      };
    });

    const ranked = rankRestaurants(scored);

    if (recommendCache.size > 100) {
      recommendCache.clear();
    }
    recommendCache.set(cacheKey, {
      expiresAt: Date.now() + CACHE_TTL_MS,
      restaurants: ranked,
    });

    return NextResponse.json({
      restaurants: ranked,
      cached: false,
      filterFallbackUsed: cuisineFilter !== 'all' && filtered.length === 0,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Recommendation error';
    return NextResponse.json(
      { error: `Could not fetch restaurants (${message}). Please try again.` },
      { status: 502 }
    );
  }
}
