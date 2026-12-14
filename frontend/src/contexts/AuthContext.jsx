import { createContext, useContext, useEffect, useState } from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from 'firebase/auth';
import { auth, isFirebaseConfigured } from '../services/firebase';
import { verifyAuthToken } from '../services/authService';
import { clearDocumentCache } from '../services/documentService';
import { clearChatCache } from '../services/chatService';

const AuthContext = createContext(null);

export function mapFirebaseAuthError(error) {
  const code = error?.code || '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password. Please check your credentials and try again.';
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Try logging in instead.';
    case 'auth/weak-password':
      return 'Password is too weak. Use at least 6 characters with letters and numbers.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/too-many-requests':
      return 'Too many failed attempts. Please wait a few minutes and try again.';
    case 'auth/network-request-failed':
      return 'Network error while connecting to authentication service. Check your internet connection.';
    case 'auth/user-disabled':
      return 'This account has been disabled. Please contact support.';
    default:
      return error?.message || 'Authentication failed. Please try again.';
  }
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);

      if (firebaseUser) {
        // Best-effort sync with backend so user record is initialized in DB.
        try {
          await verifyAuthToken();
        } catch {
          // Backend might be offline during frontend-only viewing; handled gracefully.
        }
      }
    });

    return () => unsubscribe();
  }, []);

  async function signup(fullName, email, password) {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase is not configured. Add your Firebase keys to frontend/.env.');
    }

    const credential = await createUserWithEmailAndPassword(auth, email.trim(), password);
    if (fullName && fullName.trim()) {
      await updateProfile(credential.user, { displayName: fullName.trim() });
      // Trigger state update with updated displayName
      setUser({ ...credential.user, displayName: fullName.trim() });
    }

    try {
      await verifyAuthToken();
    } catch {
      // Non-fatal if backend isn't running yet
    }

    return credential.user;
  }

  async function login(email, password) {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase is not configured. Add your Firebase keys to frontend/.env.');
    }

    const credential = await signInWithEmailAndPassword(auth, email.trim(), password);
    try {
      await verifyAuthToken();
    } catch {
      // Non-fatal if backend isn't running yet
    }
    return credential.user;
  }

  async function logout() {
    clearDocumentCache();
    clearChatCache();
    if (!auth) return;
    await signOut(auth);
  }

  async function resetPassword(email) {
    if (!isFirebaseConfigured || !auth) {
      throw new Error('Firebase is not configured. Add your Firebase keys to frontend/.env.');
    }
    await sendPasswordResetEmail(auth, email.trim());
  }

  const value = {
    user,
    loading,
    isFirebaseConfigured,
    signup,
    login,
    logout,
    resetPassword,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return context;
}
