// Firebase Modular SDK (CDN v11.6.0) — Google Sign-In, Anonymous Guest Sign-In,
// Persistent Sessions, Atomic Unique Username Onboarding & Firestore User Profile Schema
import { initializeApp } from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js';
import {
  getAuth,
  setPersistence,
  browserLocalPersistence,
  onAuthStateChanged,
  GoogleAuthProvider,
  signInWithPopup,
  signInAnonymously,
  signOut,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js';
import {
  getFirestore,
  doc,
  getDoc,
  updateDoc,
  runTransaction,
  serverTimestamp,
  increment,
  collection,
  getDocs,
  writeBatch,
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import { validateUsername } from './profanity-filter.js?v=20261226_planball_v2';
import { DEFAULT_APPEARANCE, sanitizeAppearance } from './src/kits.js?v=20261226_planball_v2';

const firebaseConfig = {
  apiKey: "AIzaSyCqb0qtyTY8EctREa4BSlB21nIYhT7fblE",
  authDomain: "plan-and-push-soccer-ea1eb.firebaseapp.com",
  projectId: "plan-and-push-soccer-ea1eb",
  storageBucket: "plan-and-push-soccer-ea1eb.firebasestorage.app",
  messagingSenderId: "479789378696",
  appId: "1:479789378696:web:95bd990dc83571948d033d",
  measurementId: "G-R4PFC4NY49"
};

export const IN_APP_HELPER_MSG =
  'Google ile giriş için bağlantıyı Safari veya Chrome tarayıcısında açın ya da Misafir olarak devam edin.';

const GUEST_NAME_KEY = 'ppsoccer_guest_name';
const LOCAL_GUEST_KEY = 'ppsoccer_local_guest';
const GUEST_APPEARANCE_KEY = 'ppsoccer_guest_appearance';

export function getStoredGuestAppearance() {
  try {
    const raw = localStorage.getItem(GUEST_APPEARANCE_KEY);
    if (raw) return sanitizeAppearance(JSON.parse(raw));
  } catch {}
  return { ...DEFAULT_APPEARANCE };
}

function setStoredGuestAppearance(app) {
  try {
    localStorage.setItem(GUEST_APPEARANCE_KEY, JSON.stringify(sanitizeAppearance(app)));
  } catch {}
}

let app = null;
export let auth = null;
export let db = null;
try {
  app = initializeApp(firebaseConfig);
  auth = getAuth(app);
  db = getFirestore(app);
} catch (err) {
  console.error('[Auth] Firebase initialization failed:', err);
}

// Keep users signed in across tab closes, browser restarts, and device reboots
// until they explicitly click "Çıkış Yap".
const persistenceReady = Promise.resolve().then(() => {
  if (!auth) return;
  try {
    return setPersistence(auth, browserLocalPersistence).catch((err) => {
      console.warn('[Auth] Local persistence warning:', err?.code || err?.message);
    });
  } catch (err) {
    console.warn('[Auth] Local persistence sync warning:', err?.code || err?.message);
  }
});

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

let activeSubscriber = null;
let lastState = {
  status: 'loading',
  user: null,
  profile: null,
  isGuest: false,
  displayName: null,
};

function emitState(next) {
  lastState = next;
  if (typeof activeSubscriber === 'function') {
    try {
      activeSubscriber(next);
    } catch (err) {
      console.error('[Auth] Subscriber callback error:', err);
    }
  }
}

export function isInAppBrowser() {
  const ua = (navigator.userAgent || navigator.vendor || '').toLowerCase();
  if (/whatsapp|instagram|fban|fbav|fb_iab|tiktok|bytedance|musical_ly|snapchat|line\/|micromessenger|twitter|linkedinapp/i.test(ua)) {
    return true;
  }
  // Android WebView indicator
  if (/android/.test(ua) && /; wv\)/.test(ua)) {
    return true;
  }
  return false;
}

export function getOrCreateGuestName() {
  try {
    const existing = localStorage.getItem(GUEST_NAME_KEY);
    if (existing && /^Misafir_\d{4}$/.test(existing)) {
      return existing;
    }
    const num = Math.floor(1000 + Math.random() * 9000);
    const created = `Misafir_${num}`;
    localStorage.setItem(GUEST_NAME_KEY, created);
    return created;
  } catch {
    return `Misafir_${Math.floor(1000 + Math.random() * 9000)}`;
  }
}

function setLocalGuestFlag(enabled) {
  try {
    if (enabled) localStorage.setItem(LOCAL_GUEST_KEY, '1');
    else localStorage.removeItem(LOCAL_GUEST_KEY);
  } catch {}
}

function hasLocalGuestFlag() {
  try {
    return localStorage.getItem(LOCAL_GUEST_KEY) === '1';
  } catch {
    return false;
  }
}

function buildDefaultProfile(uid, username, usernameLower, photoURL = null) {
  return {
    uid,
    username,
    usernameLower,
    authProvider: 'google',
    photoURL: photoURL || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    stats: {
      matches: 0,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      goals: 0,
      assists: 0,
      saves: 0,
      tournamentsWon: 0,
    },
    appearance: { ...DEFAULT_APPEARANCE },
    customization: {
      characterId: 'default_toy',
      bodyColor: null,
      hairStyle: 'tuft',
      hatId: 'none',
      bootStyle: 'classic',
      bootColor: '#222938',
      celebrationId: 'default',
      unlockedItems: ['default_toy', 'tuft', 'classic'],
    },
    preferences: {
      graphicsMode: 'high',
      preferredArena: 'sokak',
    },
  };
}

let authListenerAttached = false;

export function subscribeAuthState(onChange) {
  activeSubscriber = onChange;
  try {
    onChange(lastState);
  } catch (err) {
    console.error('[Auth] Initial subscriber error:', err);
  }

  if (authListenerAttached) return;
  authListenerAttached = true;

  if (!auth) {
    emitState(
      hasLocalGuestFlag()
        ? { status: 'guest', user: null, profile: null, isGuest: true, displayName: getOrCreateGuestName() }
        : { status: 'unauthenticated', user: null, profile: null, isGuest: false, displayName: null }
    );
    return;
  }

  let resolved = false;
  const safetyTimer = setTimeout(() => {
    if (resolved) return;
    resolved = true;
    console.warn('[Auth] Session check timed out after 5s; falling back to login/guest.');
    emitState(
      hasLocalGuestFlag()
        ? { status: 'guest', user: null, profile: null, isGuest: true, displayName: getOrCreateGuestName() }
        : { status: 'unauthenticated', user: null, profile: null, isGuest: false, displayName: null }
    );
  }, 5000);

  try {
    onAuthStateChanged(
      auth,
      async (user) => {
        let emitted = false;
        const safeEmit = (next) => {
          emitted = true;
          resolved = true;
          clearTimeout(safetyTimer);
          emitState(next);
        };
        try {
          if (!user) {
            if (hasLocalGuestFlag()) {
              safeEmit({
                status: 'guest',
                user: null,
                profile: null,
                isGuest: true,
                displayName: getOrCreateGuestName(),
              });
            } else {
              safeEmit({
                status: 'unauthenticated',
                user: null,
                profile: null,
                isGuest: false,
                displayName: null,
              });
            }
            return;
          }

          if (user.isAnonymous) {
            setLocalGuestFlag(false);
            safeEmit({
              status: 'guest',
              user,
              profile: null,
              isGuest: true,
              displayName: getOrCreateGuestName(),
            });
            return;
          }

          // Authenticated non-anonymous Google user: check Firestore profile
          setLocalGuestFlag(false);
          if (!db) {
            safeEmit({
              status: 'needs_username',
              user,
              profile: null,
              isGuest: false,
              displayName: null,
              error: 'Profil veritabanına ulaşılamadı. Lütfen tekrar deneyin.',
            });
            return;
          }

          try {
            const userRef = doc(db, 'users', user.uid);
            const snap = await getDoc(userRef);
            if (snap.exists()) {
              const profile = snap.data();
              // Update lastLoginAt non-blockingly
              updateDoc(userRef, { lastLoginAt: serverTimestamp() }).catch(() => {});
              safeEmit({
                status: 'authenticated',
                user,
                profile,
                isGuest: false,
                displayName: profile.username || user.displayName || 'Oyuncu',
              });
            } else {
              safeEmit({
                status: 'needs_username',
                user,
                profile: null,
                isGuest: false,
                displayName: null,
              });
            }
          } catch (err) {
            console.error('[Auth] Profile read failed:', err);
            safeEmit({
              status: 'needs_username',
              user,
              profile: null,
              isGuest: false,
              displayName: null,
              error: 'Profil bilgileri alınamadı. Lütfen kullanıcı adınızı belirleyin.',
            });
          }
        } catch (err) {
          console.error('[Auth] onAuthStateChanged error:', err);
          if (!emitted) {
            safeEmit(
              hasLocalGuestFlag()
                ? { status: 'guest', user: null, profile: null, isGuest: true, displayName: getOrCreateGuestName() }
                : { status: 'unauthenticated', user: null, profile: null, isGuest: false, displayName: null }
            );
          }
        } finally {
          resolved = true;
          clearTimeout(safetyTimer);
          if (!emitted) {
            emitState(
              hasLocalGuestFlag()
                ? { status: 'guest', user: null, profile: null, isGuest: true, displayName: getOrCreateGuestName() }
                : { status: 'unauthenticated', user: null, profile: null, isGuest: false, displayName: null }
            );
          }
        }
      },
      (err) => {
        console.error('[Auth] onAuthStateChanged error callback:', err);
        resolved = true;
        clearTimeout(safetyTimer);
        emitState(
          hasLocalGuestFlag()
            ? { status: 'guest', user: null, profile: null, isGuest: true, displayName: getOrCreateGuestName() }
            : { status: 'unauthenticated', user: null, profile: null, isGuest: false, displayName: null }
        );
      }
    );
  } catch (err) {
    console.error('[Auth] Failed to attach auth listener:', err);
    resolved = true;
    clearTimeout(safetyTimer);
    emitState(
      hasLocalGuestFlag()
        ? { status: 'guest', user: null, profile: null, isGuest: true, displayName: getOrCreateGuestName() }
        : { status: 'unauthenticated', user: null, profile: null, isGuest: false, displayName: null }
    );
  }
}

export async function signInWithGoogle() {
  await persistenceReady;

  if (!auth) {
    return { ok: false, error: IN_APP_HELPER_MSG };
  }
  if (isInAppBrowser()) {
    return { ok: false, error: IN_APP_HELPER_MSG };
  }

  try {
    const result = await signInWithPopup(auth, googleProvider);
    setLocalGuestFlag(false);
    return { ok: true, user: result.user };
  } catch (err) {
    const code = err?.code || '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/unauthorized-domain' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      return { ok: false, error: IN_APP_HELPER_MSG };
    }
    if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') {
      return { ok: false, error: 'Giriş penceresi kapatıldı. Tekrar deneyin.' };
    }
    if (code === 'auth/network-request-failed') {
      return { ok: false, error: 'İnternet bağlantısı kurulamadı. Tekrar deneyin.' };
    }
    console.warn('[Auth] Google sign-in error:', code, err?.message);
    return { ok: false, error: IN_APP_HELPER_MSG };
  }
}

export async function signInAsGuest() {
  await persistenceReady;
  if (!auth) {
    setLocalGuestFlag(true);
    const guestName = getOrCreateGuestName();
    emitState({
      status: 'guest',
      user: null,
      profile: null,
      isGuest: true,
      displayName: guestName,
    });
    return { ok: true, user: null, displayName: guestName, fallback: true };
  }
  try {
    const result = await signInAnonymously(auth);
    setLocalGuestFlag(false);
    return { ok: true, user: result.user, displayName: getOrCreateGuestName() };
  } catch (err) {
    // Graceful local guest fallback if anonymous auth is disabled or temporarily offline
    console.warn('[Auth] Anonymous sign-in fallback:', err?.code || err?.message);
    setLocalGuestFlag(true);
    const guestName = getOrCreateGuestName();
    emitState({
      status: 'guest',
      user: null,
      profile: null,
      isGuest: true,
      displayName: guestName,
    });
    return { ok: true, user: null, displayName: guestName, fallback: true };
  }
}

export async function claimUsername(rawUsername) {
  // Validate format & profanity BEFORE touching Firestore
  const check = validateUsername(rawUsername);
  if (!check.ok) {
    return { ok: false, error: check.error };
  }

  const user = auth?.currentUser;
  if (!user || user.isAnonymous || !db) {
    return { ok: false, error: 'Kullanıcı adı kaydetmek için Google ile giriş yapmalısınız.' };
  }

  const { username, usernameLower } = check;
  const usernameRef = doc(db, 'usernames', usernameLower);
  const userRef = doc(db, 'users', user.uid);

  try {
    const profile = await runTransaction(db, async (tx) => {
      const [usernameSnap, userSnap] = await Promise.all([
        tx.get(usernameRef),
        tx.get(userRef),
      ]);

      if (userSnap.exists()) {
        return userSnap.data();
      }

      if (usernameSnap.exists() && usernameSnap.data().uid !== user.uid) {
        throw new Error('USERNAME_TAKEN');
      }

      tx.set(usernameRef, {
        uid: user.uid,
        username,
        createdAt: serverTimestamp(),
      });

      const newProfile = buildDefaultProfile(user.uid, username, usernameLower, user.photoURL);
      tx.set(userRef, newProfile);
      return {
        ...newProfile,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        lastLoginAt: Date.now(),
      };
    });

    emitState({
      status: 'authenticated',
      user,
      profile,
      isGuest: false,
      displayName: profile.username,
    });
    return { ok: true, profile };
  } catch (err) {
    if (err?.message === 'USERNAME_TAKEN') {
      return { ok: false, error: 'Bu kullanıcı adı zaten alınmış.' };
    }
    if (err?.code === 'permission-denied') {
      return { ok: false, error: 'Firestore yazma izni reddedildi. Kuralları kontrol edin.' };
    }
    console.error('[Auth] claimUsername error:', err);
    return { ok: false, error: 'Kullanıcı adı kaydedilemedi. Lütfen tekrar deneyin.' };
  }
}

export async function saveUserAppearance(rawAppearance) {
  const appearance = sanitizeAppearance(rawAppearance);
  const user = auth?.currentUser;
  if (!user || user.isAnonymous || !db) {
    setStoredGuestAppearance(appearance);
    emitState({
      ...lastState,
      appearance,
    });
    return { ok: true, appearance, guestOnly: true };
  }

  try {
    const userRef = doc(db, 'users', user.uid);
    await updateDoc(userRef, {
      appearance,
      updatedAt: serverTimestamp(),
    });
    const nextProfile = {
      ...(lastState.profile || {}),
      appearance,
    };
    emitState({
      ...lastState,
      profile: nextProfile,
    });
    return { ok: true, appearance, profile: nextProfile };
  } catch (err) {
    console.error('[Auth] saveUserAppearance error:', err);
    return { ok: false, error: 'Görünüm kaydedilemedi. Lütfen tekrar deneyin.' };
  }
}

export async function commitCompletedMatchStats(uid, { goals = 0, assists = 0, won = false, tournamentWon = false } = {}) {
  const user = auth?.currentUser;
  if (!user || user.isAnonymous || !db || (uid && uid !== user.uid)) return { ok: false, skipped: true };
  const safeGoals = Math.max(0, Math.round(Number(goals) || 0));
  const safeAssists = Math.max(0, Math.round(Number(assists) || 0));

  try {
    const patch = {
      'stats.matches': increment(1),
      'stats.matchesPlayed': increment(1),
      updatedAt: serverTimestamp(),
    };
    if (won) patch['stats.wins'] = increment(1);
    else patch['stats.losses'] = increment(1);
    if (safeGoals > 0) patch['stats.goals'] = increment(safeGoals);
    if (safeAssists > 0) patch['stats.assists'] = increment(safeAssists);
    if (tournamentWon) patch['stats.tournamentsWon'] = increment(1);

    await updateDoc(doc(db, 'users', user.uid), patch);
    if (lastState.profile) {
      const s = { ...(lastState.profile.stats || {}) };
      s.matches = (Number(s.matches) || 0) + 1;
      s.matchesPlayed = (Number(s.matchesPlayed) || 0) + 1;
      if (won) s.wins = (Number(s.wins) || 0) + 1;
      else s.losses = (Number(s.losses) || 0) + 1;
      s.goals = (Number(s.goals) || 0) + safeGoals;
      s.assists = (Number(s.assists) || 0) + safeAssists;
      if (tournamentWon) s.tournamentsWon = (Number(s.tournamentsWon) || 0) + 1;
      emitState({ ...lastState, profile: { ...lastState.profile, stats: s } });
    }
    return { ok: true };
  } catch (err) {
    console.warn('[Stats] commitCompletedMatchStats skipped:', err?.code || err?.message);
    return { ok: false, error: err?.message };
  }
}

export async function fetchLeaderboard(category = 'goals', mode = 'total') {
  if (!db) {
    return { ok: false, error: 'Sıralama şu an yüklenemiyor. Lütfen daha sonra tekrar deneyin.', rows: [] };
  }
  const isAssists = category === 'assists';
  const isPerMatch = mode === 'per_match';
  try {
    // Broadly load user profiles so per-match averages aren't skewed by a narrow top-25 total-goals cap
    const snap = await getDocs(collection(db, 'users'));
    const rows = [];
    snap.forEach((d) => {
      const data = d.data() || {};
      const uname = typeof data.username === 'string' ? data.username.trim() : '';
      if (!uname || data.authProvider === 'anonymous') return;
      const st = data.stats || {};
      const goals = Number(st.goals) || 0;
      const assists = Number(st.assists) || 0;
      const matches = Number(st.matches ?? st.matchesPlayed) || 0;
      const wins = Number(st.wins) || 0;
      const tournamentsWon = Number(st.tournamentsWon) || 0;
      if (isPerMatch && matches < 1) return;
      const goalsPerMatch = matches > 0 ? goals / matches : 0;
      const assistsPerMatch = matches > 0 ? assists / matches : 0;
      rows.push({
        uid: data.uid || d.id,
        username: uname,
        goals,
        assists,
        matches,
        wins,
        tournamentsWon,
        goalsPerMatch,
        assistsPerMatch,
      });
    });

    rows.sort((a, b) => {
      if (isPerMatch) {
        const av = isAssists ? a.assistsPerMatch : a.goalsPerMatch;
        const bv = isAssists ? b.assistsPerMatch : b.goalsPerMatch;
        if (Math.abs(bv - av) > 1e-9) return bv - av;
        const aRaw = isAssists ? a.assists : a.goals;
        const bRaw = isAssists ? b.assists : b.goals;
        if (bRaw !== aRaw) return bRaw - aRaw;
        const aSec = isAssists ? a.goals : a.assists;
        const bSec = isAssists ? b.goals : b.assists;
        if (bSec !== aSec) return bSec - aSec;
        return b.wins - a.wins;
      }
      if (isAssists) {
        if (b.assists !== a.assists) return b.assists - a.assists;
        if (b.goals !== a.goals) return b.goals - a.goals;
        return b.wins - a.wins;
      }
      if (b.goals !== a.goals) return b.goals - a.goals;
      if (b.assists !== a.assists) return b.assists - a.assists;
      return b.wins - a.wins;
    });

    return { ok: true, rows: rows.slice(0, 20), mode: isPerMatch ? 'per_match' : 'total' };
  } catch (err) {
    console.warn('[Leaderboard] fetch error:', err?.code || err?.message);
    return { ok: false, error: 'Sıralama şu an yüklenemiyor. Lütfen daha sonra tekrar deneyin.', rows: [] };
  }
}

export async function resetAllLeaderboardStats() {
  const user = auth?.currentUser;
  const unameLower = String(lastState.profile?.usernameLower || '').toLowerCase();
  if (!user || user.isAnonymous || !db || unameLower !== 'hamzairgin') {
    return { ok: false, code: 'forbidden', error: 'Yetkisiz işlem.' };
  }

  try {
    const snap = await getDocs(collection(db, 'users'));
    const docs = snap.docs;
    const zeroStats = {
      goals: 0,
      assists: 0,
      matches: 0,
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      saves: 0,
      tournamentsWon: 0,
    };

    // Safely chunk writes in batches of up to 400 documents (Firestore limit is 500)
    const CHUNK_SIZE = 400;
    for (let i = 0; i < docs.length; i += CHUNK_SIZE) {
      const batch = writeBatch(db);
      const chunk = docs.slice(i, i + CHUNK_SIZE);
      for (const d of chunk) {
        batch.update(d.ref, {
          stats: zeroStats,
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    }

    if (lastState.profile) {
      emitState({
        ...lastState,
        profile: {
          ...lastState.profile,
          stats: { ...zeroStats },
        },
      });
    }
    return { ok: true, count: docs.length };
  } catch (err) {
    console.warn('[Leaderboard] reset error:', err?.code || err?.message);
    return { ok: false, code: err?.code || 'unknown', error: err?.message };
  }
}

export async function refreshUserProfile() {
  const user = auth?.currentUser;
  if (!user || user.isAnonymous || !db) return null;
  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (snap.exists()) {
      const profile = snap.data();
      emitState({
        ...lastState,
        profile,
        displayName: profile.username || lastState.displayName,
      });
      return profile;
    }
  } catch {}
  return lastState.profile;
}

export async function signOutUser() {
  setLocalGuestFlag(false);
  try {
    if (auth?.currentUser) {
      await signOut(auth);
    } else {
      emitState({
        status: 'unauthenticated',
        user: null,
        profile: null,
        isGuest: false,
        displayName: null,
      });
    }
    return { ok: true };
  } catch (err) {
    console.warn('[Auth] Sign-out error:', err);
    emitState({
      status: 'unauthenticated',
      user: null,
      profile: null,
      isGuest: false,
      displayName: null,
    });
    return { ok: true };
  }
}
