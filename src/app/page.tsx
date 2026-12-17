'use client';

import dynamic from 'next/dynamic';
import { useMemo, useState } from 'react';
import { MapPin, Navigation, Search, Sparkles } from 'lucide-react';
import type { LatLng, Member } from '@/lib/types';
import { computeWelzlGeoCircle } from '@/lib/welzl';

const MapView = dynamic(() => import('@/components/MapView'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950 text-sm text-zinc-400">
      Loading dark map canvas...
    </div>
  ),
});

export default function HomePage() {
  const [members, setMembers] = useState<Member[]>([
    {
      id: 'demo-1',
      name: 'Alice',
      location: { lat: 37.7849, lng: -122.4094 },
      travelMode: 'driving',
      updatedAt: Date.now(),
    },
    {
      id: 'demo-2',
      name: 'Bob',
      location: { lat: 37.7644, lng: -122.4337 },
      travelMode: 'walking',
      updatedAt: Date.now(),
    },
  ]);
  const [query, setQuery] = useState('');
  const [geoStatus, setGeoStatus] = useState<string | null>(null);
  const [showCircle, setShowCircle] = useState(true);

  const circle = useMemo(
    () => computeWelzlGeoCircle(members.map((m) => m.location)),
    [members]
  );

  const addDemoPin = (location: LatLng, label?: string) => {
    setMembers((prev) => [
      ...prev,
      {
        id: `demo-${prev.length + 1}`,
        name: label ?? `Friend ${prev.length + 1}`,
        location,
        travelMode: 'driving',
        updatedAt: Date.now(),
      },
    ]);
  };

  const handleUseMyGps = () => {
    if (!navigator.geolocation) {
      setGeoStatus('Geolocation is not supported by this browser.');
      return;
    }
    setGeoStatus('Locating...');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        addDemoPin({ lat: pos.coords.latitude, lng: pos.coords.longitude }, 'You (GPS)');
        setGeoStatus(null);
      },
      () => {
        setGeoStatus('GPS denied or unavailable. Click anywhere on the map instead.');
      },
      { timeout: 8000 }
    );
  };

  const handleAddressSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) return;
    setGeoStatus('Searching address...');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        addDemoPin(
          { lat: Number(data[0].lat), lng: Number(data[0].lon) },
          query.trim().slice(0, 18)
        );
        setQuery('');
        setGeoStatus(null);
      } else {
        setGeoStatus('Address not found. Try a city or landmark.');
      }
    } catch {
      setGeoStatus('Geocoding request failed.');
    }
  };

  return (
    <main className="flex h-screen flex-col bg-[#0f0f11] p-4 text-zinc-100">
      <header className="mb-3 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-zinc-800 bg-[#18181b] px-4 py-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-400">
            <Sparkles className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight">Group Restaurant Finder</h1>
            <p className="text-xs text-zinc-400">
              Interactive Welzl MEC Sandbox · Click map to add pins
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <form onSubmit={handleAddressSearch} className="flex items-center gap-1.5">
            <label htmlFor="address-search" className="sr-only">
              Search address
            </label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-zinc-500" />
              <input
                id="address-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search address or landmark..."
                className="h-8 w-52 rounded-xl border border-zinc-700 bg-zinc-900 pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </div>
            <button
              type="submit"
              className="h-8 rounded-xl bg-zinc-800 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              Add Pin
            </button>
          </form>

          <button
            type="button"
            onClick={handleUseMyGps}
            className="flex h-8 items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-900 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
          >
            <Navigation className="h-3.5 w-3.5 text-emerald-400" />
            Use GPS
          </button>

          <button
            type="button"
            aria-pressed={showCircle}
            onClick={() => setShowCircle((v) => !v)}
            className={`h-8 rounded-xl px-3 text-xs font-medium transition ${
              showCircle
                ? 'bg-emerald-400/20 text-emerald-300 border border-emerald-400/40'
                : 'bg-zinc-900 text-zinc-400 border border-zinc-700'
            }`}
          >
            MEC Circle: {showCircle ? 'ON' : 'OFF'}
          </button>
        </div>
      </header>

      {geoStatus && (
        <div className="mb-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
          {geoStatus}
        </div>
      )}

      <div className="relative flex-1">
        <MapView
          members={members}
          circle={circle}
          showCircle={showCircle}
          onMapClick={(loc) => addDemoPin(loc)}
        />

        {/* Floating live telemetry card */}
        <aside className="absolute left-4 top-4 z-[400] w-72 rounded-2xl border border-zinc-800 bg-[#18181b]/95 p-4 backdrop-blur-md shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Live MEC Telemetry
            </span>
            <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] font-medium text-emerald-400">
              {members.length} pins
            </span>
          </div>
          {circle && (
            <div className="space-y-1 text-xs text-zinc-300">
              <div className="flex justify-between">
                <span className="text-zinc-500">Optimal Center</span>
                <span className="font-mono">
                  {circle.center.lat.toFixed(4)}, {circle.center.lng.toFixed(4)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-zinc-500">Enclosing Radius</span>
                <span className="font-semibold text-amber-400">
                  {(circle.radiusMeters / 1000).toFixed(2)} km
                </span>
              </div>
            </div>
          )}
          <div className="mt-3 flex items-center justify-between border-t border-zinc-800 pt-2.5 text-xs">
            <span className="flex items-center gap-1 text-zinc-400">
              <MapPin className="h-3.5 w-3.5 text-emerald-400" />
              Click map to drop pins
            </span>
            <button
              type="button"
              onClick={() => setMembers((prev) => prev.slice(0, 1))}
              className="text-zinc-400 hover:text-white"
            >
              Reset
            </button>
          </div>
        </aside>
      </div>
    </main>
  );
}
