/**
 * Resolves the Laravel API base URL dynamically from the current page hostname
 * so desktop (localhost / 127.0.0.1) and mobile devices on LAN (e.g. 192.168.x.x)
 * both reach the backend API on port 8000 without hardcoded IPs.
 */
export function resolveApiBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.hostname) {
    const protocol = window.location.protocol === 'https:' ? 'https:' : 'http:';
    return `${protocol}//${window.location.hostname}:8000/api`;
  }
  return 'http://127.0.0.1:8000/api';
}
