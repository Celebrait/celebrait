// client/src/pages/doorway-b.tsx — DOORWAY, VARIANT B (/door2)
//
// Aidan, 2026-09-02: "feel like the hero might need to be the first
// step of /make … also some kinda scrolling recently-made carousel —
// maybe in the hero — like a 3D wall lol — too complex?"
//
// So the hero IS the builder's first question: "Who's the card for?"
// with the research maker's recipient chips. Tap Mum → /make with Mum
// answered, landing on question two. The photo route is one quiet line
// beneath. Under that, THE WALL: a slow sideways drift of real ajar
// cards from the rack (CSS, not WebGL — one canvas per card melts
// phones; the tile is already CSS 3D). Pauses on hover, static under
// reduced motion, every card tappable. The full rack with its filters
// follows, exactly as on /door.

import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Sparkles, Loader2 } from 'lucide-react';
import { useReducedMotion } from 'framer-motion';
import { BriefQuestions, readBriefFromSearch, briefToSearch, briefFromIdea, ideaName, type Brief } from '@/components/brief-questions';
import { ShimmerWord } from '@/pages/landing-keeper';
import { KeeperHeader } from '@/components/landing/keeper-header';
import { MadeCardsRow } from '@/components/made-cards-row';
import { MAKER_WALL } from '@/lib/maker-wall';
import { MarketingFooter } from '@/components/landing/marketing-footer';
import { CelebrationBackdrop } from '@/pages/hero-scroll-poc';
import { TrustChips } from '@/pages/landing-keeper';
import { CardDrift } from '@/components/catalogue/card-drift';
import { DISPLAY, HERO_MAIN, HERO_TOP, EYEBROW, SUB, BTN_PRIMARY_LG } from '@/pages/doorway';
import type { RackPayload } from '@/components/catalogue/rack-wall';
import { useSeo } from '@/lib/use-seo';
import { useRackEnabled } from '@/hooks/use-rack';
import { cardPrice, shippingPrice } from '@shared/pricing';
import { formatMoney } from '@shared/market';
import { LeadTimeNotice } from '@/components/lead-time-notice';
import { PhotoOfferSlim } from '@/components/photo-offer';
import { HandoverSection } from '@/components/landing/handover-section';
import { HowItWorksSection } from '@/components/landing/how-it-works-section';
import { OccasionCaptureSection } from '@/pages/landing-keeper';
import { InsideSection } from '@/components/landing/inside-section';
import { FaqSection } from '@/components/landing/faq-section';
import { FreeCardInvite } from '@/components/landing/free-card-invite';
import { christmasPhase } from '@shared/christmas';
import { CHRISTMAS_WALL } from '@/lib/christmas-wall';
import { makeStep } from '@/lib/make-steps';




/** One box: what's the card idea? An example rotates in plain sight
 *  above the box (Aidan 2026-12-02: "a rotating example please so it's
 *  clear"). It first lived only in the placeholder, which is pale, and
 *  on a phone is half hidden behind the cursor. */
/*  LONGER SINCE 2026-12-06, and that is the whole point. The first set
 *  was five to nine words with no age ("Nan and her Yorkshire terrier,
 *  Alfie"), written when the old engine threw most of a brief away. The
 *  rebuilt engine uses every detail it is given: the briefs behind the
 *  14 Christmas wall cards were about twenty-five words with an age and
 *  three specifics, and they are the best cards this has made. People
 *  write the length they are shown, so a short example was quietly
 *  teaching them to hand over less than the engine can use. Same seven
 *  people and the same jokes, now carrying an age and one more true
 *  detail each. Keep them under about 65 characters: they sit above the
 *  box and a third line pushes it down the phone screen. */
const IDEA_EXAMPLES = [
  'My dad, 62. Golf mad, blames the weather, never the swing.',
  'My nan, 82. Bingo Tuesdays, custard creams, Alfie the terrier.',
  "My husband, 41. Lycra, 5am rides, home before we're up.",
  'Best mate, 29. West Brom till he dies. Can swear.',
  'My sister, 34. Runs marathons and makes sure we all know.',
  'Grandad, 78. The allotment, the marrows, flat cap on indoors.',
  'Mum, 60. Gin at five and the dog, in that order.',
];
function QuickIdea({ xmas, idea, onType, onGo, onQuestions }: { xmas: boolean; idea: string; onType: (v: string) => void; onGo: () => void; onQuestions: () => void }) {
  const [ex, setEx] = useState(0);
  useEffect(() => {
    if (idea) return;
    const t = window.setInterval(() => setEx((i) => (i + 1) % IDEA_EXAMPLES.length), 3000);
    return () => window.clearInterval(t);
  }, [idea]);
  const ready = idea.trim().length >= 3;
  return (
    <div className="mt-6 max-w-2xl">
      {/* Christmas leads with the promise, not the instruction (Aidan
          2026-12-06: "This Christmas / Give them a card they'll keep").
          The eyebrow above and this line read as one sentence, which is
          what the eyebrow was written for on 27 November; the headline it
          led into was swapped for the box on 2 December and the pair
          stopped parsing ("This Christmas... Tell us the card idea").
          His words, unchanged. Everyday /create keeps the instruction as
          its headline: there is no occasion there to promise anything
          about. A heading, not a <label>, because it no longer describes
          the box, and in quick mode it is the page's only h1. */}
      <h1 className={`block text-[clamp(26px,4.4vw,44px)] leading-[1.1] text-balance ${DISPLAY}`}>
        {xmas ? <>Give them a card they&rsquo;ll keep</> : <>Tell us the card idea</>}
      </h1>
      {/* The instruction moves here and takes the label with it: this is
          the sentence that actually describes what goes in the box. */}
      {/* The mechanic, in one breath (Aidan 2026-12-06: "make it super
          clear that they just type who its for and an idea, and we'll
          spin up 3 ideas"). The old line described the input and left
          the output vague. This one says all three things an ad visitor
          needs before they will type: what to give us, that giving it is
          the whole job, and what comes back. "That's it" is doing real
          work — the funnel says people leave before touching anything,
          and the commonest reason is expecting to be made to fill in a
          form. */}
      <label htmlFor="quick-idea" className="mt-3 block text-[15px] leading-relaxed text-keeper-body">
        Just type who it&rsquo;s for and your idea. That&rsquo;s it. We&rsquo;ll come back with three different {xmas ? 'Christmas ' : ''}cards and you pick your favourite.
      </label>
      <p className="mt-4 min-h-[2.75em] text-[15px] leading-snug text-keeper-meta" aria-hidden="true">
        For example:{' '}
        <span key={ex} className="text-keeper-ink animate-in fade-in slide-in-from-bottom-1 duration-500 motion-reduce:animate-none">&ldquo;{IDEA_EXAMPLES[ex]}&rdquo;</span>
      </p>
      {/* 800, not 160: the old engine took one line, the new one reads a
          paragraph and gets better the more it is given. */}
      <textarea id="quick-idea" value={idea} onChange={(e) => onType(e.target.value.slice(0, 800))} rows={4} maxLength={800}
        placeholder="Type it the way you'd say it" autoFocus
        onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); if (ready) onGo(); } }}
        className="mt-3 block w-full resize-none rounded-2xl border border-keeper-hair bg-white px-4 py-3.5 text-[17px] leading-snug text-keeper-ink placeholder:text-keeper-meta focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
        data-testid="quick-idea" />
      <div className="mt-4">
        <button type="button" onClick={onGo} disabled={!ready} className={`${BTN_PRIMARY_LG} disabled:opacity-40`} data-testid="quick-idea-go">
          <Sparkles className="h-4 w-4" /> Design my three cards
        </button>
      </div>
      {/* The way back to the questions, for anyone who'd rather be asked
          than write it out. Quiet on purpose: the box is the page. */}
      <button type="button" onClick={onQuestions} className="mt-5 text-[14px] text-keeper-body underline decoration-keeper-hair underline-offset-4 hover:text-keeper-ink hover:decoration-keeper-ink" data-testid="quick-to-questions">
        Rather answer a few questions?
      </button>
    </div>
  );
}

/** THE HAND-OFF (2026-12-06). This page is the front door; the cards are
 *  made by the rebuilt route (pages/three.tsx, /api/three), which takes
 *  the brief as words. The quick box's words go as typed; the questions'
 *  answers are folded into one plain sentence the director reads like
 *  anything else a person might type. go=1 opens that page straight on
 *  the drawing, and keeps it off this doorway when the occasion is
 *  Christmas (App.tsx). */
function engineHref(brief: string, name: string, occasion: string): string {
  const q = new URLSearchParams({ go: '1', brief: brief.trim().slice(0, 800) });
  if (occasion) q.set('occasion', occasion);
  if (name.trim()) q.set('name', name.trim().slice(0, 40));
  return `/create?${q.toString()}`;
}
/** The last question, "their name on the front?": the role word, the
 *  name they typed, or nothing. The new engine puts whatever this is on
 *  every front. */
const frontName = (b: Brief): string => (b.front === 'role' ? b.who.trim() : b.front === 'name' ? b.name.trim() : '');
function briefToWords(b: Brief): string {
  const who = b.who.trim().toLowerCase();
  const lead = who && who !== 'someone else' ? `My ${who}${b.age ? `, ${b.age}` : ''}.` : b.age ? `They are ${b.age}.` : '';
  const cant = b.cant.trim() ? ` Please steer clear of ${b.cant.trim()}.` : '';
  const vibe = b.vibe ? ` The vibe they would want: ${b.vibe}.` : '';
  return `${lead} ${b.thing.trim()}${/[.!?]$/.test(b.thing.trim()) ? '' : '.'}${cant}${vibe}`.trim();
}

/** The drifting wall — the rack's cards, interleaved across occasions,
 *  duplicated once so the loop is seamless. */
export default function DoorwayBPage() {
  useSeo('/create'); // /door2 is a redirect; /create is the canonical URL
  const [, navigate] = useLocation();
  // The brief lives in the URL as it's answered (refresh/back/share all
  // keep it); the hand-off to /make carries it with go=1.
  const [brief, setBriefState] = useState<Brief>(() => readBriefFromSearch(typeof window !== 'undefined' ? window.location.search : ''));
  const setBrief = (b: Brief) => {
    setBriefState(b);
    const qs = briefToSearch(b);
    window.history.replaceState(null, '', `${window.location.pathname}${qs ? `?${qs}` : ''}`);
  };
  // "Get started" swaps the hero copy for the questions, same spot. A
  // brief already in the URL means they're mid-way — open on the questions.
  // A brief already in the URL means they're mid-way — open on the
  // questions. So does ?start=1, which is how ad traffic arrives
  // (2026-11-30): on the first day the Christmas ad sent 37 people to
  // this page and NOT ONE pressed Get started, so the ad link now opens
  // straight on "Who's it for?" and the first tap is a recipient rather
  // than a decision to begin. Everything else on the page stays put
  // below — the last order date, the price, the wall — so nothing is
  // traded away, and dropping the flag from the ad URL reverts it with
  // no deploy. Deliberately NOT firing makeStep('started') here: that
  // step means "pressed the button", and quietly widening it to "landed
  // with a flag" would make the two rungs identical and the funnel
  // unreadable. For ad traffic the number to watch is "Answered the
  // questions".
  // Read once on arrival, like the Christmas phase below: the brief
  // rewrites the query string on the first answer, so re-reading it later
  // would silently switch ad mode off mid-flow.
  const [adMode] = useState<boolean>(() => typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('start'));
  // THE QUICK IDEA (Aidan 2026-12-02: "they should just land and have a
  // screen where they can just quickly type... forget age, forget vibe").
  // ?quick=1 on the ad link swaps the five questions for one box; taking
  // it off the link puts the questions back, no deploy. Read once on
  // arrival like start=1. Counted as 'answered' typing / idea so
  // /admin/maker can compare it straight against the questions.
  // THE CHRISTMAS PAGE (2026-11-18): the Christmas ad lands on
  // /create?occasion=christmas. While Christmas orders are open that link
  // turns this page Christmas: the last order date up top, Christmas
  // already answered (five questions, not six), Christmas cards on the
  // wall and in "how it works", and no link out to the photo route (the
  // two routes are being tested separately, each with its own ad). Read
  // once on arrival; after the cut-off the same link gets the everyday
  // page with a line saying Christmas orders have closed.
  const [xmasArrival] = useState<'open' | 'closed' | null>(() => {
    if (brief.occasion !== 'christmas') return null;
    const phase = christmasPhase();
    return phase === 'off' ? null : phase;
  });
  const xmas = xmasArrival === 'open';
  // THE QUICK PAGE IS THE CHRISTMAS DEFAULT (Aidan 2026-12-02: "should
  // we not just make the quick page the default?"). The five questions
  // drew 37 Meta landings and no starts on the campaign's first day; the
  // one box drew cards as good as the questions'. So the Christmas page
  // opens on the box for everyone, the start=1 ad link included, with no
  // change to the ad. Everyday /create keeps the questions until the box
  // can tell the occasion and spot a child's age from the words (it
  // assumes a birthday and an adult today). ?quick=1 still forces the
  // box anywhere. Settable: "Rather answer a few questions?" swaps to
  // the questions in place for anyone who wants the control.
  const [quickMode, setQuickMode] = useState<boolean>(() => xmas || (typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('quick')));
  const [idea, setIdea] = useState('');
  const [started, setStarted] = useState<boolean>(() => brief.who.trim().length > 0 || adMode || quickMode);
  // A short beat between the tap and the first question (Aidan: "a
  // loading spinner in the question area once clicked get started") —
  // the swap is instant, so this is acknowledgement, not waiting: 650ms.
  const [starting, setStarting] = useState(false);
  // The top of the /admin/maker funnel (counts only, lib/make-steps).
  useEffect(() => { makeStep('landed', { occasion: xmas ? 'christmas' : null }); }, [xmas]);
  // INSIDE THE QUESTIONS (Aidan 2026-12-02). Each forward move counts the
  // question just left as answered, so /admin/maker can show whether ad
  // visitors never tap anything (the ad) or stop at one question (the
  // questions). The first call is where the page opened, not an answer,
  // so it only records the starting point; makeStep sends each question
  // once per page load, so going back and forward never double counts.
  const qPrev = useRef<number | null>(null);
  const countAnswered = (i: number, qs: string[]) => {
    const prev = qPrev.current;
    qPrev.current = i;
    if (prev === null || i <= prev) return;
    for (let k = prev; k < i; k++) if (qs[k]) makeStep('answered', { occasion: xmas ? 'christmas' : null, detail: qs[k] });
  };
  const begin = () => { makeStep('started', { occasion: xmas ? 'christmas' : null }); setStarting(true); window.setTimeout(() => { setStarting(false); setStarted(true); }, 650); };
  const reduced = useReducedMotion();
  // The wall's "Make yours" on the Christmas page: back up to the box (or
  // the questions, if they swapped) instead of off to /make's own
  // questions, which would be a third way in. Focus waits for the scroll
  // so a phone's keyboard doesn't open halfway down the page.
  const backToTheBox = () => {
    window.scrollTo({ top: 0, behavior: reduced ? 'auto' : 'smooth' });
    window.setTimeout(() => document.getElementById('quick-idea')?.focus({ preventScroll: true }), reduced ? 0 : 450);
  };
  // The wall itself lives in components/catalogue/card-drift.tsx (the
  // hand-picked carousel cards first, then a birthday shuffle). Only the
  // rack counts are fetched here.
  const [counts, setCounts] = useState<Record<string, number>>({});
  // The rack is parked until there is stock (/admin/site): the carousel
  // stays as proof, the shelf links go.
  const rack = useRackEnabled() === true;
  useEffect(() => {
    if (!rack) return;
    for (const o of ['christmas', 'birthday'] as const) {
      fetch(`/api/catalogue/${o}`).then((r) => (r.ok ? r.json() : null))
        .then((x: RackPayload | null) => { if (x) setCounts((c) => ({ ...c, [o]: x.count })); }).catch(() => {});
    }
  }, [rack]);

  return (
    <div className="keeper-serif relative min-h-screen overflow-x-clip">
      <CelebrationBackdrop background="linear-gradient(180deg, #FFFDF9 0%, #FAF8F4 100%)" permanentFade />
      <KeeperHeader />
      <main className={HERO_MAIN}>
        {/* ── The hero IS step one of the builder ── */}
        <section className={`pb-16 md:pb-24 ${HERO_TOP}`}>
          <div className="mx-auto max-w-6xl px-6">
            {xmasArrival && <LeadTimeNotice occasion="christmas" link={false} className="mb-5 max-w-xl" />}
            {/* The Christmas price, directly under the order-by note, the
                same place and the same line the photo route shows it in.
                Renders nothing once the cut-off passes, and it carries
                "back to £6.99 after ..." itself: the struck price is only
                honest while its end date travels with it. */}
            {xmasArrival && <PhotoOfferSlim source="maker" className="-mt-3 mb-5 max-w-xl" />}
            {/* Christmas (Aidan 2026-11-27): the eyebrow is a lead-in to the
                headline, read as one sentence, so it's sentence case, not the
                house uppercase label. */}
            {xmas
              ? <p className="text-[15px] font-semibold text-keeper-gold">This Christmas</p>
              : <p className={EYEBROW}>Unbinnable Greetings Cards</p>}
            {starting ? (
              <div className="mt-4 flex min-h-[300px] max-w-3xl items-center justify-center" role="status" aria-label="Loading the questions">
                <Loader2 className="h-14 w-14 animate-spin text-keeper-gold" strokeWidth={1.5} />
              </div>
            ) : !started ? (
              <>
                {/* The headline (Aidan 2026-09-02): the human line in
                    Fraunces, the mechanism beneath with the shimmer + glow. */}
                {/* The human bit is the headline; the mechanism is the line
                    under it, with the glow on "just for them". */}
                {xmas ? (
                  /* Christmas headline (Aidan 2026-11-27): the ad's own
                     promise, short enough to leave room on a phone's first
                     screen. The rest of the site keeps the "all about them"
                     line. */
                  <h1 className={`mt-3 max-w-[22ch] text-[clamp(32px,5.4vw,62px)] leading-[1.06] text-balance ${DISPLAY}`}>
                    Say goodbye to boring greetings cards
                  </h1>
                ) : (
                  <h1 className={`mt-4 max-w-[26ch] text-[clamp(30px,5vw,58px)] leading-[1.06] text-balance ${DISPLAY}`}>
                    Why settle for a card that's anything but{' '}
                    <span className="-mx-1 inline-block whitespace-nowrap [filter:drop-shadow(0_0_22px_rgba(92,87,212,0.4))]">
                      <ShimmerWord reduced={!!reduced}>all about them</ShimmerWord>
                    </span>?
                  </h1>
                )}
                <p className={`max-w-[36rem] ${SUB}`}>
                  {xmas
                    ? 'Answer five quick questions and get 3 personalised Christmas cards to choose from. Then write the inside.'
                    : 'In just a few clicks, get 3 personalised greetings cards to choose from. Then design the inside.'}
                  {' '}Thoughtful, funny, gloriously daft?{' '}
                  <span className="font-semibold text-keeper-ink">Over to you.</span>
                </p>
                <div className="mt-7 flex flex-wrap items-center gap-x-5 gap-y-3">
                  <button type="button" onClick={begin}
                    className={BTN_PRIMARY_LG}>
                    <Sparkles className="h-4 w-4" /> Get started
                  </button>
                  <span className="text-[13px] text-keeper-meta">{xmas ? 'Five' : 'Six'} quick questions · 3–5 minutes start to finish</span>
                </div>
              </>
            ) : quickMode ? (
              <QuickIdea xmas={xmas} idea={idea}
                onQuestions={() => { makeStep('answered', { occasion: xmas ? 'christmas' : null, detail: 'to-questions' }); setQuickMode(false); }}
                onType={(v) => { if (!idea && v) makeStep('answered', { occasion: xmas ? 'christmas' : null, detail: 'typing' }); setIdea(v); }}
                onGo={() => {
                  const b = briefFromIdea(idea, xmas ? 'christmas' : (brief.occasion || 'birthday'));
                  makeStep('answered', { occasion: xmas ? 'christmas' : b.occasion, detail: 'idea' });
                  makeStep('questions', { occasion: xmas ? 'christmas' : b.occasion });
                  navigate(engineHref(idea, ideaName(idea) ?? '', b.occasion));
                }} />
            ) : (
              /* Get started swaps the copy for the questions, one at a
                 time, in the same place — the wall below never moves. The
                 page only changes at "Write their three cards" (→ /make). */
              <div className="mt-6 max-w-3xl">
                <BriefQuestions skin="landing" compact brief={brief} onChange={setBrief}
                  hide={xmas ? ['occasion'] : undefined}
                  onStepChange={countAnswered}
                  initialStep={!brief.who ? 0 : xmas || !brief.occasion ? 1 : 2}
                  onDone={(b) => { makeStep('questions', { occasion: xmas ? 'christmas' : b.occasion || null }); navigate(engineHref(briefToWords(b), frontName(b), xmas ? 'christmas' : b.occasion)); }} />
                {/* The hand-off (go=1) skips /make's brief panel, so this
                    is the last screen before the three are drawn: the same
                    honest line the photo route shows before its spend
                    (launch audit 2026-10-06, parity). */}
                {!xmasArrival && <LeadTimeNotice className="mt-5 max-w-xl" occasion={brief.occasion} />}
              </div>
            )}

            <div className="mt-8 max-w-3xl">
              {/* The other door (the gate, 2026-09-03): the photo route is
                  live at /photo and each page points at the other. */}
              <p className="text-[14px] text-keeper-body">
                <span className="text-keeper-meta">{formatMoney(cardPrice('maker'))} plus {formatMoney(shippingPrice())} postage · nothing to pay until you print</span>
                {!xmas && <>
                <span className="mx-2 text-keeper-hair">|</span>
                <Link href="/photo" className="font-medium text-keeper-ink underline decoration-keeper-hair underline-offset-4 transition-colors hover:text-keeper-gold hover:decoration-keeper-gold">Got a photo of them? Put them in the picture →</Link>
                </>}
                {/* The Christmas page is the special route, not the only one
                    (Aidan 2026-12-06: "make it clear it ain't just for Xmas"). */}
                {xmas && <>
                <span className="mx-2 text-keeper-hair">|</span>
                <Link href="/create" className="font-medium text-keeper-ink underline decoration-keeper-hair underline-offset-4 transition-colors hover:text-keeper-gold hover:decoration-keeper-gold">Not a Christmas card? Birthdays and everything else, this way →</Link>
                </>}
              </p>
              {/* Back from "Make another", or back another day: the cards
                  this browser already finished, one tap from reopening
                  (Aidan 2026-11-19). Nothing renders for a first visit. */}
              <MadeCardsRow className="mt-6" />
            </div>
          </div>

          {/* ── The wall: real cards, drifting ──
              Off in ad mode (Aidan 2026-11-30). Someone who arrived on the
              questions is being asked for their first tap; a drifting row
              of other people's cards sits directly under that, competing
              for it.
              The organic page keeps the wall: there it's the proof that
              earns the Get started press.
              BACK ON for the Christmas page's ad visitors (Aidan
              2026-12-02: "Show to visitors"). The page now opens on one
              box, not question one, and the wall is fourteen cards drawn
              from one line each: under the box it shows what typing a line
              gets you. Everyday ad visitors (questions) still don't get it. */}
          {(!adMode || xmas) && (
          <div className="mt-12 md:mt-16">
            <div className="mx-auto max-w-6xl px-6">
              {/* The fixed walls are OUR examples (made-up briefs and faces),
                  so the label must not say "made for real people" (DMCC).
                  Only the rack's own stock keeps the old line. */}
              {/* Christmas (2026-12-02): the page is one box now, and every card
                  on its wall was drawn from one typed line, so the label
                  says so. */}
              <p className={EYEBROW}>{rack && !xmas ? 'From the rack · made for real people' : xmas ? 'Each one drawn from a single line' : 'Each one drawn from a few answers'}</p>
            </div>
            <div className="mt-3 pl-6 md:pl-[max(1.5rem,calc((100vw-72rem)/2+1.5rem))]">
              {/* Names on most, people in some (Aidan 2026-11-19). While the
                  rack sells, the everyday page still shows the rack. */}
              {xmas ? <CardDrift cards={CHRISTMAS_WALL} makeHref="/create?occasion=christmas" onMake={backToTheBox} />
                : rack ? <CardDrift />
                : <CardDrift cards={MAKER_WALL} />}
            </div>
          </div>
          )}

          {/* The carousel IS the shelf (Aidan: the full wall beneath it
              was "too much") — two links into the racks proper, which
              carry the toggle, the filters and the search. */}
          {rack && <div className="mx-auto mt-5 max-w-6xl px-6">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[15px] text-keeper-body">
              <span>Or take one off the shelf:</span>
              <Link href="/cards/christmas" className="font-medium text-keeper-ink underline decoration-keeper-hair underline-offset-4 transition-colors hover:text-keeper-gold hover:decoration-keeper-gold">
                Christmas{counts.christmas ? <span className="ml-1 text-[12px] text-keeper-meta">{counts.christmas}</span> : null}
              </Link>
              <span className="text-keeper-hair">·</span>
              <Link href="/cards/birthday" className="font-medium text-keeper-ink underline decoration-keeper-hair underline-offset-4 transition-colors hover:text-keeper-gold hover:decoration-keeper-gold">
                Birthdays{counts.birthday ? <span className="ml-1 text-[12px] text-keeper-meta">{counts.birthday}</span> : null}
              </Link>
              <span className="text-[13px] text-keeper-meta">· from {formatMoney(cardPrice('rack'))}</span>
            </p>
          </div>}

          <div className="mx-auto mt-8 max-w-6xl px-6"><TrustChips /></div>
        </section>

        {/* Below the rack (Aidan 2026-10-09): the four door-agnostic
            sections the photo door already carries — delivery, the dates
            offer (at THIS door's price), the print statement — then a FAQ
            with the three-card answers. Same components as /photo, so the
            two doors can't drift apart. */}
        {/* Six questions, three cards, the inside: the route in three
            beats, drawn with the carousel's own fronts (Aidan 2026-10-11). */}
        <HowItWorksSection door="maker" christmas={xmas} />
        <HandoverSection />
        {/* CATCHING THE ONE WHO ISN'T READY (Aidan 2026-11-27). This slot
            used to hold the dates offer, dropped on the Christmas page
            (2026-11-18) because that page carries no offer and the ticker
            drops it too. But an ad lands people HERE, and a visitor who
            likes it and isn't buying today left with nothing: no offer, no
            capture, no popup. The capture section asks for an email and
            nothing else — no account, no discount, just "tell us the day
            that matters and we'll nudge you in good time" — which is the
            only thing someone not ready will actually give you. It carries
            no offer, so the Christmas page keeps it too. */}
        <OccasionCaptureSection />
        <InsideSection />
        <FaqSection door="maker" christmas={xmas} />
      </main>
      <MarketingFooter />
      {/* The lingering-visitor popup, which this door never had: it was
          written as the free-card invite and only mounted on /photo. With
          no offer it asks for the same email the section above does
          (Aidan 2026-11-27: "a pop up if they're lingering?").
          Off in ad mode (Aidan 2026-11-30): it floats bottom-right over
          the recipient chips, so on a phone it covers part of the one
          thing we want tapped — and it asks for an email, or points at
          the photo route, at the moment someone is a single tap from
          starting. Lingering is the wrong read of a visitor who has just
          been dropped straight onto question one. */}
      {!adMode && <FreeCardInvite />}
    </div>
  );
}
