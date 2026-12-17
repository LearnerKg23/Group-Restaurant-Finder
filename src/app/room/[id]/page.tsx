'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  Compass,
  Copy,
  ExternalLink,
  HelpCircle,
  Home,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  ThumbsUp,
  Trophy,
  Users,
  Utensils,
  X,
} from 'lucide-react';
import {
  ensureSignedIn,
  isFirebaseConfigured,
  subscribeToRoom,
  toggleVote,
  updateRoomSettings,
  upsertMember,
} from '@/lib/firebase';
import { sortWithVotes } from '@/lib/scoring';
import type {
  AlgorithmMode,
  CuisineFilter,
  LatLng,
  Member,
  RestaurantCandidate,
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

function RadialGauge({
  value,
  max,
  label,
  unit,
  badge,
  color,
}: {
  value: number;
  max: number;
  label: string;
  unit: string;
  badge: string;
  color: string;
}) {
  const pct = Math.max(0, Math.min(1, max > 0 ? value / max : 0));
  const r = 30;
  const c = 2 * Math.PI * r;
  const dashOffset = c * (1 - pct * 0.75);

  return (
    <div className="flex flex-col items-center rounded-xl border border-zinc-800 bg-zinc-950/75 p-2.5">
      <div className="mb-1 flex w-full items-center justify-between text-[10px]">
        <span className="text-zinc-400">{label}</span>
        <span className="rounded bg-zinc-800 px-1.5 py-0.5 font-medium" style={{ color }}>
          {badge}
        </span>
      </div>
      <div className="relative flex h-20 w-20 items-center justify-center">
        <svg viewBox="0 0 80 80" className="h-20 w-20 rotate-[135deg]" aria-hidden="true">
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            stroke="#27272a"
            strokeWidth="6"
            strokeDasharray={`${c * 0.75} ${c}`}
            strokeLinecap="round"
          />
          <circle
            cx="40"
            cy="40"
            r={r}
            fill="none"
            stroke={color}
            strokeWidth="6"
            strokeDasharray={`${c * 0.75} ${c}`}
            strokeDashoffset={dashOffset}
            strokeLinecap="round"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-sm font-bold text-white">{value}</span>
          <span className="text-[10px] text-zinc-400">{unit}</span>
        </div>
      </div>
    </div>
  );
}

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

  const [restaurants, setRestaurants] = useState<RestaurantCandidate[]>([]);
  const [selectedRestaurantId, setSelectedRestaurantId] = useState<string | null>(null);
  const [loadingRecs, setLoadingRecs] = useState(false);

  const [activeTab, setActiveTab] = useState<'members' | 'restaurants'>('members');
  const [panelCollapsed, setPanelCollapsed] = useState(false);
  const [showCircle, setShowCircle] = useState(true);
  const [showRoutes, setShowRoutes] = useState(true);
  const helpDialogRef = useRef<HTMLDialogElement | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    ensureSignedIn().then((id) => {
      if (!active) return;
      setUid(id);
      setDisplayName((prev) => prev || `Guest-${id.slice(-4).toUpperCase()}`);

      unsubscribe = subscribeToRoom(roomId, (data) => {
        if (!active) return;
        setRoom(data.room);
        setMembers(data.members);
        setVotes(data.votes);
      });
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

  const rankedWithVotes = useMemo(
    () => sortWithVotes(restaurants, votes),
    [restaurants, votes]
  );

  const selectedRestaurant = useMemo(
    () =>
      rankedWithVotes.find((r) => r.id === selectedRestaurantId) ??
      rankedWithVotes[0] ??
      null,
    [rankedWithVotes, selectedRestaurantId]
  );

  const leadingWinner = rankedWithVotes.find((r) => r.voteCount > 0) ?? null;
  const topFairness = rankedWithVotes[0]?.fairnessScore ?? null;
  const topAvgEta = rankedWithVotes[0]?.meanEta ?? null;
  const hasLargeSpread = Boolean(circle && circle.radiusMeters > 10000 && members.length >= 3);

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

  const handleFindRestaurants = useCallback(async () => {
    if (!circle || members.length === 0) {
      setStatusMsg('Drop at least 1 pin on the map before searching restaurants.');
      return;
    }
    setLoadingRecs(true);
    setStatusMsg(null);
    try {
      const res = await fetch('/api/recommend', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          members,
          center: circle.center,
          radiusMeters: circle.radiusMeters,
          cuisineFilter,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to fetch recommendations');

      const list: RestaurantCandidate[] = data.restaurants || [];
      setRestaurants(list);
      setSelectedRestaurantId(list[0]?.id ?? null);
      setActiveTab('restaurants');
      if (list.length === 0) {
        setStatusMsg('No restaurants found in this area. Try moving pins or widening search.');
      } else if (data.filterFallbackUsed) {
        setStatusMsg('No exact cuisine matches nearby—showing all nearby restaurants.');
      }
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Recommendation lookup failed.');
    } finally {
      setLoadingRecs(false);
    }
  }, [circle, cuisineFilter, members]);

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
              Top Match{' '}
              <strong className="ml-1 text-emerald-400">
                {topFairness !== null ? `${topFairness}%` : '—'}
              </strong>
            </span>
            <span className="hidden md:inline-flex rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-300">
              Avg ETA{' '}
              <strong className="ml-1 text-white">
                {topAvgEta !== null ? `${topAvgEta} min` : '—'}
              </strong>
            </span>
            <span className="hidden lg:inline-flex rounded-full border border-zinc-800 bg-[#18181b] px-3 py-1 text-xs text-zinc-400">
              {isFirebaseConfigured ? 'Firestore Live' : 'Local Multi-Tab'} · Votes:{' '}
              {votes.reduce((s, v) => s + v.voterIds.length, 0)}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <form onSubmit={handleAddressSearch} className="relative flex items-center">
              <Search className="pointer-events-none absolute left-3 h-3.5 w-3.5 text-zinc-500" />
              <input
                id="room-address-search"
                name="addressQuery"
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
              {copied ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-zinc-400" />
              )}
              <span>Room #{roomId}</span>
            </button>
          </div>
        </header>

        {/* Dashboard Title + Filter Row */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-white">Group Dining Finder</h1>
            <p className="text-xs text-zinc-400">
              Click map to drop pins, then run fairness discovery
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleFindRestaurants}
              disabled={loadingRecs || members.length === 0}
              className="flex h-8 items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {loadingRecs ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Compass className="h-3.5 w-3.5" />
              )}
              {loadingRecs ? 'Scoring...' : 'Find Restaurants'}
            </button>

            <label htmlFor="algo-select" className="sr-only">
              Meeting Point Algorithm
            </label>
            <select
              id="algo-select"
              name="algorithmMode"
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

        {hasLargeSpread && algorithmMode === 'mec' && (
          <div className="mb-2 flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs text-amber-200">
            <span>
              Large spread (&gt;10 km) detected—switch to Geometric Median to avoid pulling the center toward an outlier.
            </span>
            <button
              type="button"
              onClick={() => updateRoomSettings(roomId, { algorithmMode: 'median' })}
              className="shrink-0 rounded-lg bg-amber-400/20 px-2 py-0.5 text-[11px] font-medium text-amber-300 hover:bg-amber-400/30"
            >
              Switch
            </button>
          </div>
        )}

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
            algorithmMode={algorithmMode}
            restaurants={rankedWithVotes}
            selectedRestaurantId={selectedRestaurant?.id ?? null}
            showCircle={showCircle}
            showRoutes={showRoutes}
            onMapClick={(loc) => saveLocation(loc)}
            onSelectRestaurant={(id) => {
              setSelectedRestaurantId(id);
              setActiveTab('restaurants');
              setPanelCollapsed(false);
            }}
          />

          <aside
            className={`absolute left-3 top-3 z-[400] flex w-80 sm:w-[22rem] max-w-[calc(100%-1.5rem)] flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#18181b]/95 p-4 backdrop-blur-md shadow-2xl ${
              panelCollapsed ? 'h-auto' : 'bottom-10'
            }`}
          >
            <div className={`flex items-center justify-between ${panelCollapsed ? '' : 'mb-3 border-b border-zinc-800 pb-2.5'}`}>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('members');
                    setPanelCollapsed(false);
                  }}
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
                  onClick={() => {
                    setActiveTab('restaurants');
                    setPanelCollapsed(false);
                  }}
                  className={`rounded-lg px-2.5 py-1 text-xs font-medium ${
                    activeTab === 'restaurants'
                      ? 'bg-zinc-800 text-white'
                      : 'text-zinc-400 hover:text-zinc-200'
                  }`}
                >
                  Places ({rankedWithVotes.length})
                </button>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-medium text-emerald-400">
                  Live
                </span>
                <button
                  type="button"
                  onClick={() => setPanelCollapsed((v) => !v)}
                  aria-label={panelCollapsed ? 'Expand panel' : 'Collapse panel'}
                  className="flex h-6 w-6 items-center justify-center rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white"
                >
                  {panelCollapsed ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronUp className="h-3.5 w-3.5" />}
                </button>
              </div>
            </div>

            {!panelCollapsed && (activeTab === 'members' ? (
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1">
                <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-900/70 p-3">
                  <label
                    htmlFor="member-name"
                    className="block text-[11px] font-medium text-zinc-400"
                  >
                    Your Name &amp; Travel Mode
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="member-name"
                      name="displayName"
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
                      id="member-travel-mode"
                      name="travelMode"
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
              <div className="flex flex-1 flex-col gap-3 overflow-y-auto pr-1">
                {!selectedRestaurant ? (
                  <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-xs text-zinc-400">
                    <Compass className="h-6 w-6 text-amber-400" />
                    <p>Click &ldquo;Find Restaurants&rdquo; to discover &amp; score nearby spots.</p>
                  </div>
                ) : (
                  <>
                    {leadingWinner && (
                      <div className="flex items-center justify-between rounded-xl border border-emerald-400/35 bg-emerald-400/10 px-3 py-2 text-xs">
                        <div className="flex min-w-0 items-center gap-2">
                          <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
                          <span className="truncate font-medium text-emerald-200">
                            Leading: {leadingWinner.name} ({leadingWinner.voteCount} vote
                            {leadingWinner.voteCount === 1 ? '' : 's'})
                          </span>
                        </div>
                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${leadingWinner.location.lat},${leadingWinner.location.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-2 flex shrink-0 items-center gap-1 rounded-lg bg-emerald-400 px-2 py-1 text-[10px] font-semibold text-zinc-950 hover:bg-emerald-300"
                        >
                          Go <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    )}

                    {/* Floating Selected Restaurant Detail HUD */}
                    <div className="rounded-xl border border-zinc-800 bg-zinc-900/80 p-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h2 className="text-sm font-semibold text-white">
                            {selectedRestaurant.name}
                          </h2>
                          <p className="text-[11px] capitalize text-zinc-400">
                            {selectedRestaurant.cuisine}
                            {selectedRestaurant.address ? ` · ${selectedRestaurant.address}` : ''}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-emerald-400/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-400">
                          {selectedRestaurant.fairnessScore}% Fair
                        </span>
                      </div>

                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        <RadialGauge
                          value={selectedRestaurant.fairnessScore}
                          max={100}
                          label="Fairness"
                          unit="/ 100"
                          badge={selectedRestaurant.fairnessScore >= 75 ? 'High' : 'Mid'}
                          color="#4ade80"
                        />
                        <RadialGauge
                          value={Math.round(selectedRestaurant.meanEta)}
                          max={60}
                          label="Avg ETA"
                          unit={`±${Math.round(selectedRestaurant.stdDevEta)}m`}
                          badge={`Max ${Math.round(selectedRestaurant.maxEta)}m`}
                          color="#eab308"
                        />
                      </div>

                      <div className="mt-2.5 rounded-lg border border-amber-500/25 bg-amber-500/10 px-2.5 py-2 text-[11px] text-amber-200">
                        <div className="mb-1 flex items-center gap-1 font-medium text-amber-300">
                          <Clock className="h-3 w-3" />
                          <span>Per-Member Travel Times</span>
                        </div>
                        <div className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-zinc-200">
                          {members.map((m) => (
                            <span key={m.id}>
                              {m.name}:{' '}
                              <strong>{selectedRestaurant.etasMinutes[m.id] ?? '—'}m</strong>
                            </span>
                          ))}
                        </div>
                      </div>

                      <div className="mt-2.5 flex gap-2">
                        <button
                          type="button"
                          aria-pressed={selectedRestaurant.voterIds.includes(uid)}
                          onClick={() =>
                            toggleVote(
                              roomId,
                              selectedRestaurant.id,
                              uid,
                              selectedRestaurant.voterIds.includes(uid)
                            )
                          }
                          className={`flex h-8 flex-1 items-center justify-center gap-1.5 rounded-lg text-xs font-medium transition ${
                            selectedRestaurant.voterIds.includes(uid)
                              ? 'bg-emerald-400 text-zinc-950'
                              : 'border border-zinc-700 bg-zinc-800 text-zinc-100 hover:bg-zinc-700'
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          {selectedRestaurant.voterIds.includes(uid) ? 'Voted' : 'Upvote'} (
                          {selectedRestaurant.voteCount})
                        </button>

                        <a
                          href={`https://www.google.com/maps/dir/?api=1&destination=${selectedRestaurant.location.lat},${selectedRestaurant.location.lng}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex h-8 items-center justify-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-3 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                        >
                          Directions
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>
                    </div>

                    {/* Ranked Candidate List */}
                    <ul className="space-y-1.5">
                      {rankedWithVotes.map((r, idx) => {
                        const isSel = r.id === selectedRestaurant.id;
                        const hasVoted = r.voterIds.includes(uid);
                        return (
                          <li key={r.id}>
                            <div
                              className={`flex items-center justify-between rounded-xl border px-3 py-2 text-xs transition ${
                                isSel
                                  ? 'border-emerald-400/50 bg-emerald-400/10 text-white'
                                  : 'border-zinc-800 bg-zinc-900/50 text-zinc-300 hover:bg-zinc-800/70'
                              }`}
                            >
                              <button
                                type="button"
                                onClick={() => setSelectedRestaurantId(r.id)}
                                className="min-w-0 flex-1 pr-2 text-left"
                              >
                                <div className="truncate font-medium">
                                  #{idx + 1} {r.name}
                                </div>
                                <div className="truncate text-[10px] text-zinc-400">
                                  Avg {r.meanEta}m · Max {r.maxEta}m · {r.fairnessScore}% Fair
                                </div>
                              </button>
                              <button
                                type="button"
                                aria-pressed={hasVoted}
                                aria-label={`Upvote ${r.name}`}
                                onClick={() => toggleVote(roomId, r.id, uid, hasVoted)}
                                className={`flex shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-medium ${
                                  hasVoted
                                    ? 'bg-emerald-400 text-zinc-950'
                                    : 'bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                }`}
                              >
                                <ThumbsUp className="h-3 w-3" />
                                {r.voteCount}
                              </button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </>
                )}
              </div>
            ))}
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
          <p>
            <strong className="text-sky-400">3. Fairness Score:</strong>{' '}
            Combines max commute (45%), travel-time spread (35%), and mean commute (20%) across
            real OSRM road/foot/bike durations.
          </p>
        </div>
      </dialog>
    </div>
  );
}
