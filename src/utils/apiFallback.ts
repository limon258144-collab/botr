const FALLBACK_API_ORIGIN = 'https://botr-wrys.vercel.app';

export function isEmbeddedOrStaticOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  const proto = window.location?.protocol || '';
  return proto === 'file:' || proto === 'blob:' || proto === 'data:' || proto === 'about:';
}

export async function fetchTradeLensApi(
  apiPath: string,
  init: RequestInit
): Promise<Response> {
  const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
  if (isEmbeddedOrStaticOrigin()) {
    return fetch(`${FALLBACK_API_ORIGIN}${cleanPath}`, init);
  }
  try {
    const res = await fetch(cleanPath, init);
    if (res.status === 404 || res.status === 405) {
      return fetch(`${FALLBACK_API_ORIGIN}${cleanPath}`, init);
    }
    return res;
  } catch (err) {
    try {
      return await fetch(`${FALLBACK_API_ORIGIN}${cleanPath}`, init);
    } catch {
      throw err;
    }
  }
}
