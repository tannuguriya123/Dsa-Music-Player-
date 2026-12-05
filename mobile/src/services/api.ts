import axios, { type AxiosRequestConfig } from 'axios';
import Constants from 'expo-constants';
import { keyValueStorage } from './keyValueStorage';

const configuredApiUrl =
  process.env.EXPO_PUBLIC_API_URL || Constants.expoConfig?.extra?.apiUrl;
const API_URL =
  typeof configuredApiUrl === 'string'
    ? configuredApiUrl.replace(/\/+$/, '')
    : 'https://dsa-music-player.onrender.com';
const configuredLocalApiUrl = process.env.EXPO_PUBLIC_LOCAL_API_URL;
const expoHost = Constants.expoConfig?.hostUri
  ? new URL(`http://${Constants.expoConfig.hostUri}`).hostname
  : undefined;
const LOCAL_API_URL = (
  configuredLocalApiUrl ||
  (expoHost ? `http://${expoHost}:5000` : '')
).replace(/\/+$/, '');
const ACCESS_TOKEN_KEY = 'dsa_access_token';
const REFRESH_TOKEN_KEY = 'dsa_refresh_token';

export type AuthSession = {
  accessToken: string;
  refreshToken: string;
};

type ApiErrorResponse = {
  error?: string;
  message?: string;
};

let refreshInFlight: Promise<AuthSession | null> | null = null;
let apiUrlPromise: Promise<string> | null = null;
let selectedApiUrl = API_URL;
const http = axios.create({ timeout: 20_000 });

export class SessionExpiredError extends Error {
  constructor() {
    super('Your session expired. Please sign in again.');
    this.name = 'SessionExpiredError';
  }
}

async function getApiUrl(): Promise<string> {
  if (!apiUrlPromise) {
    apiUrlPromise = (async () => {
      if (LOCAL_API_URL && LOCAL_API_URL !== API_URL) {
        try {
          await http.get(`${LOCAL_API_URL}/health`, { timeout: 1_500 });
          selectedApiUrl = LOCAL_API_URL;
          return LOCAL_API_URL;
        } catch (error) {
          if (!axios.isAxiosError(error)) throw error;
        }
      }
      selectedApiUrl = API_URL;
      return API_URL;
    })();
  }
  return apiUrlPromise;
}

export function resolveApiUrl(path: string): string {
  if (/^https?:\/\//i.test(path)) return path;
  return `${selectedApiUrl}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function saveAuthSession(session: AuthSession): Promise<void> {
  await Promise.all([
    keyValueStorage.setItem(ACCESS_TOKEN_KEY, session.accessToken),
    keyValueStorage.setItem(REFRESH_TOKEN_KEY, session.refreshToken),
  ]);
}

export async function clearAuthSession(): Promise<void> {
  await Promise.all([
    keyValueStorage.removeItem(ACCESS_TOKEN_KEY),
    keyValueStorage.removeItem(REFRESH_TOKEN_KEY),
  ]);
}

export async function restoreAuthSession(): Promise<AuthSession | null> {
  const [accessToken, refreshToken] = await Promise.all([
    keyValueStorage.getItem(ACCESS_TOKEN_KEY),
    keyValueStorage.getItem(REFRESH_TOKEN_KEY),
  ]);
  if (!accessToken || !refreshToken) return null;
  return { accessToken, refreshToken };
}

export async function authenticate(
  path: '/api/auth/login' | '/api/auth/register' | '/api/auth/google',
  body: Record<string, string>
): Promise<AuthSession> {
  try {
    const { data } = await http.post<AuthSession & ApiErrorResponse>(
      `${await getApiUrl()}${path}`,
      body
    );
    if (!data.accessToken || !data.refreshToken) {
      throw new Error('The server returned an incomplete authentication session.');
    }
    await saveAuthSession(data);
    return data;
  } catch (error) {
    throw toApiError(error, 'Authentication failed.');
  }
}

async function refreshSession(refreshToken: string): Promise<AuthSession | null> {
  try {
    const { data } = await http.post<AuthSession & ApiErrorResponse>(
      `${await getApiUrl()}/api/auth/refresh`,
      { refreshToken }
    );
    if (!data.accessToken || !data.refreshToken) {
      throw new Error('The server returned an incomplete refreshed session.');
    }
    await saveAuthSession(data);
    return data;
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      await clearAuthSession();
      return null;
    }
    throw toApiError(error, 'Could not refresh the session.');
  }
}

async function getRefreshedSession(refreshToken: string): Promise<AuthSession | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshSession(refreshToken).finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

export async function apiRequest<T>(
  path: string,
  options: AxiosRequestConfig = {}
): Promise<T> {
  const apiUrl = await getApiUrl();
  let session = await restoreAuthSession();
  if (!session) throw new SessionExpiredError();

  const performRequest = (accessToken: string) =>
    http.request<T>({
      ...options,
      url: `${apiUrl}${path}`,
      headers: {
        ...options.headers,
        Authorization: `Bearer ${accessToken}`,
      },
    });

  let response;
  try {
    response = await performRequest(session.accessToken);
  } catch (error) {
    if (!axios.isAxiosError(error) || error.response?.status !== 401) {
      throw toApiError(error, 'The request could not be completed.');
    }
    session = await getRefreshedSession(session.refreshToken);
    if (!session) throw new SessionExpiredError();
    try {
      response = await performRequest(session.accessToken);
    } catch (retryError) {
      if (axios.isAxiosError(retryError) && retryError.response?.status === 401) {
        await clearAuthSession();
        throw new SessionExpiredError();
      }
      throw toApiError(retryError, 'The request could not be completed.');
    }
  }

  return response.data;
}

function toApiError(error: unknown, fallback: string): Error {
  if (axios.isAxiosError<ApiErrorResponse>(error)) {
    const data = error.response?.data;
    if (data?.error || data?.message) {
      return new Error(data.error || data.message);
    }
    if (!error.response) {
      return new Error(`Could not connect to the music API at ${selectedApiUrl}.`);
    }
  }
  if (error instanceof Error) return error;
  return new Error(fallback);
}
