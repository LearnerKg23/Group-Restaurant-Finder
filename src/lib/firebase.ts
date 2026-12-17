import { getApps, initializeApp } from 'firebase/app';
import { getAuth, signInAnonymously } from 'firebase/auth';
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  getDoc,
  getFirestore,
  onSnapshot,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import type { AlgorithmMode, CuisineFilter, Member, Room, VoteRecord } from './types';

const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
};

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.projectId
);

function getFirebaseClients() {
  const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
  return { auth: getAuth(app), db: getFirestore(app) };
}

// Local multi-tab fallback when Firebase env vars are not set yet
interface LocalRoomSnapshot {
  room: Room;
  members: Member[];
  votes: VoteRecord[];
}

const LOCAL_PREFIX = 'grf_room_';

function readLocalRoom(roomId: string): LocalRoomSnapshot | null {
  if (typeof window === 'undefined') return null;
  const raw = window.localStorage.getItem(`${LOCAL_PREFIX}${roomId}`);
  return raw ? (JSON.parse(raw) as LocalRoomSnapshot) : null;
}

function writeLocalRoom(roomId: string, data: LocalRoomSnapshot) {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(`${LOCAL_PREFIX}${roomId}`, JSON.stringify(data));
  const channel = new BroadcastChannel(`grf_channel_${roomId}`);
  channel.postMessage(data);
  channel.close();
}

export function getOrCreateLocalUid(): string {
  if (typeof window === 'undefined') return 'server';
  const existing = window.sessionStorage.getItem('grf_local_uid');
  if (existing) return existing;
  const uid = `u_${Math.random().toString(36).slice(2, 10)}`;
  window.sessionStorage.setItem('grf_local_uid', uid);
  return uid;
}

/**
 * 1. Ensures the current browser session has an authenticated UID.
 */
export async function ensureSignedIn(): Promise<string> {
  if (!isFirebaseConfigured) return getOrCreateLocalUid();
  const { auth } = getFirebaseClients();
  if (auth.currentUser) return auth.currentUser.uid;
  const cred = await signInAnonymously(auth);
  return cred.user.uid;
}

/**
 * 2. Creates a new group room and returns its short room ID.
 */
export async function createRoom(roomCode?: string): Promise<string> {
  const raw = (roomCode || Math.random().toString(36).replace(/[^a-z0-9]/g, '').slice(0, 6))
    .toUpperCase()
    .padEnd(6, 'X')
    .slice(0, 12);
  const code = raw;
  const uid = await ensureSignedIn();

  const roomDoc = {
    code,
    createdAt: Date.now(),
    cuisineFilter: 'all' as CuisineFilter,
    algorithmMode: 'mec' as AlgorithmMode,
    winningPlaceId: null as string | null,
  };

  if (!isFirebaseConfigured) {
    writeLocalRoom(code, { room: { id: code, ...roomDoc }, members: [], votes: [] });
    return code;
  }

  const { db } = getFirebaseClients();
  await setDoc(doc(db, 'rooms', code), { ...roomDoc, hostId: uid });
  return code;
}

/**
 * 3. Creates or updates the current user's member document in a room.
 */
export async function upsertMember(roomId: string, member: Member): Promise<void> {
  if (!isFirebaseConfigured) {
    const cur = readLocalRoom(roomId) ?? {
      room: {
        id: roomId,
        code: roomId,
        createdAt: Date.now(),
        cuisineFilter: 'all',
        algorithmMode: 'mec',
        winningPlaceId: null,
      },
      members: [],
      votes: [],
    };
    const nextMembers = cur.members.filter((m) => m.id !== member.id);
    nextMembers.push(member);
    writeLocalRoom(roomId, { ...cur, members: nextMembers });
    return;
  }

  const { db } = getFirebaseClients();
  const roomRef = doc(db, 'rooms', roomId);
  const snap = await getDoc(roomRef);
  if (!snap.exists()) {
    const uid = await ensureSignedIn();
    await setDoc(roomRef, {
      code: roomId,
      createdAt: Date.now(),
      cuisineFilter: 'all',
      algorithmMode: 'mec',
      winningPlaceId: null,
      hostId: uid,
    });
  }
  await setDoc(doc(db, 'rooms', roomId, 'members', member.id), member);
}

/**
 * Updates shared room settings (cuisine filter, Welzl vs Median mode, winning spot).
 */
export async function updateRoomSettings(
  roomId: string,
  patch: Partial<Pick<Room, 'cuisineFilter' | 'algorithmMode' | 'winningPlaceId'>>
): Promise<void> {
  if (!isFirebaseConfigured) {
    const cur = readLocalRoom(roomId);
    if (!cur) return;
    writeLocalRoom(roomId, { ...cur, room: { ...cur.room, ...patch } });
    return;
  }

  const { db } = getFirebaseClients();
  await updateDoc(doc(db, 'rooms', roomId), patch as Record<string, CuisineFilter | AlgorithmMode | string | null>);
}

/**
 * 4. Subscribes to live room settings, members, and votes via Firestore onSnapshot.
 */
export function subscribeToRoom(
  roomId: string,
  onChange: (data: { room: Room | null; members: Member[]; votes: VoteRecord[] }) => void
): () => void {
  if (!isFirebaseConfigured) {
    const emit = () => {
      const snap = readLocalRoom(roomId);
      onChange(snap ? snap : { room: null, members: [], votes: [] });
    };
    emit();

    const channel = new BroadcastChannel(`grf_channel_${roomId}`);
    channel.onmessage = () => emit();
    const onStorage = (e: StorageEvent) => {
      if (e.key === `${LOCAL_PREFIX}${roomId}`) emit();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      channel.close();
      window.removeEventListener('storage', onStorage);
    };
  }

  const { db } = getFirebaseClients();
  let latestRoom: Room | null = null;
  let latestMembers: Member[] = [];
  let latestVotes: VoteRecord[] = [];
  const notify = () => onChange({ room: latestRoom, members: latestMembers, votes: latestVotes });

  const unsubRoom = onSnapshot(doc(db, 'rooms', roomId), (snap) => {
    latestRoom = snap.exists() ? ({ id: snap.id, ...snap.data() } as Room) : null;
    notify();
  });

  const unsubMembers = onSnapshot(collection(db, 'rooms', roomId, 'members'), (snap) => {
    latestMembers = snap.docs.map((d) => d.data() as Member);
    notify();
  });

  const unsubVotes = onSnapshot(collection(db, 'rooms', roomId, 'votes'), (snap) => {
    latestVotes = snap.docs.map((d) => d.data() as VoteRecord);
    notify();
  });

  return () => {
    unsubRoom();
    unsubMembers();
    unsubVotes();
  };
}

/**
 * 5. Atomically toggles the current user's vote on a restaurant candidate.
 */
export async function toggleVote(
  roomId: string,
  placeId: string,
  uid: string,
  hasVoted: boolean
): Promise<void> {
  if (!isFirebaseConfigured) {
    const cur = readLocalRoom(roomId);
    if (!cur) return;
    const existing = cur.votes.find((v) => v.placeId === placeId);
    const otherVotes = cur.votes.filter((v) => v.placeId !== placeId);
    const voterIds = existing ? [...existing.voterIds] : [];
    const nextVoterIds = hasVoted
      ? voterIds.filter((id) => id !== uid)
      : Array.from(new Set([...voterIds, uid]));
    writeLocalRoom(roomId, {
      ...cur,
      votes: [...otherVotes, { placeId, voterIds: nextVoterIds }],
    });
    return;
  }

  const { db } = getFirebaseClients();
  const voteRef = doc(db, 'rooms', roomId, 'votes', placeId);
  const snap = await getDoc(voteRef);
  if (!snap.exists()) {
    await setDoc(voteRef, { placeId, voterIds: [uid] });
    return;
  }
  await updateDoc(voteRef, {
    voterIds: hasVoted ? arrayRemove(uid) : arrayUnion(uid),
  });
}
