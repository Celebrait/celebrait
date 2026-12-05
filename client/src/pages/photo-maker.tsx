// client/src/pages/photo-maker.tsx — THE PUBLIC PHOTO MAKER (/photo/make)
//
// Aidan, 2026-09-04: "open up the photo route to the front end but make
// them sign up before generation".
//
// The studio's own step components (recipient → photo → scene → front
// text) run here signed out, on local state (useLocalCardMaker) with
// the guest photo store behind the photo step. The fifth step is the
// gate: a summary of the card and ONE button — "Sign up to generate"
// when signed out, "Generate" when signed in. After sign-in the page
// comes back with ?claim=1 and TRANSFERS the card into the studio:
// create the draft, upload the held photos, patch the state onto the
// draft, fire the front generation, and land on the studio maker at the
// Review step with the reveal already under way.
//
// Landing chrome (this is still the shop floor), studio panel inside.
// (The 'free account needed to generate' line was dropped 2026-09-10.)

import { occasionLabelMid } from '@/lib/occasion-label';
import { makeStep } from '@/lib/make-steps';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { christmasPhase, CHRISTMAS_LAST_ORDER_LABEL } from '@shared/christmas';
import { friendlyError } from '@/lib/friendly-error';
import { Link, useLocation, useSearch } from 'wouter';
import { ChevronLeft, ChevronRight, Loader2, Sparkles } from 'lucide-react';
import { LeadTimeNotice } from '@/components/lead-time-notice';
import { PhotoOffer, PhotoOfferSlim, PhotoArrival, PhotoExample } from '@/components/photo-offer';
import { Stepper } from '@/components/studio/stepper';
import { Button } from '@/components/ui/button';
import { toast } from '@/hooks/use-toast';
import { apiRequest } from '@/lib/queryClient';
import { useAuth } from '@/hooks/use-auth';
import { useQueryClient } from '@tanstack/react-query';
import { useBetaMode, openBetaSession, betaEvent } from '@/hooks/use-beta';
import { useAuthModal } from '@/components/auth/auth-modal';
import { useSeo } from '@/lib/use-seo';
import { KeeperHeader } from '@/components/landing/keeper-header';
import { CelebrationBackdrop } from '@/pages/hero-scroll-poc';
import { RecipientStep, isRecipientStepReady } from '@/components/studio/steps/recipient-step';
import { PhotoStep, isPhotoStepReady } from '@/components/studio/steps/photo-step';
import { SceneStep, isSceneStepReady } from '@/components/studio/steps/scene-step';
import { FrontStep, isFrontStepReady } from '@/components/studio/steps/front-step';
import { getOccasionLabel } from '@/components/studio/scene-presets';
import { useLocalCardMaker } from '@/hooks/use-local-card-maker';
import { GuestPhotoContext, useGuestPhotos, getGuestPhotoBlobs, clearGuestPhotos, discardGuestSession, photoThumbSrc } from '@/lib/guest-photos';
import { CARD_MAKER_STEPS, type CardDraftState } from '@shared/schema';
import { cardPrice, shippingPrice, DRAW_TIME, christmasPhotoOffer, CARD_PRICES_GBP } from '@shared/pricing';
import { useFirstCardOnUs } from '@/hooks/use-first-card-offer';
import { formatMoney } from '@shared/market';


/** The public walk: the studio's first four steps, then the gate. */
const PUBLIC_STEPS = [
  { id: 'recipient', label: 'Who' },
  { id: 'photo', label: 'Photo' },
  { id: 'scene', label: 'Scene' },
  { id: 'front', label: 'Front text' },
  { id: 'generate', label: 'Generate', locked: true },
] as const;
const GATE = PUBLIC_STEPS.length - 1;
/** The order the steps are SHOWN in, as indices into PUBLIC_STEPS.
 *  Christmas ad arrivals get the upload first (Aidan 2026-12-03: "direct
 *  people to the photo upload page on arrival"): the photo is the product,
 *  so the first screen shows what this is instead of asking for a name.
 *  The name comes second; the gate stays last in both orders. */
const NAME_FIRST = [0, 1, 2, 3, 4] as const;
const PHOTO_FIRST = [1, 0, 2, 3, 4] as const;
/** Set when "Sign up to generate" is pressed; the transfer fires once signed in. */
const PENDING_KEY = 'celebrait:photo-maker:pending';

function headline(step: number, state: CardDraftState): string {
  const name = state.recipient?.name?.trim();
  const occ = state.recipient?.occasion?.trim();
  const noun = occ && occ !== 'other' ? `${occasionLabelMid(occ)} card` : 'card';
  const owned = name ? `${name}'s ${noun}` : `the ${noun}`;
  switch (PUBLIC_STEPS[step]?.id) {
    case 'recipient': return "Who's this card for?";
    case 'photo': return 'Upload Photo(s)';
    case 'scene': return `Let's set the scene for ${owned}`;
    case 'front': return `What should it say on the front of ${owned}?`;
    default: return name ? `${name}'s card, ready to draw` : 'Ready to draw';
  }
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="keeper-serif relative min-h-screen overflow-x-clip">
      <CelebrationBackdrop background="linear-gradient(180deg, #FFFDF9 0%, #FAF8F4 100%)" permanentFade />
      <KeeperHeader />
      <main className="relative mx-auto max-w-6xl px-4 pb-20 pt-32 sm:px-6">
        <div className="mx-auto max-w-3xl">{children}</div>
      </main>
    </div>
  );
}

export default function PhotoMakerPage() {
  useSeo('/photo/make');
  useEffect(() => { const m = document.createElement('meta'); m.name = 'robots'; m.content = 'noindex'; document.head.appendChild(m); return () => { m.remove(); }; }, []);
  const [, navigate] = useLocation();
  // wouter's location is the PATHNAME only; the sign-in return lands on
  // the same path with ?claim=1, so the query has to be watched itself.
  const search = useSearch();
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const { openAuth, authOpen } = useAuthModal();
  // Beta testers never see a sign-up: Generate opens a throwaway studio.
  const betaMode = useBetaMode();
  const qc = useQueryClient();
  useEffect(() => { if (betaMode) betaEvent('builder', { route: 'photo' }); }, [betaMode]);

  // Reminder / gate deep-links seed the recipient, as /studio/new-card does.
  // NO OCCASION QUESTION on the photo route (Aidan 2026-12-05: "it does
  // not alter anything apart from comms"). A link that names one (the
  // Christmas ad, a reminder) keeps it; everyone else is a 'greetings'
  // card. It only labels the card now: the front is blank unless they
  // write words (deriveDefaultFrontText returns '').
  const seed = useMemo(() => {
    const qp = new URLSearchParams(window.location.search);
    const name = qp.get('recipient')?.trim();
    const occasion = qp.get('occasion')?.trim() || 'greetings';
    return { recipient: { name: name ?? '', occasion } };
  }, []);
  // CHRISTMAS ARRIVALS (Aidan 2026-12-02, with the photo ad now opening
  // here instead of on /photo): Christmas is already chosen, so the first
  // screen hides the ten occasion tiles (it is a name and Continue, as the
  // three-card questions hide the occasion), and the strip above every
  // step carries the last order date the landing page used to show.
  // Read once on arrival, like the seed.
  const [xmasArrival] = useState(() => seed?.recipient?.occasion === 'christmas' && christmasPhase() === 'open');
  // /admin/maker "Landed" for people who arrive HERE directly (Aidan
  // 2026-12-03: the photo ad now links straight to /photo/make, not via
  // /photo). makeStep dedupes per page load, so someone who came through
  // /photo (where landing-keeper and the ad redirect already counted them)
  // isn't counted twice.
  useEffect(() => { makeStep('landed', { route: 'photo', occasion: seed?.recipient?.occasion?.trim().toLowerCase() || null }); }, [seed]);
  const m = useLocalCardMaker(PUBLIC_STEPS.length, seed as Partial<CardDraftState> | undefined);
  const { state, update, setStep, goNext, goBack, currentStep, furthest } = m;
  // The occasion is never asked here, so a draft without one (restored
  // from before 2026-12-05, or a fresh one after a reset) gets 'greetings'
  // rather than a name screen that can never be ready.
  useEffect(() => {
    if (!state.recipient?.occasion?.trim()) update({ recipient: { name: state.recipient?.name ?? '', ...state.recipient, occasion: 'greetings' } });
  }, [state.recipient, update]);
  const order = xmasArrival ? PHOTO_FIRST : NAME_FIRST;
  // Which step is on screen (an index into PUBLIC_STEPS), as opposed to
  // currentStep, which is the position in the walk.
  const sid: number = order[currentStep] ?? currentStep;
  const photos = useGuestPhotos();

  const ready = (i: number) =>
    i === 0 ? isRecipientStepReady(state)
    : i === 1 ? isPhotoStepReady(state, photos)
    : i === 2 ? isSceneStepReady(state)
    : i === 3 ? isFrontStepReady(state)
    : true;
  const allReady = [0, 1, 2, 3].every(ready);

  // Fail-open backstop for the photo gate (mirrors card-maker.tsx).
  const [, tick] = useState(0);
  const photoCount = state.photos?.photoIds?.length ?? 0;
  useEffect(() => {
    if (sid === 1 && photoCount > 0) {
      const t = setTimeout(() => tick((x) => x + 1), 31_000);
      return () => clearTimeout(t);
    }
  }, [sid, photoCount]);

  // ── The transfer: guest card → studio draft → generating ───────────
  const [transfer, setTransfer] = useState<string | null>(null);
  const [transferError, setTransferError] = useState<string | null>(null);
  const transferring = useRef(false);
  // Retry-safe: a draft made on a failed attempt is reused, and photos
  // that already went up aren't uploaded twice (no orphan drafts, no
  // duplicate library rows).
  const draftIdRef = useRef<number | null>(null);
  const uploadedRef = useRef(new Map<number, number>());
  const runTransfer = async () => {
    if (transferring.current) return;
    transferring.current = true;
    setTransferError(null);
    const st = m.stateRef.current;
    try {
      setTransfer('Getting your card ready…');
      let id = draftIdRef.current;
      if (id == null) {
        const created = await apiRequest('POST', '/api/studio/drafts', {
          recipientName: st.recipient?.name?.trim() || undefined,
          occasion: st.recipient?.occasion?.trim() || undefined,
        });
        id = ((await created.json()) as { id: number }).id;
        draftIdRef.current = id;
      }

      setTransfer('Saving your photo…');
      const blobs = await getGuestPhotoBlobs();
      const idMap = uploadedRef.current;
      for (const gid of st.photos?.photoIds ?? []) {
        if (idMap.has(gid)) continue;
        const b = blobs.get(gid);
        if (!b) continue;
        const r = await apiRequest('POST', '/api/photos/upload', b);
        const p = (await r.json()) as { id: number };
        idMap.set(gid, p.id);
      }
      const photoIds = (st.photos?.photoIds ?? []).map((g) => idMap.get(g)).filter((x): x is number => typeof x === 'number');
      if (photoIds.length === 0) throw new Error("Your photo didn't make it across. Please add it again.");

      const reviewIdx = CARD_MAKER_STEPS.findIndex((s) => s.id === 'review');
      const next: CardDraftState = {
        ...st,
        step: reviewIdx,
        photos: { ...(st.photos ?? { mode: 'one_person', photoIds: [] }), photoIds },
      };
      await apiRequest('PATCH', `/api/studio/drafts/${id}`, { state: next });

      setTransfer('Starting the drawing…');
      try {
        await apiRequest('POST', `/api/studio/drafts/${id}/generate`, { mode: 'front' });
      } catch (err: any) {
        // Daily limit or a hiccup: land in the studio anyway — the Review
        // step carries its own Generate button and the clear message.
        console.warn('[PHOTO_MAKER] generate after transfer failed:', err);
        if (typeof err?.limit === 'number') {
          toast({ title: "You've reached today's limit", description: `You've made ${err.used} cards today (${err.limit} max). Your card is saved in your studio.`, variant: 'destructive' });
        }
      }
      await clearGuestPhotos();
      m.reset();
      navigate(`/studio/card/${id}/edit`);
    } catch (err: any) {
      transferring.current = false;
      setTransfer(null);
      setTransferError(friendlyError(err, "Couldn't bring your card into the studio."));
    }
  };

  // Back from sign-in → transfer once we know we're in. Two signals:
  // ?claim=1 (the auth form's redirect, incl. Google's full-page
  // return) or the pending flag set at "Sign up to generate" — the
  // latter only once the auth dialog has closed, so the welcome step
  // (first name, consent) isn't cut short.
  useEffect(() => {
    const claim = new URLSearchParams(search).get('claim');
    const pending = (() => { try { return sessionStorage.getItem(PENDING_KEY) === '1'; } catch { return false; } })();
    if (authLoading) return;
    if (!claim && !(pending && !authOpen)) return;
    if (!isAuthenticated) { if (claim) openAuth('/photo/make?claim=1'); return; }
    try { sessionStorage.removeItem(PENDING_KEY); } catch { /* ignore */ }
    if (!allReady) { window.history.replaceState(null, '', '/photo/make'); return; }
    void runTransfer();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, isAuthenticated, search, authOpen]);

  const isGate = currentStep === GATE;
  const canAdvance = ready(sid);

  if (transfer) {
    return (
      <Shell>
        <div className="mx-auto max-w-md py-24 text-center">
          <Loader2 className="mx-auto mb-5 h-8 w-8 animate-spin text-brand" />
          <p className="font-display text-xl font-bold text-keeper-ink">{transfer}</p>
          <p className="mt-1.5 text-sm text-keeper-meta">A few seconds, then your card starts drawing.</p>
        </div>
      </Shell>
    );
  }

  return (
    <GuestPhotoContext.Provider value>
      <Shell>
        <div className="mb-3 flex justify-end">
          {/* Leaving = nothing of theirs stays in this browser. */}
          <Link href={betaMode ? '/beta' : '/photo'} onClick={() => { void discardGuestSession(); m.reset(); }} className="text-xs text-keeper-meta underline underline-offset-2 hover:text-keeper-body">Close</Link>
        </div>
        <div className="mb-6 sm:mb-8">
          <Stepper
            steps={order.map((k, index) => { const s = PUBLIC_STEPS[k]; return { id: s.id, label: s.label, index, locked: 'locked' in s && s.locked }; })}
            currentStep={currentStep}
            furthestStep={furthest}
            onStepClick={setStep}
          />
        </div>

        <div className="min-h-[380px] rounded-2xl border border-keeper-hair bg-white p-6 sm:p-10">
          {/* The lead-time notice lives INSIDE the question container
              (Aidan 2026-09-10) — one-off prints, allow a week — so it's
              read with the question, not as page chrome. */}
          {/* CHRISTMAS AD ARRIVALS (Aidan 2026-12-03: "remove this from the
              flow, point out further along the journey"): the upload screen
              is just the upload, since the arrival pop-up has already said
              the date and the price. The order-by note and the price line
              come back on the next screen (the name, which has room), and
              the note stays for every step after. */}
          {!(xmasArrival && currentStep === 0) && (
            <LeadTimeNotice className="mb-5 sm:mb-6" link={!betaMode} occasion={state.recipient?.occasion?.trim().toLowerCase()} />
          )}
          {!betaMode && (xmasArrival
            ? currentStep === 1 && <PhotoOfferSlim className="-mt-2 mb-5 sm:-mt-3 sm:mb-6" />
            : currentStep === 0 && <PhotoOffer className="-mt-2 mb-5 sm:-mt-3 sm:mb-6" />)}
          <PhotoArrival enabled={xmasArrival && currentStep === 0 && !betaMode} />
          <h1 className="mx-auto mb-5 max-w-2xl font-display text-xl font-bold tracking-[-0.015em] text-keeper-ink sm:mb-6 sm:text-2xl">
            {headline(sid, state)}
          </h1>
          {xmasArrival && currentStep === 0 && !betaMode && <PhotoExample className="-mt-3 mb-5 sm:-mt-4 sm:mb-6" />}

          {sid === 0 && (
            <RecipientStep
              state={state}
              onChange={update}
              occasionFixed
              // Read through the ref at fire time: the step calls this
              // in the same tick as onChange, before the closure's
              // `state` has caught up (card-maker.tsx does the same).
              onAdvance={() => setTimeout(() => { if (isRecipientStepReady(m.stateRef.current)) goNext(); }, 250)}
            />
          )}
          {sid === 1 && <PhotoStep state={state} onChange={update} />}
          {sid === 2 && <SceneStep state={state} onChange={update} guest />}
          {sid === 3 && <FrontStep state={state} onChange={update} />}
          {isGate && (
            <GateStep
              state={state}
              photos={photos.filter((p) => (state.photos?.photoIds ?? []).includes(p.id))}
              allReady={allReady}
              authed={!authLoading && isAuthenticated}
              beta={betaMode}
              error={transferError}
              onEdit={setStep}
              onSignUp={() => { try { sessionStorage.setItem(PENDING_KEY, '1'); } catch { /* ignore */ } openAuth('/photo/make?claim=1'); }}
              onGenerate={() => { makeStep('generate', { route: 'photo', occasion: state.recipient?.occasion ?? null }); void runTransfer(); }}
              onBetaGenerate={async () => {
                // Show the wait screen at once — minting the studio takes a
                // beat and a dead button reads as a glitch (Aidan 2026-11-05).
                // Signed out and not a tester: a guest account, no sign-up
                // (Aidan 2026-11-27, server/routes/guest-session.ts).
                makeStep('generate', { route: 'photo', occasion: state.recipient?.occasion ?? null });
                setTransferError(null);
                setTransfer('Starting your card…');
                try {
                  if (betaMode) await openBetaSession(qc);
                  else {
                    await apiRequest('POST', '/api/guest/session', {});
                    await qc.invalidateQueries({ queryKey: ['/api/auth/user'] });
                  }
                } catch (err: any) { setTransfer(null); setTransferError(friendlyError(err, "Couldn't start your card. Try again.")); return; }
                void runTransfer();
              }}
            />
          )}
        </div>

        {!isGate && (
          <div className="mt-6 flex items-center justify-between">
            <Button variant="ghost" onClick={goBack} disabled={currentStep === 0} className="text-keeper-body">
              <ChevronLeft className="mr-1 h-4 w-4" /> Back
            </Button>
            <Button onClick={() => {
              // /admin/maker, photo route: leaving the name, photo and scene steps.
              const occ = state.recipient?.occasion ?? null;
              if (sid === 0) makeStep('named', { route: 'photo', occasion: occ });
              if (sid === 1) makeStep('photo', { route: 'photo', occasion: occ });
              if (sid === 2) makeStep('scene', { route: 'photo', occasion: occ });
              goNext();
            }} disabled={!canAdvance} className="bg-go text-go-foreground hover:bg-go-hover disabled:opacity-50">
              Next <ChevronRight className="ml-1 h-4 w-4" />
            </Button>
          </div>
        )}
        {isGate && (
          <div className="mt-6 flex items-center justify-start">
            <Button variant="ghost" onClick={goBack} className="text-keeper-body">
              <ChevronLeft className="mr-1 h-4 w-4" /> Back
            </Button>
          </div>
        )}
      </Shell>
    </GuestPhotoContext.Provider>
  );
}

/** The gate: the card as a brief, then one button. */
function GateStep({ state, photos, allReady, authed, beta, error, onEdit, onSignUp, onGenerate, onBetaGenerate }: {
  state: CardDraftState;
  photos: Array<{ id: number; thumbnailPath: string; label: string | null }>;
  allReady: boolean;
  authed: boolean;
  beta: boolean;
  error: string | null;
  onEdit: (i: number) => void;
  onSignUp: () => void;
  onGenerate: () => void;
  onBetaGenerate: () => void;
}) {
  // The launch offer, said at the moment they're asked to sign up
  // (Aidan 2026-11-11): this box told someone from a "first card's on
  // us" ad that printing costs the full price, with no postage either.
  // Hook first, above everything (see the hooks-before-returns rule).
  const onUs = useFirstCardOnUs();
  // Signed out: no account to make (beta testers since 2026-11-05,
  // everyone since 2026-11-27). Generate mints a guest account.
  const betaGuest = !authed;
  const occ = state.recipient?.occasion?.trim();
  const rows: Array<[string, ReactNode, number]> = [
    ['For', `${state.recipient?.name?.trim() || '–'}${occ ? ` · ${getOccasionLabel(occ)}` : ''}`, 0],
    ['Photo', photos.length ? (
      <span className="flex gap-2">{photos.map((p, i) => <img key={p.id} src={photoThumbSrc(p)} alt={p.label ?? `Photo ${i + 1}`} className="h-14 w-14 rounded-lg object-cover" />)}</span>
    ) : '–', 1],
    ['Scene', state.scene?.description?.trim() || '–', 2],
    // No text = no words: there is no made-up default any more.
    ['Front', state.front?.text?.trim() && state.front?.mode !== 'none' ? state.front.text.trim() : 'No words on the front', 3],
  ];
  return (
    <div className="mx-auto max-w-2xl">
      <dl className="divide-y divide-keeper-hair rounded-xl border border-keeper-hair bg-keeper-paper/60">
        {rows.map(([k, v, i]) => (
          <div key={k} className="grid grid-cols-[4.5rem_1fr_auto] items-start gap-x-3 px-4 py-3">
            <dt className="pt-[2px] text-[11px] font-semibold uppercase tracking-[0.12em] text-keeper-meta">{k}</dt>
            <dd className="min-w-0 text-[14.5px] leading-relaxed text-keeper-body">{v}</dd>
            <button type="button" onClick={() => onEdit(i)} className="text-[12px] font-medium text-keeper-gold underline-offset-2 hover:underline">Edit</button>
          </div>
        ))}
      </dl>

      <div className="mt-6 rounded-xl border-2 border-brand bg-brand-muted p-5 sm:p-6">
        <p className="font-display text-lg font-bold text-keeper-ink">
          {authed || betaGuest ? 'Ready when you are.' : 'One free account, then we draw.'}
        </p>
        <p className="mt-1 text-[14px] leading-relaxed text-keeper-body">
          {betaGuest && beta
            ? 'This is the beta, so there’s no account to make and nothing to pay. We open a studio for you and draw the card there, a few minutes on our bigger image model.'
            : betaGuest
              ? `No account needed. We draw the front first, about ${DRAW_TIME.oneSide}, then you write the inside.`
            : authed
              ? `Your card is saved to your studio and drawn there: the front first, about ${DRAW_TIME.oneSide}, then the inside.`
              : 'Sign up in ten seconds. Your photo, scene and words come with you; the card is drawn in your studio and saved there.'}
          {!(betaGuest && beta) && <> Making it is free, and there’s nothing to pay until you print.</>}
        </p>
        {/* What printing costs, offer first when it's on. Conditions sit
            in the same breath as "on us" (three dates, postage). */}
        {!(betaGuest && beta) && (
          <p className="mt-2 text-[14px] leading-relaxed text-keeper-body" data-testid="gate-price-line">
            {/* The offer needs dates on an account; a guest can't hold it. */}
            {onUs && authed ? (
              <>
                <b className="text-keeper-ink">Your first photo card’s on us</b> when you save three dates that matter. You just pay{' '}
                {formatMoney(shippingPrice())} postage. After that, cards are {formatMoney(cardPrice('photo'))} plus postage.
              </>
            ) : (
              <>
                Printed and posted, a card is {formatMoney(cardPrice('photo'))} plus {formatMoney(shippingPrice())} postage.
                {christmasPhotoOffer() && <> That’s the Christmas price, back to {formatMoney(CARD_PRICES_GBP.photo)} after {CHRISTMAS_LAST_ORDER_LABEL}.</>}
              </>
            )}
          </p>
        )}
        {error && <p className="mt-3 text-[13px] text-accent-red-dark">{error}</p>}
        <Button
          onClick={authed ? onGenerate : betaGuest ? onBetaGenerate : onSignUp}
          disabled={!allReady}
          // Green only when this press actually starts the drawing (the
          // commit-button rule, 2026-11-12). "Sign up to generate" just
          // opens the sign-up, so it stays violet.
          className={`mt-4 w-full disabled:opacity-50 sm:w-auto ${authed || betaGuest ? 'bg-cta text-cta-foreground hover:bg-cta-hover' : 'bg-go text-go-foreground hover:bg-go-hover'}`}
          data-testid="btn-photo-maker-generate"
        >
          <Sparkles className="mr-1.5 h-4 w-4" /> {authed || betaGuest ? 'Generate' : 'Sign up to generate'}
        </Button>
        {!allReady && <p className="mt-2 text-[12.5px] text-keeper-meta">Something's missing above. Tap Edit to fill it in.</p>}
      </div>
    </div>
  );
}
