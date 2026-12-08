// client/src/lib/make-steps.ts — "how far did they get?" on the
// three-card route, counted for /admin/maker (server/make-insights.ts).
//
// A step is a bare count: the step, the occasion, the set it belongs to
// and where the visit came from. No id, no cookie, nothing that follows
// a person between pages. Each step is sent once per page load (a
// re-render or a second tap must not count twice). Fire-and-forget:
// sendBeacon survives the page navigating away mid-send.
import { getFirstTouch } from '@/lib/attribution';

export type MakeStep = 'landed' | 'started' | 'questions' | 'answered' | 'named' | 'popstart' | 'popclose' | 'example' | 'uploadtap' | 'picker' | 'chosen' | 'photo' | 'scene' | 'generate' | 'drawn' | 'picked' | 'buy';

const sent = new Set<string>();

/** OUR OWN CHECKS stay out of the counts all the way through (2026-12-02).
 *  ?_noanalytics=1 used to cover only the page it was on: the server reads
 *  the referer, and the moment the box sent us on to /make the flag was
 *  gone, so a check's drawn, picked and bought steps (and its set) were
 *  counted as a customer's. The flag is now kept for the tab's life. */
const OWN_KEY = 'celebrait:own-check';
export function isOwnCheck(): boolean {
  const here = typeof window !== 'undefined' && /[?&]_noanalytics\b/.test(window.location.search);
  try {
    if (here) window.sessionStorage.setItem(OWN_KEY, '1');
    return window.sessionStorage.getItem(OWN_KEY) === '1';
  } catch { return here; }
}

/** route: 'photo' for the photo route; omitted = the three-card route. */
export function makeStep(step: MakeStep, o: { route?: 'photo'; occasion?: string | null; setId?: string | null; detail?: string | null } = {}): void {
  if (isOwnCheck()) return;
  const key = `${o.route ?? ''}|${step}|${o.setId ?? ''}|${o.detail ?? ''}`;
  if (sent.has(key)) return;
  sent.add(key);
  try {
    const ft = getFirstTouch();
    const body = JSON.stringify({
      step, route: o.route, occasion: o.occasion ?? null, setId: o.setId ?? null, detail: o.detail ?? null,
      source: ft?.utmSource || ft?.referrerHost || null,
    });
    const blob = new Blob([body], { type: 'application/json' });
    if (!navigator.sendBeacon?.('/api/make/step', blob)) {
      void fetch('/api/make/step', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true }).catch(() => {});
    }
  } catch { /* counting is never worth an error */ }
}
