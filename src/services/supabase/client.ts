export const supabaseUrl = import.meta.env.VITE_SUPABASE_URL?.replace(/\/$/, "");

export const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

export let reservationsAccessToken = "";

export const isReservationsConfigured = Boolean(
  supabaseUrl && publishableKey
);

export const setReservationsAccessToken = (accessToken: string) => {
  reservationsAccessToken = accessToken;
};

export const getHeaders = (prefer?: string) => ({
  apikey: publishableKey ?? "",
  Authorization: `Bearer ${reservationsAccessToken || publishableKey || ""}`,
  "Content-Type": "application/json",
  ...(prefer ? { Prefer: prefer } : {}),
});

export const encodeFilter = (value: string) => encodeURIComponent(value);

export const encodeStoragePath = (path: string) =>
  path
    .split("/")
    .map((part) => encodeURIComponent(part))
    .join("/");

export const normalizePhoneNumber = (value: string | null | undefined) =>
  value?.replace(/\D/g, "").slice(0, 10) || null;

export const createStorageObjectPath = (
  prefix: string,
  ownerId: string,
  fileName: string
) => {
  const extension = fileName.includes(".")
    ? fileName.split(".").pop()?.toLowerCase()
    : "";
  const suffix = extension ? `.${extension.replace(/[^a-z0-9]/g, "")}` : "";

  return `${prefix}/${ownerId}/${crypto.randomUUID()}${suffix}`;
};

export async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  if (!supabaseUrl || !publishableKey) {
    throw new Error("Supabase is not configured for reservations.");
  }

  const response = await fetch(`${supabaseUrl}/rest/v1/${path}`, {
    ...init,
    headers: {
      ...getHeaders(init?.headers ? undefined : undefined),
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Supabase request failed: ${response.status}`);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const body = await response.text();

  if (!body) {
    return undefined as T;
  }

  return JSON.parse(body) as T;
}

export async function requestAuthJson<T>(
  path: string,
  init?: RequestInit
): Promise<T> {
  if (!supabaseUrl || !publishableKey) {
    throw new Error("Supabase is not configured for reservations.");
  }

  const response = await fetch(`${supabaseUrl}/auth/v1/${path}`, {
    ...init,
    headers: {
      apikey: publishableKey,
      "Content-Type": "application/json",
      ...init?.headers,
    },
  });

  if (!response.ok) {
    const body = await response.text();
    throw new Error(body || `Supabase auth request failed: ${response.status}`);
  }

  return response.json() as Promise<T>;
}
