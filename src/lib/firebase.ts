import { initializeApp } from 'firebase/app';
import {
  applyActionCode,
  browserLocalPersistence,
  confirmPasswordReset,
  createUserWithEmailAndPassword,
  EmailAuthProvider,
  getAuth,
  getRedirectResult,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  sendEmailVerification,
  sendPasswordResetEmail,
  setPersistence,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  updatePassword,
  updateProfile,
  verifyPasswordResetCode,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type {
  AiGenerationMode,
  AiGenerationRecord,
  TrackItem,
  UserPlaylist,
  UserProfileData,
  UserUsageData,
} from '../types/music';

export type AuthUser = User;

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);

if (typeof window !== 'undefined') {
  void setPersistence(auth, browserLocalPersistence).catch(() => {
    // Fallback to Firebase default persistence if storage is restricted
  });
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection(): Promise<void> {
  if (typeof window === 'undefined') return;
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
void testConnection();

export function subscribeAuthState(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, cb);
}

export function formatFirebaseAuthError(error: unknown): string | null {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code?: string }).code || '')
      : '';

  if (code === 'auth/cancelled-popup-request') {
    return null;
  }
  if (code === 'auth/popup-closed-by-user') {
    return 'Google sign-in window was closed before completing. Please try again.';
  }
  if (code === 'auth/popup-blocked') {
    return 'Sign-in popup was blocked by your browser. Please allow popups for Meloori and try again.';
  }
  if (code === 'auth/unauthorized-domain') {
    const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
    return `Domain "${host}" is not authorized in Firebase Authentication yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
  }
  if (code === 'auth/operation-not-allowed') {
    return 'Email & password sign-in is not enabled in Firebase Authentication yet. Use Continue with Google, or enable Email/Password in Firebase Console → Authentication → Sign-in method.';
  }
  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return 'Invalid email or password. Please check your credentials and try again.';
  }
  if (code === 'auth/email-already-in-use') {
    return 'An account with this email already exists. Try signing in or resetting your password.';
  }
  if (code === 'auth/weak-password') {
    return 'Password is too weak. Please choose at least 6 characters with a mix of letters and numbers.';
  }
  if (code === 'auth/invalid-email') {
    return 'Please enter a valid email address.';
  }
  if (code === 'auth/too-many-requests') {
    return 'Too many attempts right now. Please wait a minute and try again.';
  }
  if (code === 'auth/user-disabled') {
    return 'This account has been disabled. Please contact support.';
  }
  if (code === 'auth/expired-action-code') {
    return 'This verification or reset link has expired. Please request a new one.';
  }
  if (code === 'auth/invalid-action-code') {
    return 'This verification or reset link is invalid or has already been used.';
  }
  if (code === 'auth/requires-recent-login') {
    return 'For your security, please verify your current password or sign in again before updating security settings.';
  }
  if (code === 'auth/network-request-failed') {
    return 'Network error during authentication. Please check your connection and try again.';
  }
  if (error instanceof Error && error.message) {
    return error.message;
  }
  return 'Authentication failed. Please try again.';
}

function getActionUrl(path = '/auth'): { url: string } | undefined {
  if (typeof window === 'undefined') return undefined;
  const origin = window.location.origin;
  if (!origin.startsWith('http://') && !origin.startsWith('https://')) {
    return undefined;
  }
  return { url: `${origin}${path}` };
}

export async function signUpWithEmail(
  displayName: string,
  email: string,
  password: string
): Promise<User> {
  const cleanName = displayName.trim().slice(0, 120);
  const cleanEmail = email.trim();
  const cred = await createUserWithEmailAndPassword(auth, cleanEmail, password);
  if (cleanName) {
    await updateProfile(cred.user, { displayName: cleanName });
  }
  const actionCfg = getActionUrl('/auth');
  await sendEmailVerification(cred.user, actionCfg);
  return cred.user;
}

export async function signInWithEmail(email: string, password: string): Promise<User> {
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  return cred.user;
}

function isEmbeddedInAppBrowser(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /FBAN|FBAV|Instagram|Line\/|MicroMessenger|WhatsApp|Snapchat|Twitter|;\s*wv\b/i.test(ua);
}

export async function signInWithGoogle(preferRedirect = false): Promise<User | null> {
  if (preferRedirect || isEmbeddedInAppBrowser()) {
    await signInWithRedirect(auth, googleProvider);
    return null;
  }
  try {
    const cred = await signInWithPopup(auth, googleProvider);
    return cred.user;
  } catch (error) {
    const code =
      typeof error === 'object' && error !== null && 'code' in error
        ? String((error as { code?: string }).code || '')
        : '';
    if (
      code === 'auth/popup-blocked' ||
      code === 'auth/operation-not-supported-in-this-environment'
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    throw error;
  }
}

export async function getFirebaseIdToken(forceRefresh = false): Promise<string | null> {
  if (!auth.currentUser) return null;
  try {
    return await auth.currentUser.getIdToken(forceRefresh);
  } catch {
    return null;
  }
}

export async function checkGoogleRedirectResult(): Promise<User | null> {
  const res = await getRedirectResult(auth);
  return res?.user ?? null;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function requestPasswordReset(email: string): Promise<void> {
  const actionCfg = getActionUrl('/auth');
  await sendPasswordResetEmail(auth, email.trim(), actionCfg);
}

export async function checkPasswordResetCode(oobCode: string): Promise<string> {
  return verifyPasswordResetCode(auth, oobCode);
}

export async function completePasswordReset(oobCode: string, newPassword: string): Promise<void> {
  await confirmPasswordReset(auth, oobCode, newPassword);
}

export async function applyEmailVerificationCode(oobCode: string): Promise<User | null> {
  await applyActionCode(auth, oobCode);
  if (auth.currentUser) {
    await auth.currentUser.reload();
    return auth.currentUser;
  }
  return null;
}

export async function resendVerificationEmail(): Promise<void> {
  if (!auth.currentUser) {
    throw new Error('Please sign in first to resend a verification email.');
  }
  const actionCfg = getActionUrl('/auth');
  await sendEmailVerification(auth.currentUser, actionCfg);
}

export async function refreshAuthUser(): Promise<User | null> {
  if (!auth.currentUser) return null;
  await auth.currentUser.reload();
  return auth.currentUser;
}

export async function changeUserPassword(
  currentPassword: string,
  newPassword: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.email) {
    throw new Error('Please sign in with an email account before changing your password.');
  }
  const credential = EmailAuthProvider.credential(user.email, currentPassword);
  await reauthenticateWithCredential(user, credential);
  await updatePassword(user, newPassword);
}

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const DEFAULT_PROFILE_LIMIT = 15;

export function isValidFirestoreId(id: string): boolean {
  return typeof id === 'string' && VALID_ID_RE.test(id);
}

function getSafeTimezone(preferred?: string): string {
  const candidate = (preferred || '').trim();
  if (candidate.length >= 2 && candidate.length <= 64) {
    return candidate;
  }
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return tz && tz.length >= 2 && tz.length <= 64 ? tz : 'UTC';
  } catch {
    return 'UTC';
  }
}

function timestampToIso(value: unknown): string | undefined {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  return undefined;
}

export async function syncSignedInUserProfile(user: User): Promise<UserProfileData | null> {
  if (!user.email || !user.emailVerified || !isValidFirestoreId(user.uid)) {
    return null;
  }

  const fallbackName = (user.displayName?.trim() || user.email.split('@')[0] || 'Meloori Listener').slice(0, 120);
  const resolvedTz = getSafeTimezone();
  const providerIds = user.providerData.map((p) => p.providerId).filter(Boolean);

  const profilePath = `user_profiles/${user.uid}`;
  const profileRef = doc(db, 'user_profiles', user.uid);
  let loadedProfile: UserProfileData = {
    uid: user.uid,
    displayName: fallbackName,
    bio: '',
    favoriteGenre: '',
    timezone: resolvedTz,
    email: user.email,
    emailVerified: user.emailVerified,
    providerIds,
  };

  try {
    const snap = await getDoc(profileRef);
    if (!snap.exists()) {
      await setDoc(profileRef, {
        uid: user.uid,
        displayName: fallbackName,
        bio: '',
        favoriteGenre: '',
        dailyLimit: DEFAULT_PROFILE_LIMIT,
        timezone: resolvedTz,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existing = snap.data();
      const storedName =
        typeof existing.displayName === 'string' && existing.displayName.trim()
          ? existing.displayName.trim().slice(0, 120)
          : fallbackName;
      const storedBio = typeof existing.bio === 'string' ? existing.bio.slice(0, 300) : '';
      const storedGenre =
        typeof existing.favoriteGenre === 'string' ? existing.favoriteGenre.slice(0, 64) : '';
      const storedTz = getSafeTimezone(typeof existing.timezone === 'string' ? existing.timezone : resolvedTz);

      if (storedName !== existing.displayName || storedTz !== existing.timezone) {
        await updateDoc(profileRef, {
          displayName: storedName,
          timezone: storedTz,
          updatedAt: serverTimestamp(),
        });
      }

      loadedProfile = {
        uid: user.uid,
        displayName: storedName,
        bio: storedBio,
        favoriteGenre: storedGenre,
        timezone: storedTz,
        email: user.email,
        emailVerified: user.emailVerified,
        providerIds,
        createdAt: timestampToIso(existing.createdAt),
        updatedAt: timestampToIso(existing.updatedAt),
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, profilePath);
  }

  const privatePath = `user_profiles/${user.uid}/private/account`;
  const privateRef = doc(db, 'user_profiles', user.uid, 'private', 'account');
  try {
    const privSnap = await getDoc(privateRef);
    const safeEmail = user.email.slice(0, 254);
    if (!privSnap.exists()) {
      await setDoc(privateRef, {
        uid: user.uid,
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    } else if (privSnap.data().email !== safeEmail) {
      await updateDoc(privateRef, {
        email: safeEmail,
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, privatePath);
  }

  return loadedProfile;
}

export async function updateUserAccountProfile(updates: {
  displayName: string;
  bio: string;
  favoriteGenre: string;
  timezone: string;
}): Promise<UserProfileData> {
  const user = auth.currentUser;
  if (!user || !user.email || !user.emailVerified || !isValidFirestoreId(user.uid)) {
    throw new Error('Please sign in with a verified account before updating your profile.');
  }

  const cleanName = updates.displayName.trim().slice(0, 120);
  if (!cleanName) {
    throw new Error('Display name is required.');
  }
  const cleanBio = updates.bio.trim().slice(0, 300);
  const cleanGenre = updates.favoriteGenre.trim().slice(0, 64);
  const cleanTz = getSafeTimezone(updates.timezone);

  if (user.displayName !== cleanName) {
    await updateProfile(user, { displayName: cleanName });
  }

  const profilePath = `user_profiles/${user.uid}`;
  const profileRef = doc(db, 'user_profiles', user.uid);
  try {
    await updateDoc(profileRef, {
      displayName: cleanName,
      bio: cleanBio,
      favoriteGenre: cleanGenre,
      timezone: cleanTz,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, profilePath);
  }

  return {
    uid: user.uid,
    displayName: cleanName,
    bio: cleanBio,
    favoriteGenre: cleanGenre,
    timezone: cleanTz,
    email: user.email,
    emailVerified: user.emailVerified,
    providerIds: user.providerData.map((p) => p.providerId).filter(Boolean),
    updatedAt: new Date().toISOString(),
  };
}

function toSavedTrackPayload(uid: string, track: TrackItem) {
  const artistNames = (track.artists || [])
    .map((a) => a?.name?.trim() || '')
    .filter(Boolean)
    .slice(0, 10)
    .map((name) => name.slice(0, 120));

  if (artistNames.length === 0) {
    artistNames.push('Meloori Artist');
  }

  const safeDurationSeconds =
    typeof track.durationSeconds === 'number' && Number.isFinite(track.durationSeconds)
      ? Math.max(0, Math.min(86400, Math.round(track.durationSeconds)))
      : 0;

  return {
    id: track.id,
    uid,
    title: (track.title?.trim() || 'Untitled Track').slice(0, 240),
    artistNames,
    artistId: (track.artists?.[0]?.id || '').slice(0, 128),
    albumName: (track.album?.name || '').slice(0, 200),
    albumId: (track.album?.id || '').slice(0, 128),
    duration: (track.duration || '').slice(0, 24),
    durationSeconds: safeDurationSeconds,
    thumbnail: (track.thumbnail || '').slice(0, 1024),
    itemType: track.itemType === 'video' ? ('video' as const) : ('song' as const),
    savedAt: serverTimestamp(),
  };
}

function fromSavedTrackDoc(raw: Record<string, unknown>): TrackItem | null {
  const id = typeof raw.id === 'string' ? raw.id : '';
  const title = typeof raw.title === 'string' ? raw.title : '';
  if (!id || !title) return null;

  const artistNames = Array.isArray(raw.artistNames)
    ? raw.artistNames.filter((n): n is string => typeof n === 'string' && n.length > 0)
    : ['Meloori Artist'];
  const artistId = typeof raw.artistId === 'string' && raw.artistId ? raw.artistId : undefined;
  const albumName = typeof raw.albumName === 'string' ? raw.albumName : '';
  const albumId = typeof raw.albumId === 'string' && raw.albumId ? raw.albumId : undefined;
  const duration = typeof raw.duration === 'string' && raw.duration ? raw.duration : undefined;
  const durationSeconds =
    typeof raw.durationSeconds === 'number' && raw.durationSeconds > 0
      ? raw.durationSeconds
      : undefined;
  const thumbnail = typeof raw.thumbnail === 'string' ? raw.thumbnail : '';
  const itemType = raw.itemType === 'video' ? 'video' : 'song';

  return {
    id,
    title,
    artists: artistNames.map((name, idx) => ({
      name,
      ...(idx === 0 && artistId ? { id: artistId } : {}),
    })),
    ...(albumName ? { album: { name: albumName, ...(albumId ? { id: albumId } : {}) } } : {}),
    ...(duration ? { duration } : {}),
    ...(durationSeconds !== undefined ? { durationSeconds } : {}),
    thumbnail,
    itemType,
  };
}

export async function loadUserLibrary(uid: string): Promise<{
  likedTracks: TrackItem[];
  recentTracks: TrackItem[];
  userPlaylists: UserPlaylist[];
}> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified || !isValidFirestoreId(uid)) {
    return { likedTracks: [], recentTracks: [], userPlaylists: [] };
  }

  let likedTracks: TrackItem[] = [];
  const likedPath = `user_profiles/${uid}/liked_tracks`;
  try {
    const likedSnap = await getDocs(
      query(collection(db, 'user_profiles', uid, 'liked_tracks'), orderBy('savedAt', 'desc'), limit(100))
    );
    likedTracks = likedSnap.docs
      .map((d) => fromSavedTrackDoc(d.data()))
      .filter((t): t is TrackItem => t !== null);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, likedPath);
  }

  let recentTracks: TrackItem[] = [];
  const recentPath = `user_profiles/${uid}/recent_tracks`;
  try {
    const recentSnap = await getDocs(
      query(collection(db, 'user_profiles', uid, 'recent_tracks'), orderBy('savedAt', 'desc'), limit(50))
    );
    recentTracks = recentSnap.docs
      .map((d) => fromSavedTrackDoc(d.data()))
      .filter((t): t is TrackItem => t !== null);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, recentPath);
  }

  let userPlaylists: UserPlaylist[] = [];
  const playlistsPath = `user_profiles/${uid}/playlists`;
  try {
    const plSnap = await getDocs(
      query(collection(db, 'user_profiles', uid, 'playlists'), orderBy('updatedAt', 'desc'), limit(50))
    );

    userPlaylists = await Promise.all(
      plSnap.docs.map(async (plDoc) => {
        const data = plDoc.data();
        const plId = typeof data.id === 'string' ? data.id : plDoc.id;
        const tracksPath = `user_profiles/${uid}/playlists/${plId}/tracks`;
        let tracks: TrackItem[] = [];
        try {
          const tracksSnap = await getDocs(
            query(
              collection(db, 'user_profiles', uid, 'playlists', plId, 'tracks'),
              orderBy('savedAt', 'desc'),
              limit(100)
            )
          );
          tracks = tracksSnap.docs
            .map((d) => fromSavedTrackDoc(d.data()))
            .filter((t): t is TrackItem => t !== null);
        } catch (error) {
          handleFirestoreError(error, OperationType.LIST, tracksPath);
        }

        return {
          id: plId,
          name: typeof data.name === 'string' ? data.name : 'Untitled Playlist',
          description: typeof data.description === 'string' ? data.description : '',
          coverUrl: typeof data.coverUrl === 'string' ? data.coverUrl : '',
          createdAt: timestampToIso(data.createdAt) || new Date().toISOString(),
          tracks,
        };
      })
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, playlistsPath);
  }

  return { likedTracks, recentTracks, userPlaylists };
}

export async function saveLikedTrackToFirestore(uid: string, track: TrackItem): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(track.id)) return;
  const path = `user_profiles/${uid}/liked_tracks/${track.id}`;
  try {
    await setDoc(doc(db, 'user_profiles', uid, 'liked_tracks', track.id), toSavedTrackPayload(uid, track));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function removeLikedTrackFromFirestore(uid: string, trackId: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(trackId)) return;
  const path = `user_profiles/${uid}/liked_tracks/${trackId}`;
  try {
    await deleteDoc(doc(db, 'user_profiles', uid, 'liked_tracks', trackId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordRecentTrackToFirestore(uid: string, track: TrackItem): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(track.id)) return;
  const path = `user_profiles/${uid}/recent_tracks/${track.id}`;
  try {
    await setDoc(doc(db, 'user_profiles', uid, 'recent_tracks', track.id), toSavedTrackPayload(uid, track));
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function createPlaylistInFirestore(uid: string, playlist: UserPlaylist): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(playlist.id)) return;

  const path = `user_profiles/${uid}/playlists/${playlist.id}`;
  try {
    await setDoc(doc(db, 'user_profiles', uid, 'playlists', playlist.id), {
      id: playlist.id,
      uid,
      name: playlist.name.trim().slice(0, 120),
      description: playlist.description.trim().slice(0, 300),
      coverUrl: playlist.coverUrl.slice(0, 1024),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }

  for (const track of playlist.tracks) {
    if (!isValidFirestoreId(track.id)) continue;
    const trackPath = `user_profiles/${uid}/playlists/${playlist.id}/tracks/${track.id}`;
    try {
      await setDoc(
        doc(db, 'user_profiles', uid, 'playlists', playlist.id, 'tracks', track.id),
        toSavedTrackPayload(uid, track)
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.CREATE, trackPath);
    }
  }
}

export async function addTrackToPlaylistInFirestore(
  uid: string,
  playlistId: string,
  track: TrackItem
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(playlistId) || !isValidFirestoreId(track.id)) return;

  const trackPath = `user_profiles/${uid}/playlists/${playlistId}/tracks/${track.id}`;
  try {
    await setDoc(
      doc(db, 'user_profiles', uid, 'playlists', playlistId, 'tracks', track.id),
      toSavedTrackPayload(uid, track)
    );
    await updateDoc(doc(db, 'user_profiles', uid, 'playlists', playlistId), {
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, trackPath);
  }
}

export async function removeTrackFromPlaylistInFirestore(
  uid: string,
  playlistId: string,
  trackId: string
): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(playlistId) || !isValidFirestoreId(trackId)) return;

  const trackPath = `user_profiles/${uid}/playlists/${playlistId}/tracks/${trackId}`;
  try {
    await deleteDoc(doc(db, 'user_profiles', uid, 'playlists', playlistId, 'tracks', trackId));
    await updateDoc(doc(db, 'user_profiles', uid, 'playlists', playlistId), {
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, trackPath);
  }
}

export async function deletePlaylistInFirestore(uid: string, playlistId: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(playlistId)) return;

  const plPath = `user_profiles/${uid}/playlists/${playlistId}`;
  try {
    const tracksSnap = await getDocs(
      query(collection(db, 'user_profiles', uid, 'playlists', playlistId, 'tracks'), limit(200))
    );
    if (!tracksSnap.empty) {
      const batch = writeBatch(db);
      for (const trackDoc of tracksSnap.docs) {
        batch.delete(trackDoc.ref);
      }
      await batch.commit();
    }
    await deleteDoc(doc(db, 'user_profiles', uid, 'playlists', playlistId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, plPath);
  }
}

export const DAILY_AI_CREDIT_LIMIT = 15;

function formatPeriodKeyInTimezone(ms: number, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date(ms));
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) {
      return `${y}-${m}-${d}`;
    }
  } catch {
    // Fall back to UTC below
  }
  return new Date(ms).toISOString().slice(0, 10);
}

export function computeUsagePeriodWindow(preferredTimezone?: string): {
  timezone: string;
  periodKey: string;
  nextResetAtMs: number;
} {
  const timezone = getSafeTimezone(preferredTimezone);
  const now = Date.now();
  const periodKey = formatPeriodKeyInTimezone(now, timezone);

  // Locate next local midnight cleanly in 15-minute increments then refine to nearest minute
  let probe = now + 60 * 1000;
  const maxProbe = now + 26 * 60 * 60 * 1000;
  while (probe < maxProbe && formatPeriodKeyInTimezone(probe, timezone) === periodKey) {
    probe += 15 * 60 * 1000;
  }
  while (probe - 60 * 1000 > now && formatPeriodKeyInTimezone(probe - 60 * 1000, timezone) !== periodKey) {
    probe -= 60 * 1000;
  }

  // Clamp strictly inside Firestore rule bounds: (request.time.toMillis(), request.time.toMillis() + 90_000_000]
  const minSafe = now + 60 * 1000;
  const maxSafe = now + 88_000_000;
  const nextResetAtMs = Math.max(minSafe, Math.min(maxSafe, Math.round(probe)));

  return { timezone, periodKey, nextResetAtMs };
}

function normalizeUserUsage(uid: string, raw: Record<string, unknown>): UserUsageData {
  const dailyLimit = DAILY_AI_CREDIT_LIMIT;
  const usedRaw = typeof raw.usedCredits === 'number' ? raw.usedCredits : 0;
  const usedCredits = Math.max(0, Math.min(dailyLimit, Math.floor(usedRaw)));
  const periodKey =
    typeof raw.periodKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.periodKey)
      ? raw.periodKey
      : formatPeriodKeyInTimezone(Date.now(), 'UTC');
  const timezone = getSafeTimezone(typeof raw.timezone === 'string' ? raw.timezone : undefined);
  const nextResetAtMs =
    typeof raw.nextResetAtMs === 'number' && Number.isFinite(raw.nextResetAtMs)
      ? raw.nextResetAtMs
      : computeUsagePeriodWindow(timezone).nextResetAtMs;
  const totalLifetimeGenerations =
    typeof raw.totalLifetimeGenerations === 'number' && raw.totalLifetimeGenerations >= 0
      ? Math.floor(raw.totalLifetimeGenerations)
      : usedCredits;

  return {
    uid,
    dailyLimit,
    usedCredits,
    remainingCredits: Math.max(0, dailyLimit - usedCredits),
    periodKey,
    timezone,
    nextResetAtMs,
    totalLifetimeGenerations,
    lastResetAt: timestampToIso(raw.lastResetAt),
    createdAt: timestampToIso(raw.createdAt),
    updatedAt: timestampToIso(raw.updatedAt),
  };
}

export async function syncUserUsage(uid: string, preferredTimezone?: string): Promise<UserUsageData | null> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified || !isValidFirestoreId(uid)) {
    return null;
  }

  const usagePath = `user_usage/${uid}`;
  const usageRef = doc(db, 'user_usage', uid);
  const win = computeUsagePeriodWindow(preferredTimezone);

  try {
    const snap = await getDoc(usageRef);
    if (!snap.exists()) {
      await setDoc(usageRef, {
        uid,
        dailyLimit: DAILY_AI_CREDIT_LIMIT,
        usedCredits: 0,
        periodKey: win.periodKey,
        timezone: win.timezone,
        nextResetAtMs: win.nextResetAtMs,
        totalLifetimeGenerations: 0,
        lastResetAt: serverTimestamp(),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        uid,
        dailyLimit: DAILY_AI_CREDIT_LIMIT,
        usedCredits: 0,
        remainingCredits: DAILY_AI_CREDIT_LIMIT,
        periodKey: win.periodKey,
        timezone: win.timezone,
        nextResetAtMs: win.nextResetAtMs,
        totalLifetimeGenerations: 0,
      };
    }

    const existing = snap.data();
    const existingResetMs =
      typeof existing.nextResetAtMs === 'number' ? existing.nextResetAtMs : 0;
    const existingPeriod = typeof existing.periodKey === 'string' ? existing.periodKey : '';
    const existingTotal =
      typeof existing.totalLifetimeGenerations === 'number' ? existing.totalLifetimeGenerations : 0;

    if (Date.now() >= existingResetMs + 5000 && win.periodKey !== existingPeriod) {
      await updateDoc(usageRef, {
        usedCredits: 0,
        periodKey: win.periodKey,
        timezone: win.timezone,
        nextResetAtMs: win.nextResetAtMs,
        totalLifetimeGenerations: existingTotal,
        lastResetAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return {
        uid,
        dailyLimit: DAILY_AI_CREDIT_LIMIT,
        usedCredits: 0,
        remainingCredits: DAILY_AI_CREDIT_LIMIT,
        periodKey: win.periodKey,
        timezone: win.timezone,
        nextResetAtMs: win.nextResetAtMs,
        totalLifetimeGenerations: existingTotal,
        createdAt: timestampToIso(existing.createdAt),
        lastResetAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    return normalizeUserUsage(uid, existing);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, usagePath);
  }
}

export async function commitSuccessfulAiGeneration(params: {
  uid: string;
  mode: AiGenerationMode;
  prompt: string;
  title: string;
  content: string;
  timezone?: string;
}): Promise<{ usage: UserUsageData; generation: AiGenerationRecord }> {
  const { uid, mode, prompt, title, content, timezone } = params;
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified || !isValidFirestoreId(uid)) {
    throw new Error('Please sign in with a verified Meloori account to use AI Music Studio.');
  }

  const cleanPrompt = prompt.trim().slice(0, 500) || 'Custom music prompt';
  const cleanTitle = title.trim().slice(0, 160) || 'Meloori AI Studio Creation';
  const cleanContent = content.trim().slice(0, 10000) || 'Generated output';
  const genId = `gen_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  const usageRef = doc(db, 'user_usage', uid);
  const genRef = doc(db, 'ai_generations', genId);
  const win = computeUsagePeriodWindow(timezone);

  try {
    const result = await runTransaction(db, async (tx) => {
      const usageSnap = await tx.get(usageRef);
      let nextUsed = 1;
      let nextTotal = 1;
      let activePeriod = win.periodKey;
      let activeTz = win.timezone;
      let activeResetMs = win.nextResetAtMs;
      let existingCreatedAt: string | undefined;

      if (!usageSnap.exists()) {
        tx.set(usageRef, {
          uid,
          dailyLimit: DAILY_AI_CREDIT_LIMIT,
          usedCredits: 1,
          periodKey: activePeriod,
          timezone: activeTz,
          nextResetAtMs: activeResetMs,
          totalLifetimeGenerations: 1,
          lastResetAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        const existing = usageSnap.data();
        const existingUsed = typeof existing.usedCredits === 'number' ? existing.usedCredits : 0;
        const existingTotal =
          typeof existing.totalLifetimeGenerations === 'number' ? existing.totalLifetimeGenerations : existingUsed;
        const existingResetMs =
          typeof existing.nextResetAtMs === 'number' ? existing.nextResetAtMs : 0;
        const existingPeriod = typeof existing.periodKey === 'string' ? existing.periodKey : '';
        existingCreatedAt = timestampToIso(existing.createdAt);

        if (Date.now() >= existingResetMs + 5000 && win.periodKey !== existingPeriod) {
          nextUsed = 1;
          nextTotal = existingTotal + 1;
          tx.update(usageRef, {
            usedCredits: nextUsed,
            periodKey: activePeriod,
            timezone: activeTz,
            nextResetAtMs: activeResetMs,
            totalLifetimeGenerations: nextTotal,
            lastResetAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } else {
          if (existingUsed >= DAILY_AI_CREDIT_LIMIT) {
            throw new Error('Daily limit of 15 AI credits reached. Your credits reset at midnight.');
          }
          nextUsed = existingUsed + 1;
          nextTotal = existingTotal + 1;
          activePeriod = existingPeriod || win.periodKey;
          activeTz = typeof existing.timezone === 'string' ? existing.timezone : win.timezone;
          activeResetMs = existingResetMs || win.nextResetAtMs;
          tx.update(usageRef, {
            usedCredits: nextUsed,
            totalLifetimeGenerations: nextTotal,
            updatedAt: serverTimestamp(),
          });
        }
      }

      tx.set(genRef, {
        id: genId,
        uid,
        mode,
        prompt: cleanPrompt,
        title: cleanTitle,
        content: cleanContent,
        periodKey: activePeriod,
        createdAt: serverTimestamp(),
      });

      const usage: UserUsageData = {
        uid,
        dailyLimit: DAILY_AI_CREDIT_LIMIT,
        usedCredits: nextUsed,
        remainingCredits: Math.max(0, DAILY_AI_CREDIT_LIMIT - nextUsed),
        periodKey: activePeriod,
        timezone: activeTz,
        nextResetAtMs: activeResetMs,
        totalLifetimeGenerations: nextTotal,
        createdAt: existingCreatedAt,
        updatedAt: new Date().toISOString(),
      };

      const generation: AiGenerationRecord = {
        id: genId,
        uid,
        mode,
        prompt: cleanPrompt,
        title: cleanTitle,
        content: cleanContent,
        periodKey: activePeriod,
        createdAt: new Date().toISOString(),
      };

      return { usage, generation };
    });

    return result;
  } catch (error) {
    if (error instanceof Error && error.message.includes('Daily limit of 15 AI credits')) {
      throw error;
    }
    handleFirestoreError(error, OperationType.WRITE, `user_usage/${uid}`);
  }
}

export async function loadAiGenerationsHistory(uid: string): Promise<AiGenerationRecord[]> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified || !isValidFirestoreId(uid)) {
    return [];
  }

  try {
    const snap = await getDocs(
      query(collection(db, 'ai_generations'), where('uid', '==', uid), limit(50))
    );

    const records: AiGenerationRecord[] = snap.docs
      .map((d) => {
        const raw = d.data();
        const mode =
          raw.mode === 'playlist' || raw.mode === 'lyrics' || raw.mode === 'insight'
            ? raw.mode
            : 'playlist';
        return {
          id: typeof raw.id === 'string' ? raw.id : d.id,
          uid: typeof raw.uid === 'string' ? raw.uid : uid,
          mode,
          prompt: typeof raw.prompt === 'string' ? raw.prompt : '',
          title: typeof raw.title === 'string' ? raw.title : 'AI Studio Creation',
          content: typeof raw.content === 'string' ? raw.content : '',
          periodKey: typeof raw.periodKey === 'string' ? raw.periodKey : '',
          createdAt: timestampToIso(raw.createdAt) || new Date(0).toISOString(),
        };
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

    return records;
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, 'ai_generations');
  }
}

export async function deleteAiGeneration(uid: string, generationId: string): Promise<void> {
  if (!auth.currentUser || auth.currentUser.uid !== uid || !auth.currentUser.emailVerified) return;
  if (!isValidFirestoreId(uid) || !isValidFirestoreId(generationId)) return;

  try {
    await deleteDoc(doc(db, 'ai_generations', generationId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `ai_generations/${generationId}`);
  }
}
