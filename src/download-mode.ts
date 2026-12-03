export interface DownloadMode { readonly cold: boolean; readonly nonce: string | null }
const randomNonce = (): string => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

/** A new run/attempt gets a new nonce; normal mode leaves every URL unchanged. */
export function createDownloadMode(search = typeof location === 'undefined' ? '' : location.search): DownloadMode {
  const cold = new URLSearchParams(search).get('cold') === '1';
  return { cold, nonce: cold ? randomNonce() : null };
}
export function coldResourceUrl(path: string, mode: DownloadMode): string {
  if (!mode.cold) return path;
  const url = new URL(path, 'https://self.invalid');
  url.searchParams.set('_cold', mode.nonce ?? randomNonce());
  return path.startsWith('/') ? `${url.pathname}${url.search}${url.hash}` : url.toString();
}
export function taskDownloadMode(mode: DownloadMode): DownloadMode {
  return mode.cold ? { cold: true, nonce: `${mode.nonce}-${randomNonce()}` } : mode;
}
