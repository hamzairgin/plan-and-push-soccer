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
} from 'https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js';
import { validateUsername } from './profanity-filter.js';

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

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);

// Keep users signed in across tab closes, browser restarts, and device reboots
// until they explicitly click "Çıkış Yap".
const persistenceReady = setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[Auth] Local persistence warning:', err?.code || err?.message);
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
    activeSubscriber(next);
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
      matchesPlayed: 0,
      wins: 0,
      losses: 0,
      goals: 0,
      assists: 0,
      saves: 0,
    },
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
  onChange(lastState);

  if (authListenerAttached) return;
  authListenerAttached = true;

  onAuthStateChanged(auth, async (user) => {
    if (!user) {
      if (hasLocalGuestFlag()) {
        emitState({
          status: 'guest',
          user: null,
          profile: null,
          isGuest: true,
          displayName: getOrCreateGuestName(),
        });
      } else {
        emitState({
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
      emitState({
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
    try {
      const userRef = doc(db, 'users', user.uid);
      const snap = await getDoc(userRef);
      if (snap.exists()) {
        const profile = snap.data();
        // Update lastLoginAt non-blockingly
        updateDoc(userRef, { lastLoginAt: serverTimestamp() }).catch(() => {});
        emitState({
          status: 'authenticated',
          user,
          profile,
          isGuest: false,
          displayName: profile.username || user.displayName || 'Oyuncu',
        });
      } else {
        emitState({
          status: 'needs_username',
          user,
          profile: null,
          isGuest: false,
          displayName: null,
        });
      }
    } catch (err) {
      console.error('[Auth] Profile read failed:', err);
      emitState({
        status: 'needs_username',
        user,
        profile: null,
        isGuest: false,
        displayName: null,
        error: 'Profil bilgileri alınamadı. Lütfen kullanıcı adınızı belirleyin.',
      });
    }
  });
}

export async function signInWithGoogle() {
  await persistenceReady;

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

  const user = auth.currentUser;
  if (!user || user.isAnonymous) {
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

export async function signOutUser() {
  setLocalGuestFlag(false);
  try {
    if (auth.currentUser) {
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
