import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  auth,
  db,
  googleProvider,
  handleFirestoreError,
  OperationType,
} from './firebase';
import type {
  CoopRoom,
  EnvironmentId,
  GameMode,
  LeaderboardEntry,
  PlayerProfile,
  SurvivalRun,
} from '../types/game';

function clampInt(val: number, min: number, max: number): number {
  const n = Math.floor(Number.isFinite(val) ? val : min);
  return Math.max(min, Math.min(max, n));
}

function sanitizeName(name: string | null | undefined, fallback = 'Survivor'): string {
  const cleaned = (name || fallback).replace(/[^\w\s-]/g, '').trim().slice(0, 32);
  return cleaned.length > 0 ? cleaned : fallback;
}

export async function signInWithGoogle(): Promise<User> {
  const cred = await signInWithPopup(auth, googleProvider);
  await ensurePlayerProfile(cred.user);
  return cred.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function ensurePlayerProfile(user: User): Promise<PlayerProfile> {
  const path = `users/${user.uid}`;
  try {
    const ref = doc(db, 'users', user.uid);
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as PlayerProfile;
    }
    const profilePayload: Record<string, unknown> = {
      uid: user.uid,
      displayName: sanitizeName(user.displayName, 'Survivor'),
      totalKills: 0,
      highestWave: 0,
      totalScore: 0,
      gamesPlayed: 0,
      scrapEarned: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (user.photoURL && user.photoURL.length <= 500) {
      profilePayload.photoUrl = user.photoURL;
    }
    await setDoc(ref, profilePayload);
    return {
      uid: user.uid,
      displayName: profilePayload.displayName as string,
      photoUrl: profilePayload.photoUrl as string | undefined,
      totalKills: 0,
      highestWave: 0,
      totalScore: 0,
      gamesPlayed: 0,
      scrapEarned: 0,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, path);
  }
}

export async function fetchPlayerProfile(uid: string): Promise<PlayerProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    return snap.exists() ? (snap.data() as PlayerProfile) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, path);
  }
}

export async function submitMatchOutcome(params: {
  user: User;
  environment: EnvironmentId;
  mode: GameMode;
  waveReached: number;
  kills: number;
  headshots: number;
  score: number;
  scrapEarned: number;
  objectivesCompleted: number;
  outcome: 'extracted' | 'overrun';
  durationSec: number;
}): Promise<void> {
  const { user } = params;
  const playerName = sanitizeName(user.displayName, 'Survivor');
  const waveReached = clampInt(params.waveReached, 1, 999);
  const kills = clampInt(params.kills, 0, 100000);
  const headshots = clampInt(params.headshots, 0, 100000);
  const score = clampInt(params.score, 0, 10000000);
  const objectivesCompleted = clampInt(params.objectivesCompleted, 0, 1000);
  const durationSec = clampInt(params.durationSec, 0, 86400);
  const scrapEarned = clampInt(params.scrapEarned, 0, 1000000);

  const entryId = `lb_${user.uid.slice(0, 10)}_${Date.now()}`;
  const runId = `run_${user.uid.slice(0, 10)}_${Date.now()}`;

  try {
    await setDoc(doc(db, 'leaderboards', entryId), {
      uid: user.uid,
      playerName,
      environment: params.environment,
      mode: params.mode,
      score,
      waveReached,
      kills,
      headshots,
      objectivesCompleted,
      durationSec,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `leaderboards/${entryId}`);
  }

  try {
    await setDoc(doc(db, 'runs', runId), {
      uid: user.uid,
      environment: params.environment,
      mode: params.mode,
      waveReached,
      kills,
      headshots,
      score,
      objectivesCompleted,
      outcome: params.outcome,
      durationSec,
      createdAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `runs/${runId}`);
  }

  try {
    const profileRef = doc(db, 'users', user.uid);
    const snap = await getDoc(profileRef);
    const existingHighest = snap.exists() ? ((snap.data() as PlayerProfile).highestWave || 0) : 0;
    await updateDoc(profileRef, {
      displayName: playerName,
      totalKills: increment(kills),
      highestWave: Math.max(existingHighest, waveReached),
      totalScore: increment(score),
      gamesPlayed: increment(1),
      scrapEarned: increment(scrapEarned),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
  }
}

export async function fetchGlobalLeaderboard(
  environmentFilter: EnvironmentId | 'all' = 'all',
): Promise<LeaderboardEntry[]> {
  const path = 'leaderboards';
  try {
    const q =
      environmentFilter === 'all'
        ? query(collection(db, path), orderBy('score', 'desc'), limit(25))
        : query(
            collection(db, path),
            where('environment', '==', environmentFilter),
            orderBy('score', 'desc'),
            limit(25),
          );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as LeaderboardEntry) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function fetchPersonalRuns(uid: string): Promise<SurvivalRun[]> {
  const path = 'runs';
  try {
    const q = query(
      collection(db, path),
      where('uid', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(15),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as SurvivalRun) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}

export async function createFirestoreRoom(params: {
  roomCode: string;
  host: User;
  environment: EnvironmentId;
  isPublic: boolean;
}): Promise<void> {
  const path = `rooms/${params.roomCode}`;
  try {
    await setDoc(doc(db, 'rooms', params.roomCode), {
      roomCode: params.roomCode,
      hostUid: params.host.uid,
      hostName: sanitizeName(params.host.displayName, 'Host'),
      environment: params.environment,
      status: 'waiting',
      playerCount: 1,
      maxPlayers: 4,
      isPublic: params.isPublic,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, path);
  }
}

export async function updateFirestoreRoom(
  roomCode: string,
  patch: Partial<Pick<CoopRoom, 'environment' | 'status' | 'playerCount' | 'isPublic'>>,
): Promise<void> {
  const path = `rooms/${roomCode}`;
  try {
    await updateDoc(doc(db, 'rooms', roomCode), {
      ...patch,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, path);
  }
}

export async function fetchPublicRooms(): Promise<CoopRoom[]> {
  const path = 'rooms';
  try {
    const q = query(
      collection(db, path),
      where('isPublic', '==', true),
      where('status', '==', 'waiting'),
      limit(20),
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => d.data() as CoopRoom);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, path);
  }
}
