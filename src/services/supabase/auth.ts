import type { ReservationAuthSession, ReservationAuthUser, SupabaseAuthResponse, SupabaseAuthUserResponse } from './types';
import { publishableKey, requestAuthJson, setReservationsAccessToken, supabaseUrl } from './client';

export const normalizeAuthSession = (
  response: SupabaseAuthResponse
): ReservationAuthSession => ({
  access_token: response.access_token,
  refresh_token: response.refresh_token,
  expires_at:
    response.expires_at ??
    Math.floor(Date.now() / 1000) + (response.expires_in ?? 3600),
  user: {
    id: response.user.id,
    email: response.user.email,
  },
});

export const createReservationsSession = (
  accessToken: string,
  refreshToken: string,
  expiresIn: number,
  user: ReservationAuthUser
): ReservationAuthSession => {
  const session = {
    access_token: accessToken,
    refresh_token: refreshToken,
    expires_at: Math.floor(Date.now() / 1000) + expiresIn,
    user,
  };
  setReservationsAccessToken(session.access_token);

  return session;
};

export const fetchReservationsAuthUser = async (accessToken: string) => {
  const user = await requestAuthJson<SupabaseAuthUserResponse>("user", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  return {
    id: user.id,
    email: user.email,
  };
};

export const signInReservationsUser = async (
  email: string,
  password: string
) => {
  const response = await requestAuthJson<SupabaseAuthResponse>(
    "token?grant_type=password",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }
  );
  const session = normalizeAuthSession(response);
  setReservationsAccessToken(session.access_token);

  return session;
};

export const sendUnifiedLoginCode = (email: string) => requestAuthJson("otp", {
  method: "POST", body: JSON.stringify({ email: email.trim(), create_user: true }),
});

export const verifyUnifiedLoginCode = async (email: string, token: string) => {
  const response = await requestAuthJson<SupabaseAuthResponse>("verify", {
    method: "POST", body: JSON.stringify({ email: email.trim(), token: token.trim(), type: "email" }),
  });
  return normalizeAuthSession(response);
};

export const verifyReservationsPassword = async (
  email: string,
  password: string
) => {
  await requestAuthJson<SupabaseAuthResponse>("token?grant_type=password", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
};

export const sendReservationsPasswordReset = async (
  email: string,
  redirectTo: string
) => {
  if (!supabaseUrl || !publishableKey) {
    throw new Error("Supabase is not configured for reservations.");
  }

  const redirectQuery = redirectTo
    ? `?redirect_to=${encodeURIComponent(redirectTo)}`
    : "";

  const response = await fetch(
    `${supabaseUrl}/auth/v1/recover${redirectQuery}`,
    {
      method: "POST",
      headers: {
        apikey: publishableKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ email }),
    }
  );

  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Supabase auth request failed: ${response.status}`);
  }
};

export const updateReservationsPassword = async (
  accessToken: string,
  password: string
) => {
  const user = await requestAuthJson<SupabaseAuthUserResponse>("user", {
    method: "PUT",
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ password }),
  });

  return {
    id: user.id,
    email: user.email,
  };
};

// The layout and active page may both restore the same rotating refresh token.
const pendingRefresh = new Map<string, Promise<ReservationAuthSession>>();
export const refreshReservationsSession = (refreshToken: string) => {
  const existing = pendingRefresh.get(refreshToken);
  if (existing) return existing;
  const pending = requestAuthJson<SupabaseAuthResponse>(
    "token?grant_type=refresh_token",
    {
      method: "POST",
      body: JSON.stringify({ refresh_token: refreshToken }),
    }
  ).then(normalizeAuthSession).finally(() => pendingRefresh.delete(refreshToken));
  pendingRefresh.set(refreshToken, pending);
  return pending;
};

export const signOutReservationsUser = async (accessToken: string) => {
  if (!supabaseUrl || !publishableKey) return;

  await fetch(`${supabaseUrl}/auth/v1/logout?scope=local`, {
    method: "POST",
    headers: {
      apikey: publishableKey,
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
  });
  setReservationsAccessToken("");
};
