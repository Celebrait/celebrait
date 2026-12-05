// client/src/pages/gate.tsx — THE GATE (/)
//
// Aidan, 2026-09-03: "a super ridic simple doorway that asks the users
// what kind of creator they are — and then points them at either the
// current LP or the door one. Both can have links to the others."
//
// Aidan, 2026-09-04: no images; communicate EFFORT (need / get / can /
// can't / the image models differ / speed). Then "so heavy with text —
// summarise, visual hierarchy, pro-choice label, second option visible
// on mobile". Then the audit: "lean on the studio look and feel".
//
// So this is a FORK, not a landing page: a centred question and two
// STUDIO choice tiles (rounded-xl, border-2, violet on hover — the
// studio's picker pattern) with the studio's icon well and its violet
// `go` primary — the only two violet buttons on the page. One label
// per tile, one quiet meta line for the facts, the detail folded. The
// header and footer on this page point at the doors instead of
// answering the question for them. Fraunces on the h1 and the two
// only — the two doors answer it in the sans as PERSONAS (Aidan
// 2026-09-04: "different answers to the headline": The casual browser
// first, The director second).
//
// Every fact is true of the live routes — the photo studio renders ONE
// card per go on the bigger model at print quality (minutes); the
// three-card maker renders THREE at once on the quicker model (about a
// minute). The maker's chosen front is NOT re-rendered at high, so we
// don't say it is.

import { type MouseEvent } from 'react';
import { Link, useLocation } from 'wouter';
import { Camera, Sparkles, ArrowRight, ChevronDown, Check, Clock, Wrench, RefreshCw, PenLine, Zap, LockOpen, Users, ScanFace, Gem, Stamp, HandCoins } from 'lucide-react';
import { KeeperHeader } from '@/components/landing/keeper-header';
import { MarketingFooter } from '@/components/landing/marketing-footer';
import { CelebrationBackdrop } from '@/pages/hero-scroll-poc';
import { DISPLAY, HERO_MAIN, HERO_TOP, EYEBROW, SUB, BTN_PRIMARY, H1 } from '@/pages/doorway';
import { useAuth } from '@/hooks/use-auth';
import { useRackEnabled } from '@/hooks/use-rack';
import { useSeo } from '@/lib/use-seo';
import { copyFor } from '@shared/market-copy';
import { cardPrice, shippingPrice, MAKE_TIME } from '@shared/pricing';
import { formatMoney } from '@shared/market';
import { GALLERY_OPEN } from '@shared/seo';


interface DoorProps {
  href: string;
  icon: typeof Camera;
  chip: { label: string; tone: 'brand' | 'ready' | 'warm' };
  title: string;
  line: string;
  time: string;
  effort: string;
  price: string;
  /** The photo's place on this route (Aidan 2026-09-08: "photo
   *  optional" on the browser, mandatory on the director — putting them
   *  in the card is the USP, and on the three-card route it comes AFTER
   *  the pick). */
  photo: 'optional' | 'needed';
  /** The three points that decide it — visible, never folded. */
  points: string[];
  cta: string;
  /** "Learn more": the fuller story, folded — one icon and one plain
   *  sentence per row. */
  fine: Array<[typeof Camera, string]>;
  /** The landing page behind this route — one quiet link for anyone
   *  who wants to look before they start. The door itself goes
   *  straight into the builder (Aidan 2026-09-04). */
  proof: { href: string; label: string };
  /** The lead door wears the studio's "selected" tint — violet wash +
   *  violet border. The other sits on white with a hairline. */
  lead?: boolean;
}

/** A studio choice tile. The whole tile is the door (click anywhere);
 *  the fold inside stops the click so it can open without leaving. */
function Door({ href, icon: Icon, chip, title, line, time, effort, price, photo, points, cta, fine, proof, lead = false }: DoorProps) {
  const [, navigate] = useLocation();
  const go = () => navigate(href);
  const stop = (e: MouseEvent) => e.stopPropagation();
  // Both doors on white (Aidan 2026-09-06: the violet tint on the
  // director read as "already selected"). The lead keeps the wider
  // column and the Pro choice chip.
  const tile = 'border-keeper-hair bg-white shadow-[0_12px_40px_-28px_rgba(33,29,25,0.35)] hover:border-brand';
  const pill = 'bg-keeper-paper border-keeper-hair';
  // 'warm' = the coral trial (Aidan 2026-09-04): one moment accent, never chrome.
  const chipCls = chip.tone === 'brand' ? 'bg-brand text-white' : chip.tone === 'warm' ? 'bg-accent-coral-dark text-white' : 'bg-cta-light text-cta-dark';
  return (
    <div
      onClick={go}
      className={`group flex cursor-pointer flex-col rounded-xl border-2 p-4 text-left transition-all duration-200 hover:-translate-y-1.5 hover:shadow-[0_26px_60px_-30px_rgba(33,29,25,0.45)] sm:p-6 ${tile}`}
    >
      <div className="flex items-start justify-between gap-3">
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl sm:h-11 sm:w-11 bg-brand-muted text-keeper-gold`}>
          <Icon className="h-5 w-5" strokeWidth={1.75} />
        </span>
        <span className={`rounded-full px-2.5 py-1 text-[10.5px] font-semibold uppercase tracking-[0.1em] ${chipCls}`}>{chip.label}</span>
      </div>

      <h2 className="mt-3 font-display text-[23px] font-bold leading-[1.1] tracking-[-0.01em] text-keeper-ink sm:mt-4 sm:text-[27px]">
        <Link href={href} onClick={stop} className="outline-none focus-visible:underline">{title}</Link>
      </h2>
      <p className="mt-1 text-[14px] leading-snug text-keeper-body sm:text-[15px]">{line}</p>

      {/* Time · effort · price as three small pills — scannable, no
          display type, the price carries the weight. */}
      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium text-keeper-body ${pill}`}><Clock className="h-3 w-3 text-keeper-meta" /> {time}</span>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium text-keeper-body ${pill}`}><Wrench className="h-3 w-3 text-keeper-meta" /> {effort}</span>
        <span className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[12px] font-semibold text-keeper-ink ${pill}`}>{price}</span>
        <span className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[12px] font-medium text-keeper-body ${pill}`}><Camera className="h-3 w-3 text-keeper-meta" /> {photo === 'needed' ? 'Photo needed' : 'Photo optional'}</span>
      </div>

      {/* The three decision points, green checks (the studio's readiness
          accent). flex-1 keeps buttons level across the pair. */}
      <ul className="mt-3.5 flex-1 space-y-1.5 sm:space-y-2">
        {points.map((pt) => (
          <li key={pt} className="flex items-start gap-2 text-[13.5px] leading-snug text-keeper-body sm:text-[14px]">
            <span className="mt-[2px] flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-cta-light text-cta-dark"><Check className="h-2.5 w-2.5" strokeWidth={3} /></span>
            <span>{pt}</span>
          </li>
        ))}
      </ul>

      <Link
        href={href}
        onClick={stop}
        className={`${BTN_PRIMARY} mt-4 w-full sm:mt-5`}
      >
        {cta} <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </Link>
      <Link href={proof.href} onClick={stop} className="mt-2.5 inline-block text-[12.5px] font-medium text-keeper-meta underline decoration-keeper-hair underline-offset-4 transition-colors hover:text-keeper-ink hover:decoration-keeper-gold">
        {proof.label} →
      </Link>

      {/* "Learn more", folded: a quiet text link, and a soft panel of
          plain sentences with an icon each when it opens. */}
      <details onClick={stop} className="group/d mt-3">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1 text-[12.5px] font-medium text-keeper-meta transition-colors hover:text-keeper-ink [&::-webkit-details-marker]:hidden">
          Learn more
          <ChevronDown className="h-3.5 w-3.5 transition-transform group-open/d:rotate-180" />
        </summary>
        <ul className={`mt-2 space-y-2.5 rounded-lg px-3.5 py-3 text-[13px] leading-relaxed text-keeper-body bg-keeper-paper`}>
          {fine.map(([Ico, text]) => (
            <li key={text} className="flex items-start gap-2.5">
              <Ico className="mt-[3px] h-3.5 w-3.5 shrink-0 text-keeper-gold" strokeWidth={2} />
              <span>{text}</span>
            </li>
          ))}
        </ul>
      </details>
    </div>
  );
}

export default function GatePage() {
  useSeo('/');
  // The photo door goes straight into the maker: the public one when
  // signed out, the studio's when signed in.
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  const photoHref = !authLoading && isAuthenticated ? '/studio/new-card' : '/photo/make';
  const photo = formatMoney(cardPrice('photo'));
  const maker = formatMoney(cardPrice('maker'));
  // "from £X" = the cheapest door on sale, worked out rather than assumed
  // (2026-12-04): the Christmas photo price (£4.99) undercuts the three-card
  // route (£6.99), and the old "rack else maker" rule said "from £6.99".
  const rackOn = useRackEnabled() === true;
  const from = formatMoney(Math.min(cardPrice('photo'), cardPrice('maker'), ...(rackOn ? [cardPrice('rack')] : [])));

  return (
    <div className="keeper-serif relative min-h-screen overflow-x-clip">
      <CelebrationBackdrop background="linear-gradient(180deg, #FFFDF9 0%, #FAF8F4 100%)" permanentFade />
      <KeeperHeader />
      <main className={HERO_MAIN}>
        <section className={`px-6 pb-16 md:pb-24 ${HERO_TOP}`}>
          {/* The product goes first (Aidan 2026-09-21: the page "needs to be
              more engaging and ALIVE"). Words on the left, a phone on the
              right making a real card, on a loop. */}
          <div className="mx-auto max-w-4xl text-left">
            <p className={EYEBROW}>Unbinnable Greetings Cards</p>
            {/* "Stop settling for" + the one quote (Aidan 2026-09-04: no
                rotation needed). Bold ink, then italic medium ink. */}
            <h1 className={`mt-4 max-w-[22ch] ${H1} ${DISPLAY}`}>
              {/* One word in violet-to-ink; the quote back to medium italic
                  (Aidan 2026-09-22). */}
              <span className="bg-gradient-to-r from-[#7a76e8] via-[#6b67e0] to-[#211D19] bg-clip-text pb-[0.06em] text-transparent">Stop</span> settling for
              <br />
              <span className="font-medium italic">“that one will do”</span>
            </h1>
            <p className={`max-w-[40rem] ${SUB}`}>
              Celebrait allows you to create mind-blowing personalised <span className="font-semibold text-keeper-ink">greetings cards</span> in minutes.
              Start with a photo and describe any scene you can imagine. Or write a few words about them and pick from three.
            </p>
          {/* Above the fold there was no action — only the header's "Make a
              card" (Aidan 2026-10-09). The two doors are still the choice,
              so this row IS the two doors, early: the quickest first, the
              photo route beside it. Sits ABOVE the promise chips so both
              buttons clear a real phone fold (Safari chrome eats ~150 px).
              STACKED on a phone (launch audit 2026-11-26): side by side the
              pair is 371 px wide in a 327 px column, so "Start with a photo"
              ran off the right edge of every phone and was cut mid-word. */}
          <div className="mt-6 flex flex-col items-stretch gap-2.5 sm:flex-row sm:gap-3">
            <Link href="/make" className={`${BTN_PRIMARY} flex-1 whitespace-nowrap px-4 sm:flex-none sm:px-6`}>
              Tell us about them <ArrowRight className="h-4 w-4" />
            </Link>
            <Link href={photoHref} className="inline-flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full border border-keeper-ink/20 bg-white/80 px-4 py-3 text-[15px] font-semibold text-keeper-ink transition-colors hover:border-keeper-ink sm:flex-none sm:px-6">
              Start with a photo
            </Link>
          </div>
            {/* The promises, each icon in a soft violet disc (a step up from
                the photo lander's plain chips, same family). */}
            <div className="mt-6 flex flex-wrap items-center gap-2.5">
              {[
                { icon: Stamp, label: <>Printed <span className="text-keeper-meta">+</span> posted {copyFor().anywhere} from <span className="font-semibold">{from}</span></> },
                { icon: HandCoins, label: <>Design for free, pay only after you’ve created</> },
              ].map(({ icon: Icon, label }, n) => (
                <span key={n} className="inline-flex items-center gap-2 rounded-full border border-keeper-hair bg-white/80 py-1.5 pl-1.5 pr-4 text-[13.5px] text-keeper-ink shadow-[0_1px_2px_rgba(33,29,25,0.04)]">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-muted text-brand-dark">
                    <Icon className="h-[15px] w-[15px]" strokeWidth={2} aria-hidden="true" />
                  </span>
                  {/* One span: as loose children of this flex chip the words,
                      the "+" and the price each became their own column and
                      wrapped into a jumble on a phone (launch audit 2026-11-26). */}
                  <span>{label}</span>
                </span>
              ))}
            </div>
          </div>

          {/* No carousel here any more (Aidan 2026-11-26, launch audit: "remove
              the carousel from the gate homepage"). The gate asks one question,
              which door, and each door's own page carries its own wall. */}

          <p className={`mx-auto mt-14 max-w-4xl text-left md:mt-20 ${EYEBROW}`}>Two ways in · what kind of card buyer are you?</p>
          <div id="doors" className="mx-auto mt-4 grid max-w-4xl scroll-mt-32 gap-4 sm:gap-5 md:mt-6 md:grid-cols-[1fr_1.3fr] md:items-stretch">
            <Door
              href="/make"
              icon={Sparkles}
              chip={{ label: 'Quickest', tone: 'ready' }}
              title="The casual browser"
              line="I know them well. I just don't want to spend an hour on it."
              time={MAKE_TIME.maker}
              effort="easy"
              price={maker}
              photo="optional"
              points={[
                'Tell us who they are and what they love',
                'We design three cards. You pick the one.',
                'Printed and posted, with a free digital link',
              ]}
              cta="Tell us about them"
              proof={{ href: '/create', label: 'See how it works' }}
              fine={[
                [Camera, 'Got a photo? Add it once you\'ve picked your favourite and we redesign that card with them in it. Same idea, same words, now they\'re in the picture.'],
                [RefreshCw, 'Changed your mind? Roll again with a new vibe, or tweak the details.'],
                [PenLine, 'You steer, we draw. Your answers set the scene. We just can\'t do logos, brands or famous faces.'],
                [Zap, 'We draw three at a time, so you have a choice in under a minute.'],
                [Clock, `Our cards are one-off prints, so please allow at least a week from order to arrival. Postage is ${formatMoney(shippingPrice())}, ${copyFor().za ? copyFor().shipPhrase : 'Royal Mail 24'}.`],
                [LockOpen, 'No account needed to see your three.'],
              ]}
            />
            <Door
              lead
              href={photoHref}
              icon={Camera}
              chip={{ label: 'Pro choice', tone: 'warm' }}
              title="The director"
              line="I've got a photo of them and want to put them in any scene imaginable."
              time={MAKE_TIME.photo}
              effort="worth it"
              price={photo}
              photo="needed"
              points={[
                'Start with a photo of them (or a group)',
                'Describe any scene imaginable (seriously)',
                'Printed and posted, with a free digital link',
              ]}
              cta="Start with a photo"
              proof={GALLERY_OPEN ? { href: '/gallery', label: 'See a real card first' } : { href: '/stories', label: 'See a card start to finish' }}
              fine={[
                [Users, 'Any scene you can describe, with more than one person if you like. Not quite them? Start again.'],
                [ScanFace, 'We check the likeness first and tell you straight if a photo\'s too blurry.'],
                [Gem, 'Drawn one card at a time, at full print quality. Slower, and worth it.'],
                [Clock, `Our cards are one-off prints, so please allow at least a week from order to arrival. Postage is ${formatMoney(shippingPrice())}, ${copyFor().za ? copyFor().shipPhrase : 'Royal Mail 24'}.`],
                [LockOpen, 'No account to start.'],
              ]}
            />
          </div>

        </section>
      </main>
      <MarketingFooter cta="gate" />
    </div>
  );
}
