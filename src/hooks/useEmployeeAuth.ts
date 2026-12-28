import { useCallback, useEffect, useState } from "react";
import { EMPLOYEE_AUTH_CHANGED, notifyEmployeeAuthChanged } from "./employeeAuthEvents";

import {
  fetchReservationProfile,
  isReservationsConfigured,
  refreshReservationsSession,
  sendReservationsPasswordReset,
  setReservationsAccessToken,
  signInReservationsUser,
  verifyUnifiedLoginCode,
  signOutReservationsUser,
  type ReservationAuthSession,
  type ReservationProfileRecord,
  updateReservationsPassword,
  upsertReservationProfile,
  verifyReservationsPassword,
} from "../pages/reservationSupabase";

export const EMPLOYEE_AUTH_SESSION_KEY = "geekd.reservations.authSession";
export const EMPLOYEE_AUTH_SESSION_EVENT = "geekd.employeeAuthSessionChanged";

const readStoredSession = () => {
  const stored = window.localStorage.getItem(EMPLOYEE_AUTH_SESSION_KEY);

  if (!stored) return null;

  try {
    return JSON.parse(stored) as ReservationAuthSession;
  } catch {
    window.localStorage.removeItem(EMPLOYEE_AUTH_SESSION_KEY);
    return null;
  }
};

export const useEmployeeAuth = () => {
  const [authSession, setAuthSession] =
    useState<ReservationAuthSession | null>(null);
  const [profile, setProfile] = useState<ReservationProfileRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [authLoading, setAuthLoading] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const persistSession = useCallback((session: ReservationAuthSession | null) => {
    const previous = window.localStorage.getItem(EMPLOYEE_AUTH_SESSION_KEY);
    setAuthSession(session);

    if (session) {
      setReservationsAccessToken(session.access_token);
      window.localStorage.setItem(
        EMPLOYEE_AUTH_SESSION_KEY,
        JSON.stringify(session)
      );
    } else {
      setReservationsAccessToken("");
      window.localStorage.removeItem(EMPLOYEE_AUTH_SESSION_KEY);
      window.localStorage.removeItem("geekd.reservations.profileRequired");
      setProfile(null);
    }
    if (previous !== window.localStorage.getItem(EMPLOYEE_AUTH_SESSION_KEY)) {
      notifyEmployeeAuthChanged();
    }
  }, []);

  const loadProfile = useCallback(async (session: ReservationAuthSession) => {
    const profileRow = await fetchReservationProfile(session.user.id);
    if (readStoredSession()?.access_token === session.access_token) setProfile(profileRow);
    return profileRow;
  }, []);

  useEffect(() => {
    let generation = 0;
    const sync = async () => {
      const current = ++generation;
      const session = readStoredSession();
      setAuthSession(session);
      setProfile(previous => previous?.id === session?.user.id ? previous : null);
      if (!session) {
        setReservationsAccessToken("");
        setLoading(false);
        return;
      }
      setReservationsAccessToken(session.access_token);
      try {
        const nextProfile = await fetchReservationProfile(session.user.id);
        if (current === generation) setProfile(nextProfile);
      } catch {
        if (current === generation) setProfile(null);
      }
    };
    const onStorage = (event: StorageEvent) => {
      if (event.key === EMPLOYEE_AUTH_SESSION_KEY || event.key === null) void sync();
    };
    window.addEventListener(EMPLOYEE_AUTH_CHANGED, sync);
    window.addEventListener("storage", onStorage);
    return () => {
      generation++;
      window.removeEventListener(EMPLOYEE_AUTH_CHANGED, sync);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  useEffect(() => {
    let mounted = true;

    const boot = async () => {
      if (!isReservationsConfigured) {
        setLoading(false);
        return;
      }

      const storedSession = readStoredSession();

      if (!storedSession) {
        setLoading(false);
        return;
      }

      try {
        const now = Math.floor(Date.now() / 1000);
        const session =
          storedSession.expires_at <= now + 60
            ? await refreshReservationsSession(storedSession.refresh_token)
            : storedSession;

        if (!mounted || readStoredSession()?.access_token !== storedSession.access_token) return;

        persistSession(session);
        await loadProfile(session);
      } catch (err) {
        if (!mounted || readStoredSession()?.access_token !== storedSession.access_token) return;

        persistSession(null);
        setError(
          err instanceof Error ? err.message : "Unable to restore your session."
        );
      } finally {
        if (mounted) {
          setLoading(false);
        }
      }
    };

    boot();

    return () => {
      mounted = false;
    };
  }, [loadProfile, persistSession]);

  // Renew before expiry without unmounting the pricing draft or reviving a signed-out user.
  useEffect(() => {
    if (!authSession || loading) return;
    const expiresAt = authSession.expires_at * 1000;
    let active = true;
    let timer: number;
    const current = () => active && readStoredSession()?.access_token === authSession.access_token;
    const renew = async () => {
      if (!current()) return;
      try {
        const session = await refreshReservationsSession(authSession.refresh_token);
        if (current()) persistSession(session);
      } catch {
        if (!current()) return;
        if (Date.now() < expiresAt) timer = window.setTimeout(renew, 15000);
        else persistSession(null);
      }
    };
    timer = window.setTimeout(renew, Math.max(0, expiresAt - Date.now() - 60000));
    return () => { active = false; window.clearTimeout(timer); };
  }, [authSession, loading, persistSession]);

  useEffect(() => {
    const handleSessionChange = (event: Event) => {
      const { session } = (event as CustomEvent<{
        session: ReservationAuthSession | null;
      }>).detail;

      setAuthSession(session);

      if (session) {
        setReservationsAccessToken(session.access_token);
        void loadProfile(session).catch((err) => {
          setError(
            err instanceof Error ? err.message : "Unable to load your profile."
          );
        });
      } else {
        setReservationsAccessToken("");
        setProfile(null);
      }
    };

    window.addEventListener(EMPLOYEE_AUTH_SESSION_EVENT, handleSessionChange);

    return () => {
      window.removeEventListener(EMPLOYEE_AUTH_SESSION_EVENT, handleSessionChange);
    };
  }, [loadProfile]);

  const login = async (email: string, password: string) => {
    setAuthLoading(true);
    setError("");
    setMessage("");

    try {
      const session = await signInReservationsUser(email.trim(), password);
      persistSession(session);
      await loadProfile(session);
      setMessage("Logged in.");
      return session;
    } catch (err) {
      const nextError = err instanceof Error ? err.message : "Unable to log in.";
      setError(nextError);
      throw new Error(nextError);
    } finally {
      setAuthLoading(false);
    }
  };

  const logout = async () => {
    const accessToken = authSession?.access_token;
    setAuthLoading(true);
    setError("");
    setMessage("");

    try {
      if (accessToken) {
        await signOutReservationsUser(accessToken);
      }
    } finally {
      persistSession(null);
      setAuthLoading(false);
    }
  };

  const saveProfile = async (displayName: string) => {
    if (!authSession) {
      throw new Error("Log in before saving your profile.");
    }

    if (!authSession.user.email) {
      throw new Error("Your account email is required before saving your profile.");
    }

    setAuthLoading(true);
    setError("");
    setMessage("");

    try {
      const savedProfile = await upsertReservationProfile({
        id: authSession.user.id,
        display_name: displayName.trim(),
        contact: authSession.user.email,
        role: profile?.role,
        is_active: profile?.is_active,
      });
      setProfile(savedProfile);
      notifyEmployeeAuthChanged();
      setMessage("Profile saved.");
      return savedProfile;
    } catch (err) {
      const nextError =
        err instanceof Error ? err.message : "Unable to save profile.";
      setError(nextError);
      throw new Error(nextError);
    } finally {
      setAuthLoading(false);
    }
  };

  const changePassword = async (
    currentPassword: string,
    password: string,
    confirmPassword: string
  ) => {
    if (!authSession) {
      throw new Error("Log in before changing your password.");
    }

    if (!authSession.user.email) {
      throw new Error("Your account email is required to change your password.");
    }

    if (!currentPassword) {
      throw new Error("Enter your current password first.");
    }

    if (password.length < 8) {
      throw new Error("Password must be at least 8 characters.");
    }

    if (password !== confirmPassword) {
      throw new Error("Passwords do not match.");
    }

    setAuthLoading(true);
    setError("");
    setMessage("");

    try {
      await verifyReservationsPassword(authSession.user.email, currentPassword);
      const user = await updateReservationsPassword(
        authSession.access_token,
        password
      );
      persistSession({ ...authSession, user });
      setMessage("Password changed.");
    } catch (err) {
      const nextError =
        err instanceof Error ? err.message : "Unable to change password.";
      setError(nextError);
      throw new Error(nextError);
    } finally {
      setAuthLoading(false);
    }
  };

  const requestPasswordReset = async (email: string) => {
    if (!email.trim()) {
      setError("Enter your email first, then request a reset link.");
      return;
    }

    setAuthLoading(true);
    setError("");
    setMessage("");

    try {
      await sendReservationsPasswordReset(
        email.trim(),
        `${window.location.origin}/reservations`
      );
      setMessage("Password reset link sent. Check your email.");
    } catch (err) {
      setError(
        err instanceof TypeError
          ? "Could not reach the authentication server. Check that Supabase is running and try again."
          : err instanceof Error
            ? err.message
            : "Unable to send password reset link."
      );
    } finally {
      setAuthLoading(false);
    }
  };

  return {
    loginWithCode: async (email: string, code: string) => {
      const session = await verifyUnifiedLoginCode(email, code);
      persistSession(session);
      await loadProfile(session);
      return session;
    },
    authSession,
    profile,
    loading,
    authLoading,
    error,
    message,
    isConfigured: isReservationsConfigured,
    setError,
    setMessage,
    login,
    logout,
    saveProfile,
    changePassword,
    requestPasswordReset,
  };
};
