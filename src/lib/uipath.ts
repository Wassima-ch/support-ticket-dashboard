import { UiPath } from '@uipath/uipath-typescript/core';
import { Entities } from '@uipath/uipath-typescript/entities';
import { UIPATH_CONFIG, TICKETS_ENTITY_ID } from '../config';

// One SDK instance for the whole app (survives React StrictMode double-mounts).
export const sdk = new UiPath(UIPATH_CONFIG as any);

let inFlight: Promise<void> | null = null;

/** Single-flight: a second initialize() while the redirect is pending makes the SDK throw
 *  "Authorization code missing" and wipe its PKCE verifier, breaking the real callback. */
export function signIn(): Promise<void> {
  if (!inFlight) {
    inFlight = sdk.initialize().finally(() => {
      // On a successful redirect the page unloads; this only runs if we stay on the page.
      setTimeout(() => { inFlight = null; }, 0);
    });
  }
  return inFlight;
}

/** Remove leftovers from an abandoned/failed OAuth attempt so the next sign-in starts clean. */
export function resetOAuthState() {
  try {
    sessionStorage.removeItem('uipath_sdk_code_verifier');
    sessionStorage.removeItem('uipath_sdk_oauth_context');
  } catch { /* ignore */ }
  inFlight = null;
}

/** If the identity server redirected back with ?error=..., return a readable message and clean the URL. */
export function consumeOAuthUrlError(): string {
  const p = new URLSearchParams(window.location.search);
  const err = p.get('error');
  if (!err) return '';
  const msg = `${err}${p.get('error_description') ? ': ' + p.get('error_description') : ''}`;
  window.history.replaceState({}, '', window.location.pathname);
  return msg;
}

export function hasSession(): boolean {
  try {
    const p = new URLSearchParams(window.location.search);
    const hasCallbackParams = ['session_state', 'iss', 'code', 'state', 'error'].some((key) => p.has(key));
    return !!(sdk as any).isAuthenticated?.() || hasCallbackParams;
  } catch {
    return false;
  }
}

export function inCallback(): boolean {
  try {
    return !!(sdk as any).isInOAuthCallback?.();
  } catch {
    return false;
  }
}

export interface LoadedTickets {
  entity: any;
  records: Record<string, any>[];
}

export async function loadTickets(): Promise<LoadedTickets> {
  const entities = new Entities(sdk as any);
  const entity: any = await entities.getById(TICKETS_ENTITY_ID);

  const all: Record<string, any>[] = [];
  let cursor: any = undefined;
  for (let page = 0; page < 100; page++) {
    const res: any = await entity.getRecords({ pageSize: 200, expansionLevel: 1, ...(cursor ? { cursor } : {}) });
    const items: any[] = Array.isArray(res) ? res : res?.items ?? [];
    all.push(...items);
    if (Array.isArray(res) || !res?.hasNextPage || !res?.nextCursor) break;
    cursor = res.nextCursor;
  }
  return { entity, records: all };
}

export async function createTicket(data: Record<string, any>): Promise<void> {
  const entities = new Entities(sdk as any);
  await entities.insertRecord({ id: TICKETS_ENTITY_ID }, data);
}

export async function downloadAttachment(entity: any, recordId: string, fieldName: string): Promise<Blob> {
  return entity.downloadAttachment(recordId, fieldName);
}
