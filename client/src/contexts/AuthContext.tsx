import {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
  ReactNode,
} from "react";
import type { User } from "firebase/auth";
import { useLocation } from "wouter";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db } from "@/lib/firebase";
import {
  getAuthInstance,
  hasIndexedDBAuthUser,
  hasLocalStorageAuthUser,
  initFirebaseAuth,
  pathNeedsAuth,
} from "@/lib/firebaseAuth";
import {
  getEmailVerificationActionCodeSettings,
  isEmailVerificationConfirmed,
} from "@/lib/emailVerification";
import {
  getPasswordResetActionCodeSettings,
  isContinueUrlError,
} from "@/lib/passwordReset";

export type SignUpResult = {
  error: any;
  /** True only when Firebase accepted sendEmailVerification. */
  verificationEmailSent?: boolean;
  /** Set when account was created but verification email failed to send. */
  verificationEmailError?: any;
};

interface AuthContextType {
  user: User | null;
  loading: boolean;
  signUp: (
    email: string,
    password: string,
    fullName: string,
    birthday?: string
  ) => Promise<SignUpResult>;
  signIn: (email: string, password: string) => Promise<{ error: any }>;
  signOut: () => Promise<void>;
  /** Resend verification for the currently signed-in unverified user. */
  resendVerificationEmail: () => Promise<{ error: any; sent: boolean }>;
  /** Apply oobCode from the email link, then refresh; verified only if emailVerified. */
  completeEmailVerification: (
    oobCode: string
  ) => Promise<{ error: any; verified: boolean }>;
  /** Reload Firebase user so emailVerified reflects server state. */
  refreshUser: () => Promise<User | null>;
  /** Firebase password reset email (hosted reset page, continue URL = sign-in). */
  sendPasswordReset: (email: string) => Promise<{ error: any }>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

async function authRequired() {
  const auth = await initFirebaseAuth();
  if (!auth) throw new Error("Sign-in is not available right now.");
  return auth;
}

async function sendVerificationToUser(target: User) {
  const { sendEmailVerification } = await import("firebase/auth");
  const actionCodeSettings = getEmailVerificationActionCodeSettings();
  await sendEmailVerification(target, actionCodeSettings);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [location] = useLocation();
  const unsubRef = useRef<(() => void) | undefined>(undefined);
  const listenStarted = useRef(false);

  const startAuthListener = useCallback(async () => {
    if (listenStarted.current) return;
    listenStarted.current = true;
    const auth = await initFirebaseAuth();
    if (!auth) {
      listenStarted.current = false;
      setUser(null);
      setLoading(false);
      return;
    }
    const { onAuthStateChanged } = await import("firebase/auth");
    unsubRef.current = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setLoading(false);
    });
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function boot() {
      if (typeof window === "undefined") {
        setLoading(false);
        return;
      }
      // Auth-needed routes, or a cheap localStorage session hint: start now.
      if (pathNeedsAuth(window.location.pathname) || hasLocalStorageAuthUser()) {
        await startAuthListener();
        return;
      }
      // Logged-out marketing path: do not create the Auth iframe.
      setLoading(false);
      // If IndexedDB has a persisted session, restore it without blocking first paint.
      const persisted = await hasIndexedDBAuthUser();
      if (cancelled || !persisted) return;
      setLoading(true);
      await startAuthListener();
    }

    boot();
    return () => {
      cancelled = true;
    };
  }, [startAuthListener]);

  // Client-side navigation onto checkout / login / account / admin.
  useEffect(() => {
    if (!pathNeedsAuth(location)) return;
    if (getAuthInstance() || listenStarted.current) return;
    setLoading(true);
    startAuthListener();
  }, [location, startAuthListener]);

  useEffect(() => {
    return () => {
      unsubRef.current?.();
    };
  }, []);

  const refreshUser = useCallback(async (): Promise<User | null> => {
    const auth = await initFirebaseAuth();
    if (!auth?.currentUser) {
      setUser(null);
      return null;
    }
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    setUser(refreshed);
    return refreshed;
  }, []);

  const signUp = useCallback(
    async (
      email: string,
      password: string,
      fullName: string,
      birthday?: string
    ): Promise<SignUpResult> => {
      try {
        const auth = await authRequired();
        await startAuthListener();
        const { createUserWithEmailAndPassword, updateProfile } = await import("firebase/auth");
        const { user: newUser } = await createUserWithEmailAndPassword(
          auth,
          email,
          password
        );

        await updateProfile(newUser, { displayName: fullName });

        await setDoc(doc(db, "profiles", newUser.uid), {
          uid: newUser.uid,
          fullName,
          email,
          birthday: birthday || null,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        // Account exists even if verification email fails — surface that separately.
        try {
          await sendVerificationToUser(newUser);
          return { error: null, verificationEmailSent: true };
        } catch (verifyErr: any) {
          return {
            error: null,
            verificationEmailSent: false,
            verificationEmailError: verifyErr,
          };
        }
      } catch (err: any) {
        return { error: err };
      }
    },
    [startAuthListener]
  );

  const signIn = useCallback(
    async (email: string, password: string): Promise<{ error: any }> => {
      try {
        const auth = await authRequired();
        await startAuthListener();
        const { signInWithEmailAndPassword } = await import("firebase/auth");
        await signInWithEmailAndPassword(auth, email, password);
        return { error: null };
      } catch (err: any) {
        return { error: err };
      }
    },
    [startAuthListener]
  );

  const signOut = useCallback(async () => {
    const auth = await initFirebaseAuth();
    if (!auth) return;
    const { signOut: firebaseSignOut } = await import("firebase/auth");
    await firebaseSignOut(auth);
  }, []);

  const resendVerificationEmail = useCallback(async (): Promise<{
    error: any;
    sent: boolean;
  }> => {
    try {
      const auth = await initFirebaseAuth();
      const current = auth?.currentUser;
      if (!current) {
        return {
          error: new Error("You must be signed in to resend verification."),
          sent: false,
        };
      }
      if (current.emailVerified) {
        return { error: null, sent: false };
      }
      await sendVerificationToUser(current);
      return { error: null, sent: true };
    } catch (err: any) {
      return { error: err, sent: false };
    }
  }, []);

  const completeEmailVerification = useCallback(
    async (
      oobCode: string
    ): Promise<{ error: any; verified: boolean }> => {
      try {
        const auth = await authRequired();
        const { applyActionCode } = await import("firebase/auth");
        await applyActionCode(auth, oobCode);
      } catch (err: any) {
        return { error: err, verified: false };
      }

      let refreshed: User | null = null;
      try {
        refreshed = await refreshUser();
      } catch (reloadErr: any) {
        return {
          error:
            reloadErr ||
            new Error(
              "Verification may have completed, but we couldn’t refresh your account. Sign in and use Resend if needed."
            ),
          verified: false,
        };
      }

      if (!isEmailVerificationConfirmed(refreshed)) {
        return {
          error: new Error(
            "We couldn’t confirm your email is verified yet. Sign in and use Resend if you need a new link."
          ),
          verified: false,
        };
      }

      return { error: null, verified: true };
    },
    [refreshUser]
  );

  const sendPasswordReset = useCallback(
    async (email: string): Promise<{ error: any }> => {
      const auth = await initFirebaseAuth();
      if (!auth) return { error: new Error("Sign-in is not available right now.") };
      const { sendPasswordResetEmail } = await import("firebase/auth");
      try {
        await sendPasswordResetEmail(auth, email, getPasswordResetActionCodeSettings());
        return { error: null };
      } catch (err: any) {
        // A host missing from Authorized domains (e.g. a preview) rejects the
        // continue URL; still send the reset link, just without "Continue".
        if (isContinueUrlError(err?.code)) {
          try {
            await sendPasswordResetEmail(auth, email);
            return { error: null };
          } catch (retryErr: any) {
            return { error: retryErr };
          }
        }
        return { error: err };
      }
    },
    []
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        signUp,
        signIn,
        signOut,
        resendVerificationEmail,
        completeEmailVerification,
        refreshUser,
        sendPasswordReset,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
