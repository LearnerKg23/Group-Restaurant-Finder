'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  HelpCircle,
  Home,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import {
  ensureSignedIn,
  isFirebaseConfigured,
  subscribeToRoom,
  updateRoomSettings,
  upsertMember,
} from '@/lib/firebase';
import type {
  AlgorithmMode,
  CuisineFilter,
  LatLng,
  Member,
  Room,
  TravelMode,
  VoteRecord,
} from '@/lib/types';
import { computeGeometricMedianCircle, computeWelzlGeoCircle } from '@/lib/welzl';

const MapView = dynamic(() => import('@/components/MapView'), {
  ssr: false,
  loading: () => (
    <div className="flex h-full w-full items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950 text-sm text-zinc-400">
      Loading dark map canvas...
    </div>
  ),
});

const CUISINES: { value: CuisineFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'italian', label: 'Italian' },
  { value: 'indian', label: 'Indian' },
  { value: 'asian', label: 'Asian' },
  { value: 'mexican', label: 'Mexican' },
  { value: 'cafe', label: 'Cafe' },
  { value: 'fast_food', label: 'Quick Bites' },
];

export default function RoomPage() {
  const params = useParams<{ id: string }>();
  const roomId = (params?.id || 'DEMO').toUpperCase();

  const [uid, setUid] = useState<string>('');
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [votes, setVotes] = useState<VoteRecord[]>([]);

  const [displayName, setDisplayName] = useState('');
  const [travelMode, setTravelMode] = useState<TravelMode>('driving');
  const [addressQuery, setAddressQuery] = useState('');
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [activeTab, setActiveTab] = useState<'members' | 'restaurants'>('members');
  const [showCircle, setShowCircle] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const helpDialogRef = useRef<HTMLDialogElement | null>(null);

  // Sign in anonymously (or local UID) and subscribe to room updates
  useEffect(() => {
    let active = true;
    ensureSignedIn().then((id) => {
      if (!active) return;
      setUid(id);
      setDisplayName((prev) => prev || `Guest-${id.slice(-4).toUpperCase()}`);
    });

    const unsubscribe = subscribeToRoom(roomId, (data) => {
      if (!active) return;
      setRoom(data.room);
      setMembers(data.members);
      setVotes(data.votes);
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [roomId]);

  const currentMember = useMemo(
    () => members.find((m) => m.id === uid) ?? null,
    [members, uid]
  );

  const algorithmMode: AlgorithmMode = room?.algorithmMode ?? 'mec';
  const cuisineFilter: CuisineFilter = room?.cuisineFilter ?? 'all';

  const circle = useMemo(() => {
    const coords = members.map((m) => m.location);
    return algorithmMode === 'median'
      ? computeGeometricMedianCircle(coords)
      : computeWelzlGeoCircle(coords);
  }, [members, algorithmMode]);

  const saveLocation = async (location: LatLng, overrideMode?: TravelMode) => {
    if (!uid) return;
    await upsertMember(roomId, {
      id: uid,
      name: displayName.trim() || `Guest-${uid.slice(-4).toUpperCase()}`,
      location,
      travelMode: overrideMode ?? travelMode,
      updatedAt: Date.now(),
    });
  };

  const handleUseGps = () => {
    if (!navigator.geolocation) {
      setStatusMsg('Geolocation is not supported in this browser.');
      return;
    }
    setStatusMsg('Detecting GPS location...');
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        await saveLocation({ lat: pos.coords.latitude, lng: pos.coords.longitude });
        setStatusMsg(null);
      },
      () => setStatusMsg('GPS permission denied. Click on the map or search an address.'),
      { timeout: 8000 }
    );
  };

  const handleAddressSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!addressQuery.trim()) return;
    setStatusMsg('Searching location...');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(addressQuery)}`
      );
      const data = await res.json();
      if (Array.isArray(data) && data.length > 0) {
        await saveLocation({ lat: Number(data[0].lat), lng: Number(data[0].lon) });
        setAddressQuery('');
        setStatusMsg(null);
      } else {
        setStatusMsg('Location not found. Try a neighborhood or city.');
      }
    } catch {
      setStatusMsg('Address lookup failed.');
    }
  };

  const handleCopyInvite = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setStatusMsg(`Share URL: ${window.location.href}`);
    }
  };

  return (
    <div className="flex h-screen w-full overflow-hidden bg-[#0f0f11] text-zinc-100">
      {/* Slim Left Icon Rail */}
      <nav
        aria-label="Primary"
        className="flex w-14 shrink-0 flex-col items-center justify-between border-r border-zinc-800/80 bg-[#141417] py-4"
      >
        <div className="flex flex-col items-center gap-3">
          <Link
            href="/"
            aria-label="Back to home"
            className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-400 hover:bg-emerald-400/25"
          >
            <Sparkles className="h-5 w-5" />
          </Link>

          <button
            type="button"
            onClick={() => setActiveTab('members')}
            aria-label="Members panel"
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
              activeTab === 'members'
                ? 'bg-zinc-100 text-zinc-950 shadow-md'
                : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
            }`}
          >
            <Users className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('restaurants')}
            aria-label="Restaurants panel"
            className={`flex h-9 w-9 items-center justify-center rounded-xl transition ${
              activeTab === 'restaurants'
                ? 'bg-zinc-100 text-zinc-950 shadow-md'
                : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100'
            }`}
          >
            <Utensils className="h-4 w-4" />
          </button>
        </div>

        <div className="flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => helpDialogRef.current?.showModal()}
            aria-label="How the algorithm works"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <HelpCircle className="h-4 w-4" />
          </button>
          <Link
            href="/"
            aria-label="Home"
            className="flex h-9 w-9 items-center justify-center rounded-xl text-zinc-400 hover:bg-zinc-800 hover:text-white"
          >
            <Home className="h-4 w-4" />
          </Link>
        </div>
      </nav>

      {/* Main Workspace */}
      <div className="flex flex-1 flex-col overflow-hidden p-3 sm:p-4">
        {/* Top Telemetry Pill Bar */}
        <header className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-300">
              Members <strong className="ml-1 text-white">{members.length}</strong>
            </span>
            <span className="rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-300">
              Radius{' '}
              <strong className="ml-1 text-amber-400">
                {circle ? `${(circle.radiusMeters / 1000).toFixed(2)} km` : '—'}
              </strong>
            </span>
            <span className="rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-300">
              Votes <strong className="ml-1 text-emerald-400">{votes.length}</strong>
            </span>
            <span className="hidden sm:inline-flex rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-400">
              {isFirebaseConfigured ? 'Firestore Live' : 'Local Multi-Tab Sync'}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <form onSubmit={handleAddressSearch} className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
              <input
                type="text"
                aria-label="Search your starting address"
                value={addressQuery}
                onChange={(e) => setAddressQuery(e.target.value)}
                placeholder="Search starting address..."
                className="h-8 w-44 sm:w-56 rounded-full border border-zinc-800 bg-[#18181b] pl-8 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500"
              />
            </form>

            <button
              type="button"
              onClick={handleCopyInvite}
              className="flex h-8 items-center gap-1.5 rounded-full border border-zinc-700 bg-[#18181b] px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-zinc-400" />}
              <span>Room #{roomId}</span>
            </button>
          </div>
        </header>

        {/* Dashboard Title + Filter Row */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Group Dining Finder</h1>
            <p className="text-xs text-zinc-400">
              Click anywhere on the dark map to drop or move your pin
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="algo-select" className="sr-only">
              Meeting Point Algorithm
            </label>
            <select
              id="algo-select"
              value={algorithmMode}
              onChange={(e) =>
                updateRoomSettings(roomId, {
                  algorithmMode: e.target.value as AlgorithmMode,
                })
              }
              className="h-8 rounded-xl border border-zinc-800 bg-[#18181b] px-2.5 text-xs text-zinc-200"
            >
              <option value="mec">Welzl MEC (Minimax)</option>
              <option value="median">Geometric Median (Outlier Safe)</option>
            </select>

            <button
              type="button"
              role="switch"
              aria-checked={showCircle}
              onClick={() => setShowCircle((v) => !v)}
              className="flex items-center gap-2 rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-300"
            >
              <span>Show circle</span>
              <span
                className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                  showCircle ? 'bg-emerald-400 justify-end' : 'bg-zinc-700 justify-start'
                }`}
              >
                <span className="h-3 w-3 rounded-full bg-zinc-950" />
              </span>
            </button>

            <button
              type="button"
              role="switch"
              aria-checked={showRoutes}
              onClick={() => setShowRoutes((v) => !v)}
              className="flex items-center gap-2 rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-300"
            >
              <span>Show routes</span>
              <span
                className={`inline-flex h-4 w-7 items-center rounded-full p-0.5 transition ${
                  showRoutes ? 'bg-emerald-400 justify-end' : 'bg-zinc-700 justify-start'
                }`}
              >
                <span className="h-3 w-3 rounded-full bg-zinc-950" />
              </span>
            </button>
          </div>
        </div>

        {/* Cuisine Filter Pills */}
        <div className="mb-3 flex flex-wrap items-center gap-1.5">
          {CUISINES.map((c) => {
            const active = cuisineFilter === c.value;
            return (
              <button
                key={c.value}
                type="button"
                onClick={() => updateRoomSettings(roomId, { cuisineFilter: c.value })}
                className={`rounded-full px-3 py-1 text-xs font-medium transition ${
                  active
                    ? 'bg-zinc-100 text-zinc-950'
                    : 'border border-zinc-800 bg-[#18181b] text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {c.label}
              </button>
            );
          })}
        </div>

        {statusMsg && (
          <div className="mb-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-300">
            {statusMsg}
          </div>
        )}

        {/* Full-bleed Map Canvas + Floating Left HUD Card */}
        <main className="relative flex-1 overflow-hidden">
          <MapView
            members={members}
            currentMemberId={uid}
            circle={circle}
            showCircle={showCircle}
            showRoutes={showRoutes}
            onMapClick={(loc) => saveLocation(loc)}
          />

          <aside className="absolute left-3 top-3 bottom-10 z-[400] flex w-80 max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#18181b]/95 p-4 backdrop-blur-md shadow-2xl">
            <div className="mb-3 flex items-center justify-between border-b border-zinc-800 pb-2.5">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('members')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    activeTab === 'members'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Group ({members.length})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('restaurants')}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    activeTab === 'restaurants'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Restaurants
                </button>
              </div>
              <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                Live
              </span>
            </div>

            {activeTab === 'members' ? (
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1">
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
                  <label htmlFor="member-name" className="block text-[11px] font-medium text-zinc-400">
                    Your Name &amp; Travel Mode
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="member-name"
                      type="text"
                      maxLength={40}
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      onBlur={() => {
                        if (currentMember) saveLocation(currentMember.location);
                      }}
                      className="h-8 flex-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2.5 text-xs text-white"
                    />
                    <select
                      aria-label="Your travel mode"
                      value={travelMode}
                      onChange={(e) => {
                        const mode = e.target.value as TravelMode;
                        setTravelMode(mode);
                        if (currentMember) saveLocation(currentMember.location, mode);
                      }}
                      className="h-8 rounded-lg border border-zinc-700 bg-zinc-950 px-2 text-xs text-zinc-200"
                    >
                      <option value="driving">Drive</option>
                      <option value="walking">Walk</option>
                      <option value="cycling">Cycle</option>
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={handleUseGps}
                    className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-emerald-400/15 text-xs font-medium text-emerald-300 hover:bg-emerald-400/25"
                  >
                    <Navigation className="h-3.5 w-3.5" />
                    Drop Pin at My GPS
                  </button>
                </div>

                <ul className="space-y-1.5">
                  {members.length === 0 ? (
                    <li className="rounded-xl border border-dashed border-zinc-800 p-4 text-center text-xs text-zinc-500">
                      Click anywhere on the map or use GPS to place the first pin.
                    </li>
                  ) : (
                    members.map((m) => (
                      <li
                        key={m.id}
                        className="flex items-center justify-between rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-3 py-2 text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <MapPin className="h-3.5 w-3.5 text-emerald-400" />
                          <span className="font-medium text-zinc-100">
                            {m.name} {m.id === uid ? '(You)' : ''}
                          </span>
                        </div>
                        <span className="rounded-md bg-zinc-800 px-2 py-0.5 text-[10px] capitalize text-zinc-300">
                          {m.travelMode}
                        </span>
                      </li>
                    ))
                  )}
                </ul>
              </div>
            ) : (
              <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-zinc-400">
                <Compass className="h-6 w-6 text-amber-400" />
                <p>Restaurant discovery &amp; fairness ranking is coming in Milestone 4.</p>
              </div>
            )}
          </aside>
        </main>
      </div>

      {/* Native accessible Algorithm Info Dialog */}
      <dialog
        ref={helpDialogRef}
        aria-labelledby="algo-help-title"
        {...({ closedby: 'any' } as Record<string, string>)}
        className="m-auto w-full max-w-md rounded-2xl border border-zinc-800 bg-[#18181b] p-6 text-zinc-100 shadow-2xl"
      >
        <div className="mb-3 flex items-center justify-between">
          <h1 id="algo-help-title" className="text-base font-semibold text-white">
            How the Meeting Point Works
          </h1>
          <form method="dialog">
            <button
              type="submit"
              aria-label="Close dialog"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </form>
        </div>
        <div className="space-y-3 text-xs leading-relaxed text-zinc-300">
          <p>
            <strong className="text-emerald-400">1. Welzl&apos;s MEC (O(n) expected):</strong>{' '}
            Finds the smallest circle containing every friend&apos;s pin, minimizing the
            worst-case straight-line distance anyone has to travel.
          </p>
          <p>
            <strong className="text-amber-400">2. Geometric Median (Outlier Safe):</strong>{' '}
            Uses Weiszfeld&apos;s algorithm to minimize total travel distance—staying closer to
            the main group if one person is very far away.
          </p>
        </div>
      </dialog>
    </div>
  );
}
