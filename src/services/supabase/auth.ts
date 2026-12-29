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

const googleVerifierKey = 'geekd.google.pkce';

export async function beginGoogleLogin() {
  if (!supabaseUrl || !window.crypto.subtle) throw new Error('Google sign-in requires HTTPS or localhost.');
  const verifier = Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2,'0')).join('');
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = btoa(String.fromCharCode(...new Uint8Array(digest))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
  sessionStorage.setItem(googleVerifierKey, verifier);
  const query = new URLSearchParams({provider:'google',redirect_to:window.location.origin+'/loot-tracker/customer',code_challenge:challenge,code_challenge_method:'s256'});
  window.location.assign(supabaseUrl+'/auth/v1/authorize?'+query);
}

export async function finishGoogleLogin(code: string) {
  const verifier = sessionStorage.getItem(googleVerifierKey);
  sessionStorage.removeItem(googleVerifierKey);
  if (!verifier) throw new Error('Start Google sign-in again in this tab.');
  return normalizeAuthSession(await requestAuthJson<SupabaseAuthResponse>('token?grant_type=pkce', {
    method:'POST', body:JSON.stringify({auth_code:code,code_verifier:verifier}),
  }));
}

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
