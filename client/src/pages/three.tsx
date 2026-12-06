// client/src/pages/three.tsx — /create, THE THREE-CARD ROUTE REBUILT
// (Aidan 2026-12-05: "build your own version... use absolutely nothing of
// what I did"). One box: tell us about them. One switch: rude. One button.
// Three cards come back, the angles chosen for this person (one of them
// rude, with the switch on), each in its own look. Pick one, add their photo if you like
// (we redraw the picked front with them in it, 2026-12-06), settle the
// inside, send it. Engine: server/routes/three.ts.
//
// Green only where it draws or pays (the house rule); violet for picks
// and links. Card images are data URLs until the save, so a bare <img>
// is fine, but they carry crossOrigin anyway so the guard stays green.

import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { Loader2, Check, Camera } from 'lucide-react';
import { CropDialog } from '@/components/studio/crop-dialog';
import { PhotoConsentLine, PhotoTips, readPhotoConsent, rememberPhotoConsent } from '@/components/photo-consent-tips';
import { likenessNoteForSet, ANALYSIS_GATE_MS, type PhotoSetNote } from '@/lib/photo-likeness';
import { readPhotoFile, cropToDataUrl } from '@/lib/read-photo-file';
import type { CropBounds } from '@shared/models/photos';
import { KeeperHeader } from '@/components/landing/keeper-header';
import { NarrationBeats, freeWritingBeats, freeDrawingBeats } from '@/components/make-narration';
import { CelebrationBackdrop } from '@/pages/hero-scroll-poc';
import { LeadTimeNotice } from '@/components/lead-time-notice';
import { useSeo } from '@/lib/use-seo';
import { makeStep, isOwnCheck } from '@/lib/make-steps';
import { track } from '@/lib/pixel';
import { friendlyError } from '@/lib/friendly-error';
import { rackTokenKey } from '@/pages/buy';
import { cardPrice, shippingPrice, christmasCardOffer, CARD_PRICES_GBP } from '@shared/pricing';
import { CHRISTMAS_LAST_ORDER_LABEL } from '@shared/christmas';
import { formatMoney } from '@shared/market';

/** The model's own one-word label for the card's angle ("Rude" when the switch is on). */
type Tone = string;

interface Concept {
  tone: Tone; front_text: string; inside_text: string; world: string; palette: string; image_prompt: string; inside_prompt: string;
}
interface Set { setId: string; recipient: string; occasion: string; cards: Concept[] }
interface Cell { url?: string; error?: string; busy: boolean }
type Screen = 'brief' | 'wait' | 'pick' | 'photo' | 'inside' | 'done';
/** What the cameo check says about the drawn-in version (server/photos/analyze.ts). */
interface CameoQa { verdict: 'good' | 'check' | 'bad'; issue: string }

/** Every call stays under Cloudflare's 100 s cut on the way to Render. */
async function post(path: string, body: unknown, ms = 95_000): Promise<any> {
  let r: Response;
  try {
    r = await fetch(`/api/three/${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(isOwnCheck() ? { 'X-Own-Check': '1' } : {}) },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(ms),
    });
  } catch (e: any) {
    const timedOut = e?.name === 'TimeoutError' || e?.name === 'AbortError';
    throw new Error(timedOut ? 'That took too long. Give it another go.' : 'Lost the connection. Give it another go.');
  }
  if (!r.ok) {
    const j = await r.json().catch(() => null);
    const err = new Error(j?.message ?? "That didn't work. Give it another go.") as Error & { status?: number };
    err.status = r.status;
    throw err;
  }
  return r.json();
}

/** Three placeholders while the set is drawn — the same shimmering
 *  square the old maker waits behind, one per card so the promise on
 *  the button ("three cards") is visible before any of them lands. */
function WaitTiles() {
  return (
    <div className="mt-8 grid w-full max-w-[420px] grid-cols-3 gap-3" aria-hidden="true">
      {[0, 1, 2].map((i) => (
        <div key={i} className="relative aspect-square overflow-hidden rounded-xl bg-gradient-to-br from-brand-muted via-brand-muted/70 to-brand-muted/90 shadow-[0_8px_30px_-8px_rgba(124,58,237,0.35)] ring-1 ring-brand/15">
          {/* Staggered so the three read as three, not as one wide bar. */}
          <div className="absolute inset-0 animate-shimmer-sweep bg-gradient-to-r from-transparent via-white/60 to-transparent" style={{ animationDelay: `${i * 0.45}s` }} />
        </div>
      ))}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="keeper-serif relative min-h-screen overflow-x-clip">
      <CelebrationBackdrop background="linear-gradient(180deg, #FFFDF9 0%, #FAF8F4 100%)" permanentFade />
      <KeeperHeader />
      <main className="relative mx-auto max-w-6xl px-4 pb-24 pt-36 sm:px-6 sm:pt-40">
        <div className="mx-auto max-w-4xl">{children}</div>
      </main>
    </div>
  );
}

export default function ThreePage() {
  useSeo('/create');
  const [, navigate] = useLocation();
  // THE HAND-OFF (2026-12-06): the Christmas doorway (pages/doorway-b.tsx)
  // is the front door and this page makes the cards. It arrives with the
  // brief in the query and go=1, and starts drawing without showing the
  // box; "Change what you wrote" still opens the box, filled in.
  const [arrived] = useState(() => {
    try {
      const q = new URLSearchParams(window.location.search);
      return { go: q.has('go'), brief: (q.get('brief') ?? '').slice(0, 800), name: (q.get('name') ?? '').slice(0, 40), rude: q.get('rude') === '1', occasion: q.get('occasion')?.trim() || '' };
    } catch { return { go: false, brief: '', name: '', rude: false, occasion: '' }; }
  });
  // A hand-off opens straight onto the wait, not onto the box: the
  // auto-run effect below fires after the first paint, so starting on
  // 'brief' flashed the empty box at every ad visitor for a frame.
  const [screen, setScreen] = useState<Screen>(() => (arrived.go && arrived.brief.trim().length >= 3 ? 'wait' : 'brief'));
  const [brief, setBrief] = useState(arrived.brief);
  const [name, setName] = useState(arrived.name);
  const [rude, setRude] = useState(arrived.rude);
  const occasion = arrived.occasion;
  const [writing, setWriting] = useState(false);
  const [elapsedS, setElapsedS] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [set, setSet] = useState<Set | null>(null);
  const [cells, setCells] = useState<Cell[]>([]);
  const [picked, setPicked] = useState<number | null>(null);
  const [insideText, setInsideText] = useState('');
  const [insideBlank, setInsideBlank] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [insideUrl, setInsideUrl] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ cardId: number; cardToken: string } | null>(null);
  // The photo step. `photoSrc` is the chosen file awaiting its crop,
  // `photo` the crop we draw from, `cameoUrl` the picked front redrawn
  // with them in it, `useCameo` which of the two fronts goes on the card.
  const [photoConsent, setPhotoConsent] = useState<boolean>(readPhotoConsent);
  const [photoSrc, setPhotoSrc] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(null);
  const [photoNote, setPhotoNote] = useState<PhotoSetNote | null>(null);
  const [photoOverride, setPhotoOverride] = useState(false);
  const [cameoBusy, setCameoBusy] = useState(false);
  const [cameoUrl, setCameoUrl] = useState<string | null>(null);
  const [cameoQa, setCameoQa] = useState<CameoQa | null>(null);
  const [useCameo, setUseCameo] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const started = useRef(false);

  // Same reasoning as 'questions' below: the doorway counts a hand-off
  // as landed and the once-per-page-load guard swallows this one, but a
  // /create?go=1 address opened cold still needs its rung — otherwise
  // the funnel can show more people answering than ever landing.
  useEffect(() => { makeStep('landed', { occasion: occasion || null }); }, [occasion]);

  // THE WAIT, NARRATED (2026-12-06). Two acts, same as the old maker:
  // 'writing' while the concepts call is out, 'drawing' once the three
  // fronts exist and can be quoted by name. The beats are built from
  // the one line they actually typed, because that is all this route
  // ever asks for.
  const act: 'writing' | 'drawing' = set ? 'drawing' : 'writing';
  const landed = cells.filter((c) => c.url).length;
  const freeBrief = useMemo(() => ({ text: brief, name: name.trim(), occasion, rude }), [brief, name, occasion, rude]);
  const waitBeats = useMemo(() => (set ? freeDrawingBeats(freeBrief, set.cards) : freeWritingBeats(freeBrief)), [freeBrief, set]);
  // Its own clock: past the promise the narration says so plainly,
  // rather than leaving a spinner to imply everything is fine.
  useEffect(() => {
    if (screen !== 'wait') return;
    const t0 = Date.now();
    setElapsedS(0);
    const t = window.setInterval(() => setElapsedS(Math.round((Date.now() - t0) / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [screen]);

  const renderOne = async (s: Set, i: number) => {
    setCells((cs) => cs.map((c, j) => (j === i ? { busy: true } : c)));
    try {
      const r = await post('render', { setId: s.setId, slot: i + 1, image_prompt: s.cards[i].image_prompt, front_text: s.cards[i].front_text, inside_text: s.cards[i].inside_text, rude: rude && i === 0, name: name.trim() || undefined });
      // Refused by the image model and redrawn from safer words: the card
      // takes the new words, so the inside and the save match the picture.
      if (r.rewritten) setSet((prev) => (prev && prev.setId === s.setId ? { ...prev, cards: prev.cards.map((c, j) => (j === i ? { ...c, ...r.rewritten } : c)) } : prev));
      setCells((cs) => cs.map((c, j) => (j === i ? { url: r.imageUrl, busy: false } : c)));
      return true;
    } catch (e) {
      setCells((cs) => cs.map((c, j) => (j === i ? { error: friendlyError(e, "That one didn't come out."), busy: false } : c)));
      return false;
    }
  };

  const makeThree = async () => {
    if (writing || brief.trim().length < 3) return;
    setError(null);
    setWriting(true);
    setPicked(null);
    setInsideUrl(null);
    setSaved(null);
    // Cleared so the wait starts in its first act with nothing of the
    // last set still on screen ("Three more, same brief" comes here too).
    setSet(null);
    setCells([]);
    clearPhoto();
    setScreen('wait');
    window.scrollTo({ top: 0 });
    // Fired unconditionally, hand-off included. The doorway counts this
    // step too, but the hand-off is a client-side navigation, so
    // make-steps' once-per-page-load guard swallows the second one — and
    // a /create?go=1 address opened cold (a shared link, a check of
    // ours) gets counted instead of silently missing a rung.
    makeStep('questions', { occasion: occasion || null });
    try {
      const s: Set = await post('concepts', { brief: brief.trim(), name: name.trim() || undefined, rude, occasion: occasion || undefined });
      setSet(s);
      setCells(s.cards.map(() => ({ busy: true })));
      setWriting(false);
      // NOTHING IS REVEALED UNTIL ALL THREE ARE IN (Aidan 2026-12-06:
      // "can we use the OG 3 card route... same generation effects").
      // This used to flip to the pick screen the moment the words
      // landed and then fill three empty squares one at a time, which
      // reads as three failures slowly becoming cards. The narration
      // carries the progress instead, and the set arrives whole.
      const results = await Promise.all(s.cards.map((_, i) => renderOne(s, i)));
      if (results.some(Boolean)) {
        makeStep('drawn', { occasion: s.occasion || null, setId: s.setId });
        // Meta's standard "customised a product", the same event and shape
        // the old maker fires (pages/make.tsx), so the two routes stay
        // comparable in Events Manager. This page had NO pixel events at
        // all until 2026-12-06: the Christmas ad was pointed here the same
        // afternoon, so every ad visitor registered a ViewContent on
        // arrival and then nothing until the pay button. Consented
        // visitors only (lib/pixel). It is the warmest audience short of a
        // sale and the only mid-funnel signal an ad can learn from while
        // the pixel still has no purchase history.
        track('CustomizeProduct', { content_name: 'three-card set', content_category: s.occasion || 'everyday' });
      }
      setScreen('pick');
      window.scrollTo({ top: 0 });
    } catch (e) {
      // Only the concepts call lands here (a render keeps its error in
      // its own tile). Back to the box, filled in, with the reason —
      // never leave them on a wait that has nothing left to wait for.
      setWriting(false);
      setScreen('brief');
      setError(friendlyError(e, "That didn't work. Give it another go."));
    }
  };

  const autoRan = useRef(false);
  useEffect(() => {
    if (!arrived.go || autoRan.current || arrived.brief.trim().length < 3) return;
    autoRan.current = true;
    // Once per brief per tab: a refresh or the back button lands on the box,
    // filled in, instead of spending another set. (The address is left
    // alone: taking go=1 off it would route a Christmas arrival straight
    // back to the doorway, see App.tsx.)
    const key = `three:auto:${arrived.occasion}:${arrived.brief}`;
    try { if (sessionStorage.getItem(key)) { setScreen('brief'); return; } sessionStorage.setItem(key, '1'); } catch { /* private mode: just run */ }
    void makeThree();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearPhoto = () => {
    setPhotoSrc(null); setPhoto(null); setPhotoNote(null); setPhotoOverride(false);
    setCameoUrl(null); setCameoQa(null); setUseCameo(false); setCameoBusy(false);
  };

  const pick = (i: number) => {
    if (!set || !cells[i]?.url) return;
    if (picked !== i) clearPhoto();
    setPicked(i);
    setInsideText(set.cards[i].inside_text);
    setInsideBlank(false);
    // detail = the SLOT, not the tone. /admin/maker highlights the
    // chosen card with `picked === String(i + 1)` (pages/admin-maker.tsx),
    // the shape the old maker has always logged, so a tone word here
    // simply never matched and no set on this route showed which of the
    // three won. Nothing is lost by the swap: each card's tone is
    // already on its own row in make_sets.fronts, and the page prints it
    // beside the card either way.
    makeStep('picked', { occasion: set.occasion || null, setId: set.setId, detail: String(i + 1) });
    setScreen('photo');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  /** The front that goes on the card: theirs-in if they chose it. */
  const frontUrl = () => (picked === null ? undefined : (useCameo && cameoUrl) || cells[picked]?.url);

  /** A cropped photo in: the photo route's traffic light on it (held
   *  only for a heavily blurred face; anything else is advice). Fails
   *  OPEN: a check that is down must never strand a customer. */
  const takePhoto = async (cropped: string) => {
    setPhoto(cropped); setPhotoNote(null); setPhotoOverride(false); setCameoUrl(null); setCameoQa(null); setUseCameo(false);
    try {
      const r = await fetch('/api/photos/assess', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imageBase64: cropped }), signal: AbortSignal.timeout(ANALYSIS_GATE_MS),
      });
      const j = r.ok ? await r.json() : null;
      if (j?.likeness) setPhotoNote(likenessNoteForSet([{ likeness: j.likeness }], 'one_person'));
    } catch { /* no verdict, no warning */ }
  };

  const drawThemIn = async () => {
    if (!set || picked === null || !photo || cameoBusy) return;
    const c = set.cards[picked];
    setCameoBusy(true); setError(null); setCameoQa(null);
    try {
      const r = await post('render-photo', { setId: set.setId, slot: picked + 1, image_prompt: c.image_prompt, front_text: c.front_text, photo, who: set.recipient || undefined });
      setCameoUrl(r.imageUrl);
      setUseCameo(true);
      // The likeness check runs behind the reveal; its verdict catches up.
      void (async () => {
        try {
          const q = await fetch('/api/make/cameo-check', { method: 'POST', headers: { 'Content-Type': 'application/json', ...(isOwnCheck() ? { 'X-Own-Check': '1' } : {}) }, body: JSON.stringify({ cardImage: r.imageUrl, cameoPhoto: photo }), signal: AbortSignal.timeout(25_000) });
          const j = q.ok ? await q.json() : null;
          setCameoQa(j?.result ?? null);
        } catch { setCameoQa(null); }
      })();
    } catch (e) {
      setError(friendlyError(e, "That didn't work. Try another photo, or carry on without."));
    } finally {
      setCameoBusy(false);
    }
  };

  const finish = async () => {
    if (!set || picked === null || finishing) return;
    const c = set.cards[picked];
    const front = frontUrl();
    if (!front) return;
    setFinishing(true);
    setError(null);
    try {
      const text = insideBlank ? '' : insideText.trim();
      const ir = await post('render-inside', { setId: set.setId, inside_prompt: c.inside_prompt, world: c.world, palette: c.palette, inside_text: text });
      setInsideUrl(ir.imageUrl);
      const s = await post('cards', { setId: set.setId, frontImageUrl: front, insideImageUrl: ir.imageUrl, brief: brief.trim(), rude, recipient: set.recipient, occasion: set.occasion, card: c, insideText: text, withPhoto: useCameo && !!cameoUrl }, 40_000);
      try { sessionStorage.setItem(rackTokenKey(s.cardId), s.cardToken); } catch { /* private mode */ }
      setSaved({ cardId: s.cardId, cardToken: s.cardToken });
      setScreen('done');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(friendlyError(e, "That didn't work. Give it another go."));
    } finally {
      setFinishing(false);
    }
  };

  const price = `${formatMoney(cardPrice('maker'))} + ${formatMoney(shippingPrice())} postage`;
  // The Christmas price says its own end date wherever it appears. This
  // page states it as a sentence rather than a struck "was": a
  // strikethrough is only an honest comparison while the date it returns
  // on travels with it (DMCC 2024 / CMA), and the maker screens quote the
  // price inside running copy where a struck number would read as noise.
  // Same wording as the photo maker, so the two routes sound alike.
  const xmasPriceNote = christmasCardOffer('maker')
    ? ` That's the Christmas price, back to ${formatMoney(CARD_PRICES_GBP.maker)} after ${CHRISTMAS_LAST_ORDER_LABEL}.`
    : '';

  // ── Screen 1b: the wait ──────────────────────────────────────────
  // One screen for the whole generation, hand-off or not: the three are
  // written, then drawn, then revealed together. The words underneath
  // are the old maker's narration (components/make-narration.tsx) on
  // beats built from their own line.
  if (screen === 'wait') {
    const whose = name.trim() ? `${name.trim()}'s` : 'their';
    return (
      <Shell>
        <div className="mx-auto flex max-w-2xl flex-col items-center pt-2 text-center">
          <h1 className="font-display text-[28px] font-bold leading-[1.05] tracking-[-0.02em] text-keeper-ink sm:text-[36px] [text-wrap:balance]">
            {act === 'writing' ? `Writing ${whose} cards` : `Drawing ${whose} cards`}
          </h1>
          <p className="mt-3 max-w-[440px] text-[13px] leading-relaxed text-keeper-meta">
            {/* Aidan 2026-12-06: "usually takes less than a minute to
                draw all 3". Said as it is, not padded — a promise of
                "a minute or two" makes a 40-second wait feel slow. */}
            Usually under a minute. We write three cards first, then draw all three, then show you the set together.
          </p>
          <WaitTiles />
          <div className="mt-8 w-full">
            {/* 75 s: the promise above is under a minute, and the line
                must come after it has been broken, not before. (The old
                maker promises 30–45 s and flags at 55, same gap.) */}
            <NarrationBeats act={act} beats={waitBeats} landed={landed} elapsedS={elapsedS} slowFrom={75} />
          </div>
        </div>
      </Shell>
    );
  }

  // ── Screen 1: the brief ──────────────────────────────────────────
  if (screen === 'brief') {
    return (
      <Shell>
        <div className="mx-auto max-w-2xl">
          <LeadTimeNotice className="mb-6" occasion={occasion.toLowerCase()} />
          <h1 className="font-display text-[32px] font-bold leading-[1.05] tracking-[-0.02em] text-keeper-ink sm:text-[44px] [text-wrap:balance]">
            Tell us about them.<br />We'll make three cards.
          </h1>
          <p className="mt-3 text-[16px] leading-snug text-keeper-body">
            Three different cards, each made for them. Pick your favourite, add your words, we print it and post it. {price}.{xmasPriceNote}
          </p>

          <label htmlFor="three-brief" className="mt-8 block text-[14px] font-semibold text-keeper-ink">Who is it for, and what are they like?</label>
          <textarea
            id="three-brief"
            value={brief}
            onChange={(e) => { setBrief(e.target.value); if (!started.current && e.target.value.trim()) { started.current = true; makeStep('started', { occasion: occasion || null }); } }}
            placeholder="My dad, 60 next Saturday. Obsessed with his air fryer and Leeds United. Thinks he's a great dancer. Hates being called old."
            rows={5}
            maxLength={800}
            className="mt-2 w-full resize-y rounded-2xl border border-keeper-hair bg-white px-4 py-3.5 text-[16px] leading-relaxed text-keeper-ink placeholder:text-keeper-meta/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
            data-testid="three-brief"
          />
          <p className="mt-1.5 text-[12px] text-keeper-meta">The more real it is, the better the cards. In-jokes welcome.</p>

          {/* Aidan's words, 2026-12-06. The old label asked what to call
              them without saying where it goes; this one says the thing
              worth knowing — a name typed here lands on all three
              fronts. The "optional" tag is gone because the question
              now carries its own no: leave it blank and there isn't one. */}
          <label htmlFor="three-name" className="mt-6 block text-[14px] font-semibold text-keeper-ink">Do you want their name on the front?</label>
          <input
            id="three-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Dad, Sarah, Big Steve"
            maxLength={40}
            className="mt-2 h-12 w-full rounded-full border border-keeper-hair bg-white px-4 text-[16px] text-keeper-ink placeholder:text-keeper-meta/70 focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25"
            data-testid="three-name"
          />

          <button
            type="button"
            role="switch"
            aria-checked={rude}
            onClick={() => setRude((r) => !r)}
            className={`mt-6 flex w-full items-center justify-between gap-4 rounded-2xl border px-4 py-3.5 text-left transition-colors ${rude ? 'border-brand bg-brand-muted' : 'border-keeper-hair bg-white'}`}
            data-testid="three-rude"
          >
            <span>
              <span className="block text-[15px] font-semibold text-keeper-ink">Rude {rude ? 'on' : 'off'}</span>
              <span className="block text-[13px] text-keeper-body">{rude ? 'One of the three will be properly rude. Not for the kids.' : 'Clean cards. Turn this on and one of the three goes properly rude.'}</span>
            </span>
            <span className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${rude ? 'bg-brand' : 'bg-stone-300'}`} aria-hidden="true">
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-transform ${rude ? 'translate-x-5' : 'translate-x-0.5'}`} />
            </span>
          </button>

          {error && <p className="mt-4 text-[14px] text-accent-red-dark" role="alert">{error}</p>}

          <button
            type="button"
            onClick={() => void makeThree()}
            disabled={writing || brief.trim().length < 3}
            className="mt-6 inline-flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-cta px-6 text-[16px] font-semibold text-cta-foreground transition-colors hover:bg-cta-hover disabled:opacity-50"
            data-testid="three-make"
          >
            {writing ? <><Loader2 className="h-5 w-5 animate-spin" /> Reading what you wrote…</> : 'Make my three cards'}
          </button>
          {/* "About two minutes" until 2026-12-06, which contradicted the
              wait screen's "under a minute" two taps later. One claim,
              one number, and it is the drawing being timed. */}
          <p className="mt-3 text-center text-[12px] text-keeper-meta">Free to make. Under a minute. You only pay if you send one.</p>
        </div>
      </Shell>
    );
  }

  // ── Screen 2: the three ──────────────────────────────────────────
  if (screen === 'pick' && set) {
    const anyBusy = cells.some((c) => c.busy);
    return (
      <Shell>
        <div className="text-center">
          <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-keeper-ink sm:text-[36px]">
            {anyBusy ? 'Drawing that one again' : 'Pick one'}
          </h1>
          {/* By the time this screen shows, all three are in: the only
              way back to a busy tile is the per-tile "Try it again". */}
          <p className="mt-2 text-[15px] text-keeper-body">{anyBusy ? 'One moment.' : 'Tap the one you like. You can change the inside next.'}</p>
        </div>
        <div className="mt-8 grid gap-6 sm:grid-cols-3 sm:gap-5">
          {set.cards.map((c, i) => {
            const cell = cells[i] ?? { busy: true };
            return (
              <div key={i} className="flex flex-col items-center">
                <button
                  type="button"
                  onClick={() => pick(i)}
                  disabled={!cell.url}
                  className="group w-full max-w-[360px] overflow-hidden rounded-2xl border border-keeper-hair bg-white shadow-[0_24px_50px_-28px_rgba(33,29,25,0.4)] transition-transform enabled:hover:-translate-y-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 disabled:cursor-default"
                  data-testid={`three-card-${i + 1}`}
                >
                  <div className="relative aspect-square w-full bg-stone-100">
                    {cell.url ? (
                      <img src={cell.url} alt={c.front_text} crossOrigin="anonymous" className="h-full w-full object-cover" />
                    ) : cell.busy ? (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-3 text-keeper-meta">
                        <Loader2 className="h-6 w-6 animate-spin" />
                        <span className="px-6 text-center text-[13px]">{c.front_text}</span>
                      </div>
                    ) : (
                      <div className="flex h-full w-full flex-col items-center justify-center gap-3 px-6 text-center">
                        <span className="text-[14px] text-keeper-body">{cell.error}</span>
                        <span role="button" tabIndex={0} onClick={(e) => { e.stopPropagation(); void renderOne(set, i); }} onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); void renderOne(set, i); } }} className="rounded-full border border-brand/40 bg-white px-4 py-2 text-[14px] font-semibold text-brand-dark hover:border-brand">
                          Try it again
                        </span>
                      </div>
                    )}
                  </div>
                </button>
                {/* The tone label is NOT shown (Aidan 2026-12-06: "not
                    super keen on funny, rude tags etc"). The model still
                    picks an angle per card and still returns it — the
                    pick step logs it, and it is how a set is read back in
                    /admin/maker — but a chip saying "Funny" tells the
                    buyer how to feel about a card they can see perfectly
                    well, and labels the weaker ones as consolation
                    prizes. Three cards, no scoreboard. */}
              </div>
            );
          })}
        </div>
        <div className="mt-10 flex flex-col items-center gap-3 sm:flex-row sm:justify-center">
          <button
            type="button"
            onClick={() => void makeThree()}
            disabled={writing || anyBusy}
            className="inline-flex h-12 items-center justify-center rounded-full border border-brand/40 bg-white px-6 text-[15px] font-semibold text-brand-dark transition-colors hover:border-brand hover:bg-brand-muted/40 disabled:opacity-50"
            data-testid="three-again"
          >
            {writing ? 'Writing three more…' : 'Three more, same brief'}
          </button>
          <button type="button" onClick={() => { setScreen('brief'); window.scrollTo({ top: 0 }); }} className="text-[14px] text-keeper-meta underline underline-offset-4 hover:text-keeper-ink">
            Change what you wrote
          </button>
        </div>
        {error && <p className="mt-4 text-center text-[14px] text-accent-red-dark" role="alert">{error}</p>}
      </Shell>
    );
  }

  // ── Screen 2b: their photo (optional) ────────────────────────────
  if (screen === 'photo' && set && picked !== null) {
    const c = set.cards[picked];
    const who = set.recipient || 'them';
    const held = photoNote?.tone === 'block' && !photoOverride;
    const goOn = () => { setScreen('inside'); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    return (
      <Shell>
        <div className="mx-auto grid max-w-3xl gap-8 sm:grid-cols-[260px_1fr] sm:items-start">
          <div className="mx-auto w-full max-w-[260px]">
            <div className="overflow-hidden rounded-2xl border border-keeper-hair bg-white shadow-[0_24px_50px_-28px_rgba(33,29,25,0.4)]">
              <img src={cells[picked]?.url} alt={c.front_text} crossOrigin="anonymous" className="aspect-square w-full object-cover" />
            </div>
            {photo && (
              <div className="mt-3 flex items-center gap-3">
                <img src={photo} alt="" crossOrigin="anonymous" className="h-14 w-14 rounded-xl border border-keeper-hair object-cover" />
                <button type="button" onClick={() => fileRef.current?.click()} disabled={cameoBusy} className="text-[13px] text-keeper-meta underline underline-offset-4 hover:text-keeper-ink">Choose a different photo</button>
              </div>
            )}
          </div>
          <div>
            {cameoUrl ? (
              <>
                <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-keeper-ink sm:text-[32px]">Which one?</h1>
                <p className="mt-2 text-[15px] text-keeper-body">Tap the front you want on the card.</p>
                <div className="mt-5 grid grid-cols-2 gap-4">
                  {[{ url: cells[picked]?.url, on: !useCameo, label: 'Without the photo', pick: () => setUseCameo(false) }, { url: cameoUrl, on: useCameo, label: `With ${who}`, pick: () => setUseCameo(true) }].map((o) => (
                    <button key={o.label} type="button" onClick={o.pick} className={`overflow-hidden rounded-2xl border-2 bg-white text-left transition-colors ${o.on ? 'border-brand' : 'border-keeper-hair hover:border-brand/50'}`} data-testid={o.on ? 'three-front-on' : 'three-front-off'}>
                      {o.url && <img src={o.url} alt={o.label} crossOrigin="anonymous" className="aspect-square w-full object-cover" />}
                      <span className={`flex items-center gap-1.5 px-3 py-2 text-[13px] font-semibold ${o.on ? 'text-brand-dark' : 'text-keeper-body'}`}>{o.on && <Check className="h-4 w-4" strokeWidth={3} />}{o.label}</span>
                    </button>
                  ))}
                </div>
                {cameoQa && cameoQa.verdict !== 'good' && (
                  <div className="mt-4 rounded-2xl border border-amber-400 bg-amber-50 px-4 py-3" data-testid="three-cameo-note">
                    <p className="text-[14px] font-bold text-keeper-ink">{cameoQa.verdict === 'bad' ? "We're not sure that's quite them." : 'Worth a close look.'}</p>
                    <p className="mt-1 text-[12.5px] leading-snug text-keeper-body">{cameoQa.issue || 'Have a look before you send it.'} You can try another photo, or go without.</p>
                  </div>
                )}
                {error && <p className="mt-4 text-[14px] text-accent-red-dark" role="alert">{error}</p>}
                <div className="mt-6 flex flex-wrap items-center gap-4">
                  <button type="button" onClick={goOn} className="inline-flex h-12 items-center justify-center rounded-full bg-brand-dark px-7 text-[15px] font-semibold text-white transition-colors hover:bg-brand-dark/90" data-testid="three-photo-next">
                    Next, the inside
                  </button>
                  <button type="button" onClick={drawThemIn} disabled={cameoBusy || !photo} className="text-[14px] text-keeper-meta underline underline-offset-4 hover:text-keeper-ink disabled:opacity-50">
                    {cameoBusy ? 'Drawing again…' : 'Draw it again'}
                  </button>
                </div>
              </>
            ) : (
              <>
                <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-keeper-ink sm:text-[32px]">Put {who} in it?</h1>
                {/* HONEST ABOUT THE REDRAW (Aidan 2026-12-06: "should be
                    clear that the design will change slightly but be kept
                    the same, as the photo does alter the design"). This
                    is not a face pasted into the picture they just
                    picked: /api/three/render-photo draws the whole front
                    again from the same scene brief and the same words,
                    with the photo as the reference. Same idea, same
                    style, different picture — and saying "the words stay
                    the same" implied the rest did too. */}
                <p className="mt-2 text-[15px] text-keeper-body">Add a photo and we draw {who} into this card. Same words, same style, same idea — but it's drawn again, so the picture won't be identical. You'll see both and keep the one you like. Optional.</p>
                <PhotoTips mode="cameo" className="mt-4" />
                {!photoConsent && <PhotoConsentLine className="mt-3" onConsent={() => { setPhotoConsent(true); rememberPhotoConsent(); }} />}
                {photoNote && photoNote.tone !== 'good' && (
                  <div className={`mt-4 rounded-2xl border-2 px-4 py-4 ${photoNote.tone === 'block' ? 'border-red-400 bg-red-50' : 'border-amber-400 bg-amber-50'}`} data-testid="three-photo-note">
                    <p className="text-[14px] font-bold text-keeper-ink">{photoNote.headline}</p>
                    <p className="mt-1 text-[12.5px] leading-snug text-keeper-body">{photoNote.detail}</p>
                    {held && (
                      <button type="button" onClick={() => setPhotoOverride(true)} className="mt-2 text-[13px] font-semibold text-keeper-ink underline underline-offset-4">Use it anyway</button>
                    )}
                  </div>
                )}
                {error && <p className="mt-4 text-[14px] text-accent-red-dark" role="alert">{error}</p>}
                <div className="mt-6 flex flex-wrap items-center gap-3">
                  {photo ? (
                    <button type="button" onClick={drawThemIn} disabled={cameoBusy || held} className="inline-flex h-[54px] items-center justify-center gap-2 rounded-full bg-cta px-7 text-[16px] font-semibold text-cta-foreground transition-colors hover:bg-cta-hover disabled:opacity-50" data-testid="three-draw-in">
                      {cameoBusy ? <><Loader2 className="h-5 w-5 animate-spin" /> Drawing {who} in…</> : `Draw ${who} in`}
                    </button>
                  ) : (
                    <button type="button" onClick={() => fileRef.current?.click()} disabled={!photoConsent} className="inline-flex h-12 items-center justify-center gap-2 rounded-full bg-brand-dark px-6 text-[15px] font-semibold text-white transition-colors hover:bg-brand-dark/90 disabled:opacity-40" data-testid="three-add-photo">
                      <Camera className="h-4 w-4" strokeWidth={2} /> Add a photo
                    </button>
                  )}
                  <button type="button" onClick={goOn} disabled={cameoBusy} className="text-[14px] text-keeper-meta underline underline-offset-4 hover:text-keeper-ink disabled:opacity-50" data-testid="three-photo-skip">
                    Skip, keep it as it is
                  </button>
                </div>
                <p className="mt-3 text-[12px] text-keeper-meta">About a minute. Your photo is only used to draw this card.</p>
              </>
            )}
            <input ref={fileRef} type="file" accept="image/*" className="hidden" disabled={!photoConsent} onChange={(e) => { const f = e.target.files?.[0]; if (f) void readPhotoFile(f).then(setPhotoSrc); e.target.value = ''; }} />
            <button type="button" onClick={() => { setScreen('pick'); window.scrollTo({ top: 0 }); }} disabled={cameoBusy} className="mt-5 block text-[14px] text-keeper-meta underline underline-offset-4 hover:text-keeper-ink">
              Back to the three
            </button>
          </div>
        </div>
        <CropDialog src={photoSrc} autoFace={false} onCancel={() => setPhotoSrc(null)}
          onConfirm={(bounds: CropBounds) => { const src = photoSrc; setPhotoSrc(null); if (!src) return; void cropToDataUrl(src, bounds).then(takePhoto).catch(() => setError("That photo wouldn't open. Try another one.")); }} />
      </Shell>
    );
  }

  // ── Screen 3: the inside ─────────────────────────────────────────
  if (screen === 'inside' && set && picked !== null) {
    const c = set.cards[picked];
    return (
      <Shell>
        <div className="mx-auto grid max-w-3xl gap-8 sm:grid-cols-[260px_1fr] sm:items-start">
          <div className="mx-auto w-full max-w-[260px] overflow-hidden rounded-2xl border border-keeper-hair bg-white shadow-[0_24px_50px_-28px_rgba(33,29,25,0.4)]">
            <img src={frontUrl()} alt={c.front_text} crossOrigin="anonymous" className="aspect-square w-full object-cover" />
          </div>
          <div>
            <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-keeper-ink sm:text-[32px]">Now the inside</h1>
            <p className="mt-2 text-[15px] text-keeper-body">We've written something to go with the front. Keep it, change it, or leave the inside blank and write your own by hand.</p>
            <textarea
              value={insideText}
              onChange={(e) => setInsideText(e.target.value)}
              disabled={insideBlank}
              rows={4}
              maxLength={400}
              className="mt-5 w-full resize-y rounded-2xl border border-keeper-hair bg-white px-4 py-3.5 text-[16px] leading-relaxed text-keeper-ink focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/25 disabled:bg-stone-50 disabled:text-keeper-meta"
              data-testid="three-inside"
            />
            <label className="mt-3 flex cursor-pointer items-center gap-3 text-[14px] text-keeper-ink">
              <input type="checkbox" checked={insideBlank} onChange={(e) => setInsideBlank(e.target.checked)} className="h-5 w-5 rounded border-keeper-hair accent-brand" data-testid="three-inside-blank" />
              Leave the inside blank, I'll write it by hand
            </label>
            {error && <p className="mt-4 text-[14px] text-accent-red-dark" role="alert">{error}</p>}
            <button
              type="button"
              onClick={finish}
              disabled={finishing || (!insideBlank && !insideText.trim())}
              className="mt-6 inline-flex h-[54px] w-full items-center justify-center gap-2 rounded-full bg-cta px-6 text-[16px] font-semibold text-cta-foreground transition-colors hover:bg-cta-hover disabled:opacity-50 sm:w-auto sm:min-w-[260px]"
              data-testid="three-finish"
            >
              {finishing ? <><Loader2 className="h-5 w-5 animate-spin" /> Drawing the inside…</> : 'Finish the card'}
            </button>
            <button type="button" onClick={() => { setScreen('photo'); window.scrollTo({ top: 0 }); }} disabled={finishing} className="mt-4 block text-[14px] text-keeper-meta underline underline-offset-4 hover:text-keeper-ink sm:ml-4 sm:mt-0 sm:inline">
              Back
            </button>
          </div>
        </div>
      </Shell>
    );
  }

  // ── Screen 4: done ───────────────────────────────────────────────
  if (screen === 'done' && set && picked !== null && saved) {
    const c = set.cards[picked];
    return (
      <Shell>
        <div className="text-center">
          <h1 className="font-display text-[28px] font-bold leading-tight tracking-[-0.02em] text-keeper-ink sm:text-[36px]">
            {set.recipient ? `${set.recipient}'s card is ready` : 'Your card is ready'}
          </h1>
          <p className="mt-2 text-[15px] text-keeper-body">Printed on thick card and posted anywhere in the UK. {price}.{xmasPriceNote}</p>
        </div>
        <div className="mx-auto mt-8 grid max-w-2xl gap-6 sm:grid-cols-2">
          {[{ src: frontUrl(), label: 'Front' }, { src: insideUrl, label: 'Inside' }].map(({ src, label }) => (
            <div key={label} className="flex flex-col items-center">
              <div className="w-full max-w-[320px] overflow-hidden rounded-2xl border border-keeper-hair bg-white shadow-[0_24px_50px_-28px_rgba(33,29,25,0.4)]">
                {src && <img src={src} alt={`${label} of the card`} crossOrigin="anonymous" className="aspect-square w-full object-cover" />}
              </div>
              <span className="mt-2 text-[12px] font-medium text-keeper-meta">{label}</span>
            </div>
          ))}
        </div>
        <div className="mt-10 flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={() => { makeStep('buy', { occasion: set.occasion || null, setId: set.setId }); navigate(`/buy/${saved.cardId}`); }}
            className="inline-flex h-[54px] w-full max-w-[320px] items-center justify-center gap-2 rounded-full bg-cta px-6 text-[16px] font-semibold text-cta-foreground transition-colors hover:bg-cta-hover"
            data-testid="three-buy"
          >
            <Check className="h-5 w-5" /> Send this card
          </button>
          <button type="button" onClick={() => { setScreen('pick'); window.scrollTo({ top: 0 }); }} className="text-[14px] text-keeper-meta underline underline-offset-4 hover:text-keeper-ink">
            Pick a different one
          </button>
          <p className="mt-2 max-w-md text-center text-[12px] text-keeper-meta">{c.front_text}</p>
        </div>
      </Shell>
    );
  }

  // A state the screens above don't cover (a refresh mid-flow): back to the start.
  return (
    <Shell>
      <div className="text-center">
        <button type="button" onClick={() => setScreen('brief')} className="text-[15px] font-semibold text-brand-dark underline underline-offset-4">Start again</button>
      </div>
    </Shell>
  );
}
