const FALLBACK_API_ORIGIN = 'https://botr-wrys.vercel.app';
const DEFAULT_API_TIMEOUT_MS = 10500;

export function isEmbeddedOrStaticOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol || '';
  return proto === 'file:' || proto === 'blob:' || proto === 'data:' || proto === 'about:';
}

function isAlreadyOnFallbackOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location?.origin === FALLBACK_API_ORIGIN;
}

async function fetchWithTimeout(url: string, init: RequestInit): Promise<Response> {
  if (init.signal) {
    return fetch(url, init);
  }
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? window.setTimeout(() => ctrl.abort(), DEFAULT_API_TIMEOUT_MS) : null;
  try {
    return await fetch(url, {
      ...init,
      signal: ctrl ? ctrl.signal : undefined
    });
  } finally {
    if (timer !== null) {
      window.clearTimeout(timer);
    }
  }
}

export async function fetchTradeLensApi(
  apiPath: string,
  init: RequestInit
): Promise<Response> {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  if (isEmbeddedOrStaticOrigin()) {
    return fetchWithTimeout(`${FALLBACK_API_ORIGIN}${cleanPath}`, init);
  }
  try {
    const res = await fetchWithTimeout(cleanPath, init);
    if (
      !isAlreadyOnFallbackOrigin() &&
      (res.status === 404 || res.status === 405 || res.status === 502 || res.status === 503 || res.status === 504)
    ) {
      return fetchWithTimeout(`${FALLBACK_API_ORIGIN}${cleanPath}`, init);
    }
    return res;
  } catch (err) {
    if (isAlreadyOnFallbackOrigin()) {
      throw err;
    }
    try {
      return await fetchWithTimeout(`${FALLBACK_API_ORIGIN}${cleanPath}`, init);
    } catch {
      throw err;
    }
  }
}
