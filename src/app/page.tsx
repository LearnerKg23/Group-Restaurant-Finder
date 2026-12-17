'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Compass, MapPin, ShieldCheck, Sparkles, Users } from 'lucide-react';
import { createRoom, isFirebaseConfigured } from '@/lib/firebase';

export default function HomePage() {
  const router = useRouter();
  const [joinCode, setJoinCode] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleCreateRoom = async () => {
    setCreating(true);
    setError(null);
    try {
      const code = await createRoom();
      router.push(`/room/${code}`);
    } catch {
      setError('Could not create room. Please check your connection or Firebase config.');
      setCreating(false);
    }
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (!cleaned) return;
    router.push(`/room/${cleaned}`);
  };

  return (
    <main className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-[#0f0f11] px-4 py-12 text-zinc-100">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute top-0 h-96 w-[44rem] rounded-full bg-emerald-500/10 blur-3xl"
      />

      <div className="relative z-10 w-full max-w-3xl">
        <div className="mb-8 flex flex-col items-center text-center">
          <div className="mb-4 flex items-center gap-2 rounded-full border border-zinc-800 bg-[#18181b] px-3.5 py-1.5 text-xs text-zinc-300">
            <Sparkles className="h-3.5 w-3.5 text-emerald-400" />
            <span>
              Welzl&apos;s Minimum Enclosing Circle (O(n)) ·{' '}
              {isFirebaseConfigured ? 'Cloud Firestore Sync' : 'Local Multi-Tab Mode'}
            </span>
          </div>

          <h1 className="text-3xl font-bold tracking-tight text-white sm:text-5xl">
            Group Restaurant Finder
          </h1>
          <p className="mt-3 max-w-xl text-sm text-zinc-400 sm:text-base">
            Drop everyone&apos;s starting pin on a live shared map, compute the fairest
            meeting zone in real time, and vote on top nearby restaurants by actual travel time.
          </p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <section className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-[#18181b] p-6 shadow-xl">
            <div>
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-400/15 text-emerald-400">
                <Users className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold text-white">Start a Group Room</h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Generate a private room link in one click and share it with friends on any
                phone or laptop.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCreateRoom}
              disabled={creating}
              className="mt-6 flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-emerald-400 px-4 text-sm font-semibold text-zinc-950 transition hover:bg-emerald-300 disabled:opacity-60"
            >
              {creating ? 'Creating Room...' : 'Create Live Room'}
              <ArrowRight className="h-4 w-4" />
            </button>
          </section>

          <section className="flex flex-col justify-between rounded-2xl border border-zinc-800 bg-[#18181b] p-6 shadow-xl">
            <div>
              <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-xl bg-amber-400/15 text-amber-400">
                <Compass className="h-5 w-5" />
              </div>
              <h2 className="text-lg font-semibold text-white">Join with Room Code</h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                Already got an invite code? Enter it below to jump straight into the shared
                map.
              </p>
            </div>
            <form onSubmit={handleJoinRoom} className="mt-6 flex gap-2">
              <label htmlFor="room-code" className="sr-only">
                Room Code
              </label>
              <input
                id="room-code"
                name="roomCode"
                type="text"
                value={joinCode}
                onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
                placeholder="e.g. K9P2X"
                maxLength={12}
                className="h-11 flex-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3.5 text-sm font-mono uppercase tracking-wider text-white placeholder:normal-case placeholder:tracking-normal placeholder:text-zinc-500"
              />
              <button
                type="submit"
                className="h-11 rounded-xl border border-zinc-700 bg-zinc-800 px-4 text-sm font-medium text-white transition hover:bg-zinc-700"
              >
                Join
              </button>
            </form>
          </section>
        </div>

        {error && (
          <div className="mt-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-center text-xs text-red-300">
            {error}
          </div>
        )}

        <div className="mt-8 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl border border-zinc-800/80 bg-[#141417] p-4">
            <MapPin className="mb-2 h-4 w-4 text-emerald-400" />
            <h3 className="text-xs font-semibold text-zinc-200">Welzl MEC &amp; Median</h3>
            <p className="mt-1 text-[11px] text-zinc-400">
              Computes minimax meeting points in O(n) expected time on local meter projections.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800/80 bg-[#141417] p-4">
            <Compass className="mb-2 h-4 w-4 text-amber-400" />
            <h3 className="text-xs font-semibold text-zinc-200">Real Travel-Time Fairness</h3>
            <p className="mt-1 text-[11px] text-zinc-400">
              Ranks restaurants by max commute, spread, and average ETA across travel modes.
            </p>
          </div>
          <div className="rounded-xl border border-zinc-800/80 bg-[#141417] p-4">
            <ShieldCheck className="mb-2 h-4 w-4 text-sky-400" />
            <h3 className="text-xs font-semibold text-zinc-200">Zero-Signup Live Sync</h3>
            <p className="mt-1 text-[11px] text-zinc-400">
              Anonymous auth + Firestore security rules protect each member&apos;s pin and votes.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}
