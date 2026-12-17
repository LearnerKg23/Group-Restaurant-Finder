# Milestone 3: Real-Time Group Rooms (Firebase Firestore)

## 1. Goal
Connect multiple users in real time so anyone with a room link can join, move their pin, change travel mode, and see everyone else's updates live in under a second.

---

## 2. Files Created / Updated in This Milestone
* `src/lib/firebase.ts` — Firebase app initialization, Anonymous Auth, and 5 Firestore helpers
* `src/app/page.tsx` — Clean landing page ("Create Room" or "Join with Room Code")
* `src/app/room/[id]/page.tsx` — Live collaborative room page (Map + Member panel + Filters)
* `firestore.rules` — Security rules enforcing ownership & data validation
* `.env.local` — Firebase public web config keys (never committed to Git)

---

## 3. Core Concepts Explained Bottom-to-Top

### A. Frictionless Identity: Firebase Anonymous Auth
* Forcing friends to create an account + verify email kills usability for a quick dinner vote.
* Instead, when a user opens the app, `firebase.ts` calls `signInAnonymously(auth)`.
* Firebase silently creates a real, cryptographically verified `uid` persisted in the browser's IndexedDB.
* This gives us **zero sign-up friction** while still letting `firestore.rules` verify `request.auth.uid` so nobody can spoof another friend's pin or votes!

### B. Minimal Firestore Data Model
Keep the database flat and easy to inspect:

```text
rooms/{roomId}                        # Document
  ├── code: string                    # e.g. "K9P2X"
  ├── createdAt: timestamp
  ├── cuisineFilter: string           # e.g. "all", "italian", "indian"
  ├── algorithmMode: "mec" | "median"
  └── winningPlaceId: string | null

rooms/{roomId}/members/{uid}          # Subcollection (one doc per user)
  ├── name: string
  ├── lat: number
  ├── lng: number
  ├── travelMode: "driving" | "walking" | "cycling"
  └── updatedAt: timestamp

rooms/{roomId}/votes/{placeId}        # Subcollection (one doc per restaurant)
  └── voterUids: string[]             # Array of uids who upvoted this place
```

**Why subcollections instead of one big `members` array inside `rooms/{roomId}`?**
* If Alice and Bob update their pins at the exact same millisecond in a single document array, one update could overwrite or contend with the other.
* With `members/{uid}`, each user writes **only to their own document** (`members/aliceUid`, `members/bobUid`)—zero write conflicts and cleaner security rules!

### C. Real-Time Sync (`onSnapshot` vs. Polling)
* Instead of calling `fetch()` every 2 seconds (polling, which wastes bandwidth and feels laggy), Firestore's `onSnapshot()` opens a persistent streaming connection.
* Whenever any member writes to `members/{uid}` or `votes/{placeId}`, Firestore pushes **only the delta** to all connected browsers in ~100–300 ms.
* Always return the unsubscribe cleanup function inside React's `useEffect(() => unsubscribe, [roomId])` to prevent memory leaks.

### D. Security Rules (`firestore.rules`)
Even in a student/portfolio project, never leave Firestore open (`allow read, write: if true`). Our rules enforce:
1. User must be authenticated (`request.auth != null`, satisfied by Anonymous Auth).
2. A user can only create/update/delete `members/{uid}` where `uid == request.auth.uid`.
3. Validations on field types and string lengths (e.g., `lat` between `-90` and `90`, `lng` between `-180` and `180`, `name.size() <= 40`).

---

## 4. The 5 Helper Functions in `src/lib/firebase.ts`
1. `ensureSignedIn()` — Returns current `uid` via Anonymous Auth.
2. `createRoom(hostName)` — Generates a short 6-char room ID, creates `rooms/{id}`, returns `id`.
3. `upsertMember(roomId, memberData)` — Creates/updates `rooms/{id}/members/{uid}`.
4. `subscribeToRoom(roomId, callbacks)` — Attaches `onSnapshot` listeners for room settings, members, and votes; returns cleanup function.
5. `toggleVote(roomId, placeId, uid)` — Uses `arrayUnion` / `arrayRemove` atomically so concurrent votes never clobber each other.

---

## 5. Verification Checklist
* [ ] Creating a room redirects to `/room/[id]` with a one-click "Copy Invite Link" button.
* [ ] Opening the link in a second browser / Incognito window shows both members live on the map.
* [ ] Moving a pin in Window 1 updates the pin and Welzl circle in Window 2 immediately.
* [ ] Firestore rules block a user from overwriting another user's `members/{otherUid}` document.

---

## 6. Interview Q&A You Will Master
* **Q: Why did you store `members` as a subcollection instead of an array on the `room` document?**
  * *A:* Concurrent writes to an array field require read-modify-write or careful array operations and hit Firestore's 1 MB doc limit/1 write-per-second per-document contention under load. Giving each member their own `members/{uid}` document isolates writes per user and makes security rules trivial (`request.auth.uid == memberId`).
* **Q: How do you handle concurrent voting without race conditions?**
  * *A:* Using Firestore's atomic `arrayUnion(uid)` and `arrayRemove(uid)` transforms, which execute server-side without overwriting simultaneous votes from other members.
* **Q: How do you identify users without forcing them to register?**
  * *A:* Firebase Anonymous Authentication gives each browser session a real signed `uid` token, enabling per-user security rules with zero onboarding friction.
