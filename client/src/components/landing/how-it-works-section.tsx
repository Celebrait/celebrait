// client/src/components/landing/how-it-works-section.tsx: HOW IT WORKS
//
// One section, two doors. Three beats, each a square stage that plays
// ONCE as it enters the viewport and then holds still: no pinning, no
// scroll-linked motion (the repo has reverted scroll-jacking before).
// Reduced motion renders the settled state on first paint.
//
// 2026-10-11, second pass (Aidan: "do better, run your own version as
// the sample"). The first pass drew the maker beats from the live
// carousel, so the chips said Mum / 60 / her garden and the cards were
// a 21st and a football boot. The three fronts and the inside here are
// the engine's REAL output for exactly that brief (Mum, birthday, 60,
// warm, her garden, Linda), generated once and kept as assets under
// client/public/hiw, so the three frames tell one story. The frames
// are dense on purpose: the first pass floated small things in big
// empty boxes.
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { ArrowRight, Check, Truck } from 'lucide-react';
import { EASE, Rise } from '@/components/landing/rise';
import { DISPLAY, EYEBROW } from '@/pages/doorway';

type Door = 'photo' | 'maker';

// Photo door (fourth pass, 2026-10-30). One story end to end, the same
// Northern Lights card the hero and proof section use (Aidan: "Mum
// northern lights was best"): her real selfie, the drawn front, and its
// real inside, whose words are the ones typed in step 3. Steps follow
// the hero's own promise: Start with a photo, Describe the moment,
// Craft your message.
//
// The card is the product's real WebGL card in the product's own two
// poses (Aidan 2026-10-30: "remember how the 3D is supposed to lie,
// closed/open"). Step 2 is the card CLOSED, resting ajar exactly as the
// hero, review step and public viewer rest it (closedAngle -0.38,
// restYaw -0.12: the opening edge leans to the camera so you look into
// the gap). Step 3 is the same card, same place, same size, standing
// OPEN at the inside. Both cards are simply THERE: no spinner, no
// reveal, no swing, no float (Aidan 2026-10-30). The only motion in
// steps 2 and 3 is the typing, step 3's starting when step 2's ends.
const PHOTO_SOURCE = '/proof-source-photo.webp';
const PHOTO_FRONT = '/proof-card-front.webp';
const PHOTO_INSIDE = '/proof-card-inside.webp';
const SCENE_TEXT = 'Mum under the Northern Lights';
const MESSAGE_TEXT = 'Sixty years and you still light up every room. Happy birthday Mum, all my love.';

// The product's own WebGL card (the hero uses it too), loaded lazily and
// mounted only when its beat scrolls into view. Driven by `open`, never
// by the visitor (interactive=false): the locked model is "rest ajar,
// tap to open" on product surfaces, and here it is an illustration.
const Card3DViewer = lazy(() =>
  import('@/components/card-3d-viewer').then((m) => ({ default: m.Card3DViewer })),
);

// Maker door: the real set for Mum / birthday / 60 / warm / her garden.
// CHRISTMAS (2026-11-18): the ad's own Dad, so the ad, the landing page
// and this section show the same three cards. Real engine output for
// Dad / Christmas / 60 / funny / "His shed, his air fryer, and what he
// paid for the house in 1994" / Dave, kept under client/public/hiw.
// Five rows, not six: the Christmas page arrives with the occasion chosen.
interface MakerSet {
  fronts: string[]; pick: number; inside: string; who: string; pickAlt: string; questions: Array<{ q: string; a: string }>;
  /** The one-line box instead of the question rows (the Christmas page
   *  from 2026-12-02, which opens on that box). */
  idea?: string;
  /** The photo step, "put them in it": the photo, and the picked card as
   *  the engine redrew it from that photo. Only a set that has one gets
   *  the extra step. */
  cameo?: { photo: string; front: string };
}
const MAKER_SETS: Record<'default' | 'christmas', MakerSet> = {
  // EVERYDAY (2026-11-19): Mum / birthday / 58 / warm / her garden /
  // Linda, real engine output under the name rule (the name is on all
  // three). It replaced the October "greenhouse can wait" set, which had
  // no names on and no "with them in it" card, so the everyday page could
  // not show the photo step (Aidan: any design change on the Christmas
  // page "must reflect on the main 3 route lander"). The photo is a
  // made-up portrait, nobody real (server/scripts/wall-portraits.ts).
  default: {
    fronts: ['/hiw/linda-1.webp', '/hiw/linda-2.webp', '/hiw/linda-3.webp'],
    pick: 1, // "Linda makes a garden look easy."
    inside: '/hiw/linda-inside.webp',
    who: 'Mum',
    pickAlt: 'Linda makes a garden look easy',
    cameo: { photo: '/hiw/linda-photo.webp', front: '/hiw/linda-cameo.webp' },
    questions: [
      { q: "Who's it for?", a: 'Mum' },
      { q: 'The occasion', a: 'Birthday' },
      { q: 'How old', a: '58' },
      { q: 'The vibe', a: 'Warm' },
      { q: 'What they love', a: 'Her garden' },
      { q: 'Their name', a: 'Linda' },
    ],
  },
  christmas: {
    // REDRAWN 2026-12-06 through the rebuilt /create engine, which this page
    // now hands its brief to: the same Dave line below, three cards with the
    // tone chosen per card, the Warm one picked, the photo step and the
    // inside run by the engine's own routes (scratchpad xmas-wall.mjs hiw
    // mode). ?v=2: same file names as the old-engine set, so a cached old
    // card would show old words next to the new ones.
    fronts: ['/hiw/xmas-dad-1.webp?v=2', '/hiw/xmas-dad-2.webp?v=2', '/hiw/xmas-dad-3.webp?v=2'],
    pick: 1, // "Merry Christmas, Dave, king of the shed, master of the air fryer, guardian of the 1994 house price"
    inside: '/hiw/xmas-dad-inside.webp?v=2',
    who: 'Dad',
    pickAlt: 'Merry Christmas, Dave, king of the shed, master of the air fryer, guardian of the 1994 house price',
    // The engine's real redraw of the picked card from the ad's own
    // (generated, nobody real) photo of Dad: same photo step a customer's
    // photo takes on /create.
    cameo: { photo: '/hiw/xmas-dad-photo.webp', front: '/hiw/xmas-dad-cameo.webp?v=2' },
    questions: [
      { q: "Who's it for?", a: 'Dad' },
      { q: 'How old', a: '60' },
      { q: 'The vibe', a: 'Funny' },
      { q: 'What they love', a: 'Shed, air fryer' },
      { q: 'Their name', a: 'Dave' },
    ],
    // The same brief as one typed line, as the page now asks for it. The
    // cards were dealt from these exact words through the questions; the
    // line holds nothing the five answers didn't.
    idea: 'My dad Dave, 60. His shed, his air fryer, and what he paid for the house in 1994.',
  },
};
const TYPE_MS = 35;

const COPY: Record<Door | 'makerChristmas', { eyebrow: string; heading: string; sub: string; foot?: string; beats: Array<{ label: string; body: string }> }> = {
  photo: {
    eyebrow: 'How it works',
    heading: 'Put them anywhere.',
    sub: "A photo of them, the moment you picture and the words you'd say. We draw it, set it, print it and post it.",
    foot: 'Printed on 280gsm card and posted to them or to you, with a free digital link to send on the day.',
    beats: [
      { label: 'Start with a photo', body: 'Any clear photo of them. Selfies and group shots work. We check it will give a good likeness before anything is drawn.' },
      { label: 'Describe the moment', body: "Type it the way you'd say it: under the Northern Lights, a beach in Cornwall, the front row at Wembley. We draw them into it." },
      { label: 'Craft your message', body: "A line or a whole letter. We set it inside in the card's own style, so the inside belongs with the front." },
    ],
  },
  maker: {
    eyebrow: 'From six answers',
    heading: 'How it works',
    sub: 'Six questions. Three cards. Under a minute to draw.',
    beats: [
      // The same four steps as the Christmas page, in Aidan's words
      // (2026-11-19: design changes there "must reflect on the main 3
      // route lander"). Six questions here: the occasion is asked.
      { label: 'Answer six quick questions', body: "Who it's for, the occasion, what they're like: a minute of taps." },
      { label: 'Get three bespoke designs in under a minute', body: 'Written and drawn from your answers.' },
      { label: 'Choose one. Add a photo if you like', body: 'Give us a clear photo and we redraw your pick with them in it. You see both and choose.' },
      { label: 'Write the inside (or leave blank to handwrite)', body: "Keep our words or change them. Then it's printed and posted, with a free digital link." },
    ],
  },
  makerChristmas: {
    // One line, not five questions (2026-12-02): the page opens on the box.
    eyebrow: 'From one line',
    heading: 'How it works',
    sub: 'One line. Three Christmas cards. Under a minute to draw.',
    beats: [
      // The four headings are Aidan's own words (2026-11-19); the lines
      // under them only add what the heading has not already said.
      // The headings are Aidan's (2026-11-19) and stay as they are; the
      // bodies are ours, so step one now says the same thing the box
      // above says, in the same words. He asked for the mechanic to be
      // unmistakable, and a visitor who scrolls past the box reads these
      // four lines instead of it.
      // Body follows the sentence (2026-12-08): fill in the gaps, not "one line".
      { label: 'Tell us the card idea', body: 'Who it’s for and what they love. Fill in the gaps, that’s all.' },
      { label: 'Get three bespoke designs in under a minute', body: 'Three different cards, written and drawn from what you typed. You pick your favourite.' },
      // The photo step (Aidan 2026-11-18). First built as step 4, then
      // swapped with the inside ("swap 3/4") so the page runs in the
      // maker's own order: pick, photo if you like, then the inside.
      { label: 'Choose one. Add a photo if you like', body: 'Give us a clear photo and we redraw your pick with them in it. You see both and choose.' },
      { label: 'Write the inside (or leave blank to handwrite)', body: "Keep our words or change them. Then it's printed and posted, with a free digital link." },
    ],
  },
};

// ── timing helpers ────────────────────────────────────────────────────
interface Clock {
  play: boolean;
  /** The section is near the viewport: warm the 3D cards. */
  near: boolean;
  reduced: boolean;
  base: number;
  /** Tell the section this beat has finished, so the next one starts. */
  done: () => void;
}
function tr(c: Clock, at: number, d = 0.6) {
  return c.reduced ? { duration: 0 } : { delay: c.base + at, duration: d, ease: EASE };
}
/** `initial` for a piece: skip the hidden state under reduced motion so
 *  framer paints the `animate` values on first render. */
function from<T extends object>(c: Clock, v: T): T | false {
  return c.reduced ? false : v;
}
/** A phase flag that turns true `at` seconds after the beat starts
 *  (immediately under reduced motion), for the bits framer can't tween:
 *  typed text, label swaps. */
function usePhase(c: Clock, at: number): boolean {
  const [on, setOn] = useState(c.reduced);
  useEffect(() => {
    if (c.reduced) { setOn(true); return; }
    if (!c.play) return;
    const t = window.setTimeout(() => setOn(true), (c.base + at) * 1000);
    return () => window.clearTimeout(t);
  }, [c.play, c.reduced, c.base, at]);
  return on;
}
/** Clock-driven typing from `at` seconds, TYPE_MS per character. */
function useTyped(c: Clock, text: string, at: number, ms = TYPE_MS): { shown: string; typing: boolean } {
  const [n, setN] = useState(c.reduced ? text.length : 0);
  const started = usePhase(c, at);
  useEffect(() => {
    if (c.reduced) { setN(text.length); return; }
    if (!started) return;
    let i = 0;
    const id = window.setInterval(() => {
      i += 1;
      setN(i);
      if (i >= text.length) window.clearInterval(id);
    }, ms);
    return () => window.clearInterval(id);
  }, [started, c.reduced, text, ms]);
  return { shown: text.slice(0, n), typing: started && n < text.length };
}
const typeSecs = (text: string, ms = TYPE_MS) => (text.length * ms) / 1000;
/** For a beat on a fixed timeline: finished `at` seconds after it starts. */
function useDoneAt(c: Clock, at: number) {
  useEffect(() => {
    if (!c.play) return;
    const t = window.setTimeout(c.done, c.reduced ? 0 : (c.base + at) * 1000);
    return () => window.clearTimeout(t);
  }, [c.play, c.reduced, c.base, c.done, at]);
}

// ── shared pieces ─────────────────────────────────────────────────────
/** The lime readiness chip (pale green ground, forest text, the
 *  studio's own status pair). */
function ReadyChip({ c, at, label, className = '' }: { c: Clock; at: number; label: string; className?: string }) {
  return (
    <motion.span
      initial={from(c, { opacity: 0, y: 8, scale: 0.96 })}
      animate={c.play ? { opacity: 1, y: 0, scale: 1 } : undefined}
      transition={tr(c, at, 0.5)}
      className={`inline-flex items-center gap-1.5 rounded-full border border-cta/30 bg-cta-light px-3 py-1 text-[12px] font-semibold text-cta-dark shadow-sm ${className}`}
    >
      <Check className="h-3.5 w-3.5" strokeWidth={2.5} aria-hidden="true" />
      {label}
    </motion.span>
  );
}

/** The blinking caret: the one loop this section allows, and only
 *  while a field is typing. */
function Caret({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={`ml-px inline-block h-[1.1em] w-[2px] translate-y-[0.18em] bg-keeper-ink align-baseline ${on ? 'animate-pulse' : 'opacity-0'}`}
    />
  );
}

const CARD_SHADOW = 'shadow-[0_22px_48px_-22px_rgba(33,29,25,0.45)]';

function CardImg({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return (
    <img
      src={src}
      alt={alt}
      width={900}
      height={900}
      loading="lazy"
      decoding="async"
      crossOrigin="anonymous"
      className={`block aspect-square w-full rounded-[8px] object-cover ${className}`}
    />
  );
}

/**
 * The last beat on both doors: a closed card that OPENS. The front is
 * the cover; it swings on its left edge through 180° and its back is
 * the blank inside-left panel, revealing the printed inside-right
 * behind it. Starts centred as a closed card, settles centred as the
 * open spread, then the lime chip lands. Reduced motion: open, still.
 */
function OpenCard({ c, front, inside, at = 0.2, alt }: { c: Clock; front: string; inside: string; at?: number; alt: string }) {
  const open = c.play;
  const T = c.reduced ? 0 : c.base + at;
  const D = c.reduced ? 0 : 1.1;
  return (
    <div className="absolute inset-0 flex items-center justify-center" style={{ perspective: '1600px' }}>
      {/* The spread is two squares wide. Closed, only the cover shows
          (over the right square), so the spread slides left by a
          quarter of its width to keep the closed card centred, then
          slides back as it opens. */}
      <motion.div
        className="relative w-[94%]"
        style={{ aspectRatio: '2 / 1' }}
        initial={from(c, { x: '-25%' })}
        animate={open ? { x: '0%' } : undefined}
        transition={{ delay: T, duration: D, ease: EASE }}
      >
        {/* inside-right: the printed inside, already in place behind the cover */}
        <div className={`absolute right-0 top-0 h-full w-1/2 overflow-hidden rounded-r-[8px] ring-1 ring-keeper-hair ${CARD_SHADOW}`}>
          <CardImg src={inside} alt={`${alt}, the inside`} className="rounded-none" />
        </div>
        {/* the cover: front face is the card front, back face is the
            blank inside-left; hinged on its left edge */}
        <motion.div
          className="absolute left-1/2 top-0 h-full w-1/2"
          style={{ transformOrigin: '0% 50%', transformStyle: 'preserve-3d' }}
          initial={from(c, { rotateY: 0 })}
          animate={open ? { rotateY: -180 } : undefined}
          transition={{ delay: T, duration: D, ease: EASE }}
        >
          <div className={`absolute inset-0 overflow-hidden rounded-[8px] ${CARD_SHADOW}`} style={{ backfaceVisibility: 'hidden' }}>
            <CardImg src={front} alt={alt} className="rounded-none" />
          </div>
          <div
            className="absolute inset-0 rounded-l-[8px] bg-[#FBF8F2] ring-1 ring-keeper-hair"
            style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}
            aria-hidden="true"
          />
        </motion.div>
      </motion.div>
      <ReadyChip c={c} at={at + 1.2} label="Printed and posted" className="absolute bottom-2 left-0" />
    </div>
  );
}

// ── photo door ────────────────────────────────────────────────────────
// The card box inside a beat. Both card beats share it, so step 3's
// card arrives where step 2's stands: the same card, now opened.
//   - The region is the stage below the field (top 28%).
//   - The canvas is a wide box centred on the region, well past the
//     stage on every side, so the open cover is only ever cut by the
//     stage edge, never by the canvas edge (Hero Card rule 1).
//   - CARD_FRAMING sizes the closed card at ~58% of the stage, which
//     is also the inside-right page once open.
const REGION_TOP = '28%';
const CANVAS_BOX = 'pointer-events-none absolute left-[-30%] top-[-20%] h-[140%] w-[160%]';
// Steps 2 and 3 have no box (Aidan 2026-10-30: "2 and 3 look kinda
// weird in a container"): the card stands on the page like the hero
// card, so it can be big. 1.62 puts the closed card at ~62% of the
// stage, its foot and ground shadow just inside the stage's bottom.
const CARD_FRAMING = 1.62;
const CARD_MIN_DIST = 2.2;
const REST_ANGLE = -0.38;
const REST_YAW = -0.12;
/** The open spread sits left of centre (the cover stands out to the
 *  left and toward the camera), so step 3's box sits shifted right,
 *  keeping the spread centred with the inside page big. */
const OPEN_SHIFT = '14%';
/** The open card is turned a touch the other way (right edge away),
 *  so the cover, which stands out toward the camera, foreshortens
 *  instead of flaring: the spread then fits the column with the
 *  inside page as the star. A slightly wider framing eases the
 *  perspective on the cover's near edge. */
const OPEN_YAW = -0.3;
const OPEN_FRAMING = 1.9;

/** The real 3D card in a beat, there from the start: it mounts as
 *  soon as the section is near, and a flat image holds the frame until
 *  the first WebGL frame paints (and stands in for good if WebGL never
 *  does). No motion of its own; interactive=false: an illustration,
 *  not a control. */
function Card3DStage({
  c, open, instantOpen, poster, alt, insideLeftLogo = true, framing = CARD_FRAMING, yaw = REST_YAW,
}: {
  c: Clock; open: boolean; instantOpen?: boolean; poster: React.ReactNode; alt: string; insideLeftLogo?: boolean; framing?: number; yaw?: number;
}) {
  const [ready, setReady] = useState(false);
  return (
    <div className="absolute inset-0" role="img" aria-label={alt}>
      <div className={`absolute inset-0 transition-opacity duration-300 ${ready ? 'opacity-0' : 'opacity-100'}`} aria-hidden="true">
        {poster}
      </div>
      {(c.near || c.play) && (
        <div
          className={`absolute inset-0 transition-opacity duration-300 ${ready ? 'opacity-100' : 'opacity-0'}`}
          style={{ filter: 'drop-shadow(0 24px 32px rgba(33,29,25,0.14))' }}
        >
          <Suspense fallback={null}>
            <Card3DViewer
              frontImageUrl={PHOTO_FRONT}
              insideImageUrl={PHOTO_INSIDE}
              open={open}
              instantOpen={instantOpen}
              interactive={false}
              enableRotate={false}
              enableZoom={false}
              closedAngle={REST_ANGLE}
              restYaw={yaw}
              insideLeftLogo={insideLeftLogo}
              framingMargin={framing}
              minDistance={CARD_MIN_DIST}
              maxDistance={12}
              dprMax={1.5}
              onFirstFrame={() => setReady(true)}
              className="h-full w-full"
            />
          </Suspense>
        </div>
      )}
    </div>
  );
}

/** A flat card for the poster frame, sitting where the 3D card will. */
function FlatCard({ src, alt, className = '' }: { src: string; alt: string; className?: string }) {
  return (
    <div className={`absolute ${className}`}>
      <CardImg src={src} alt={alt} className={`ring-1 ring-keeper-hair ${CARD_SHADOW}`} />
    </div>
  );
}
// Where the closed card sits in the canvas box: centred, ~62% of the
// stage = (1.4 × 0.72 / CARD_FRAMING) / 1.6 of the box's width.
const POSTER_CLOSED = 'left-1/2 top-1/2 w-[38.9%] -translate-x-1/2 -translate-y-1/2';

/** The white input the visitor types into on the real maker: a small
 *  caps label over the typed words, in one white box. The stage has
 *  no box, so this is the one container in the beat (Aidan
 *  2026-10-31: "the text boxes should have a container"). `lead` sits
 *  before the words (step 2's photo of Mum, so the field reads "this
 *  person, in this moment"). Every size is in cqw (the stage is the
 *  container), so the field is the same fraction of the stage at
 *  every width and the card below always has the same room. `full` is
 *  the finished text: it is laid out invisibly underneath so the field
 *  is its final height from the start and never grows as the typing
 *  wraps. */
function Field({ label, lead, text, full, typing, placeholder }: { label: string; lead?: React.ReactNode; text: string; full: string; typing: boolean; placeholder: string }) {
  // On screen from the start, empty with its placeholder, so a step
  // that is waiting its turn reads as "next", not as a blank box.
  return (
    <div className="flex items-center gap-[3.2cqw] rounded-[3.3cqw] border border-keeper-hair bg-white px-[3.9cqw] py-[3cqw] shadow-[0_10px_24px_-18px_rgba(33,29,25,0.45)]">
      {lead}
      <div className="min-w-0 flex-1">
        <p className="text-[2.9cqw] font-semibold uppercase tracking-[0.14em] text-keeper-meta">{label}</p>
        <div className="relative mt-[0.9cqw] text-[4.4cqw] leading-snug text-keeper-ink">
          <span className="invisible" aria-hidden="true">{full}</span>
          <div className="absolute inset-0">
            {text ? <span>{text}</span> : <span className="text-keeper-meta/70">{placeholder}</span>}
            <Caret on={typing} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** 1. Her real selfie fills the stage; a frame draws round her face,
 *  then the likeness check lands. */
function PhotoBeat1({ c }: { c: Clock }) {
  useDoneAt(c, 1.5);
  return (
    <div className="absolute inset-0">
      <motion.img
        src={PHOTO_SOURCE}
        alt="A selfie of Mum"
        width={500}
        height={500}
        loading="lazy"
        decoding="async"
        crossOrigin="anonymous"
        className="absolute inset-0 h-full w-full object-cover"
        initial={from(c, { opacity: 0, scale: 1.04 })}
        animate={c.play ? { opacity: 1, scale: 1 } : undefined}
        transition={tr(c, 0, 0.6)}
      />
      <motion.div
        aria-hidden="true"
        className="absolute left-[29%] top-[15%] h-[44%] w-[39%] rounded-2xl border-2 border-white/95 shadow-[0_0_0_1px_rgba(33,29,25,0.08)]"
        initial={from(c, { opacity: 0, scale: 1.18 })}
        animate={c.play ? { opacity: 1, scale: 1 } : undefined}
        transition={tr(c, 0.5, 0.45)}
      />
      <ReadyChip c={c} at={1.1} label="Good likeness" className="absolute bottom-4 left-4" />
    </div>
  );
}

/** 2. Her photo and the moment, typed on one line, with the finished
 *  card already standing below it on the page: the real card, closed,
 *  resting ajar. Nothing else moves (Aidan 2026-10-30: "just have both
 *  cards already there, no loading spinner"). Photo + words = this
 *  card. */
function PhotoBeat2({ c }: { c: Clock }) {
  const { shown, typing } = useTyped(c, SCENE_TEXT, 0.3, 30);
  useDoneAt(c, 0.3 + typeSecs(SCENE_TEXT, 30) + 0.4);
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-x-0 top-[2%] z-10">
        <Field
          label="The moment"
          lead={
            <img
              src={PHOTO_SOURCE}
              alt=""
              width={500}
              height={500}
              loading="lazy"
              decoding="async"
              crossOrigin="anonymous"
              className="h-[11cqw] w-[11cqw] shrink-0 rounded-[2.2cqw] object-cover ring-1 ring-keeper-hair shadow-[0_6px_14px_-8px_rgba(33,29,25,0.5)]"
            />
          }
          text={shown}
          full={SCENE_TEXT}
          typing={typing}
          placeholder="Where shall we put her?"
        />
      </div>
      <div className="absolute inset-x-0 bottom-0" style={{ top: REGION_TOP }}>
        <div className={CANVAS_BOX}>
          <Card3DStage
            c={c}
            open={false}
            alt="The drawn card, closed: Mum under the Northern Lights"
            poster={<FlatCard src={PHOTO_FRONT} alt="" className={POSTER_CLOSED} />}
          />
        </div>
      </div>
    </div>
  );
}

/** 3. The message types itself (once step 2 has finished) over the
 *  same card already standing OPEN at the inside: the cover out to
 *  the left, the printed inside-right page big. No swing, no reveal:
 *  it rests open, the box shifted right so the spread sits centred.
 *  Nothing crops the cover now, so the inside-left mark stays on. */
function PhotoBeat3({ c }: { c: Clock }) {
  const { shown, typing } = useTyped(c, MESSAGE_TEXT, 0.3, 18);
  useDoneAt(c, 0.3 + typeSecs(MESSAGE_TEXT, 18) + 0.4);
  return (
    <div className="absolute inset-0">
      <div className="absolute inset-x-0 top-[2%] z-10">
        <Field label="Inside" text={shown} full={MESSAGE_TEXT} typing={typing} placeholder="What would you like to say?" />
      </div>
      <div className="absolute inset-x-0 bottom-0" style={{ top: REGION_TOP }}>
        <div className={CANVAS_BOX} style={{ transform: `translateX(${OPEN_SHIFT})` }}>
          <Card3DStage
            c={c}
            open
            instantOpen
            framing={OPEN_FRAMING}
            yaw={OPEN_YAW}
            alt="The card open at the inside, the message set in the card's style"
            poster={<FlatCard src={PHOTO_INSIDE} alt="" className={POSTER_CLOSED} />}
          />
        </div>
      </div>
    </div>
  );
}

// ── maker door ────────────────────────────────────────────────────────
/** 1. Six questions, six answers: the rows fill the stage top to
 *  bottom, each answer landing with its check, then the deal button. */
function MakerBeat1({ c, set }: { c: Clock; set: MakerSet }) {
  const QUESTIONS = set.questions;
  const step = 0.22;
  useDoneAt(c, set.idea ? 1.6 : 0.9 + QUESTIONS.length * step);
  // The Christmas page's one box: the label, the line landing in a box
  // shaped like the page's own, then its button.
  if (set.idea) return (
    <div className="absolute inset-0 flex flex-col justify-center gap-[4%] py-[6%]">
      <motion.span className="text-[12px] font-medium uppercase tracking-[0.1em] text-keeper-meta"
        initial={from(c, { opacity: 0, x: -10 })} animate={c.play ? { opacity: 1, x: 0 } : undefined} transition={tr(c, 0.1, 0.45)}>
        The card idea
      </motion.span>
      <motion.div className="rounded-2xl border border-keeper-hair bg-white px-4 py-3.5 text-[16px] leading-snug text-keeper-ink shadow-sm"
        initial={from(c, { opacity: 0, y: 8 })} animate={c.play ? { opacity: 1, y: 0 } : undefined} transition={tr(c, 0.3, 0.6)}>
        &ldquo;{set.idea}&rdquo;
      </motion.div>
      <motion.div className="self-start rounded-full bg-brand px-4 py-2 text-[13px] font-semibold text-brand-foreground shadow-sm"
        initial={from(c, { opacity: 0, y: 8 })} animate={c.play ? { opacity: 1, y: 0 } : undefined} transition={tr(c, 0.9, 0.5)} aria-hidden="true">
        Design my three cards →
      </motion.div>
    </div>
  );
  return (
    <div className="absolute inset-0 flex flex-col justify-center gap-[2.6%] py-[4%]">
      {QUESTIONS.map((row, i) => (
        <motion.div
          key={row.q}
          className="flex items-center justify-between gap-3 border-b border-keeper-hair/80 pb-[2.6%]"
          initial={from(c, { opacity: 0, x: -10 })}
          animate={c.play ? { opacity: 1, x: 0 } : undefined}
          transition={tr(c, 0.1 + i * step, 0.45)}
        >
          <span className="text-[12px] font-medium uppercase tracking-[0.1em] text-keeper-meta">{row.q}</span>
          <motion.span
            className="inline-flex items-center gap-1.5 rounded-full border border-keeper-hair bg-white px-3 py-1 text-[14px] font-medium text-keeper-ink shadow-sm"
            initial={from(c, { opacity: 0, scale: 0.9 })}
            animate={c.play ? { opacity: 1, scale: 1 } : undefined}
            transition={tr(c, 0.25 + i * step, 0.35)}
          >
            <span className="flex h-[16px] w-[16px] items-center justify-center rounded-full bg-cta text-cta-foreground">
              <Check className="h-[10px] w-[10px]" strokeWidth={3} aria-hidden="true" />
            </span>
            {row.a}
          </motion.span>
        </motion.div>
      ))}
      <motion.div
        className="mt-[3%] self-start rounded-full bg-brand px-4 py-2 text-[13px] font-semibold text-brand-foreground shadow-sm"
        initial={from(c, { opacity: 0, y: 8 })}
        animate={c.play ? { opacity: 1, y: 0 } : undefined}
        transition={tr(c, 0.4 + QUESTIONS.length * step, 0.5)}
        aria-hidden="true"
      >
        Deal my three →
      </motion.div>
    </div>
  );
}

/** 2. The three real fronts deal out of a stack into a fan that fills
 *  the stage, middle on top. */
const FAN = [
  { x: '-40%', rotate: -8, y: 12 },
  { x: '0%', rotate: 0, y: 0 },
  { x: '40%', rotate: 8, y: 12 },
];
function MakerBeat2({ c, set }: { c: Clock; set: MakerSet }) {
  useDoneAt(c, 1.9);
  // The middle card is the one on top. When the next step is "choose
  // one", the pick sits to the side here, so the three steps that follow
  // are not the same picture three times (Aidan 2026-11-19: "a bit
  // samey").
  const order = set.cameo ? [set.pick, ...set.fronts.map((_, i) => i).filter((i) => i !== set.pick)] : set.fronts.map((_, i) => i);
  const fronts = order.map((i) => set.fronts[i]);
  return (
    <div className="absolute inset-0">
      <div className="absolute left-[28%] top-[10%] w-[44%]">
        {fronts.map((src, i) => (
          <motion.div
            key={src}
            className="absolute inset-x-0 top-0"
            style={{ transformOrigin: '50% 120%', zIndex: i === 1 ? 2 : 1 }}
            initial={from(c, { opacity: 0, x: '0%', rotate: 0, y: 24 })}
            animate={c.play ? { opacity: 1, x: FAN[i].x, rotate: FAN[i].rotate, y: FAN[i].y } : undefined}
            transition={tr(c, 0.2 + i * 0.18, 0.8)}
          >
            <CardImg src={src} alt={`Card ${i + 1} of three for ${set.who}`} className={`ring-1 ring-keeper-hair ${CARD_SHADOW}`} />
          </motion.div>
        ))}
      </div>
    </div>
  );
}

/** 3. The picked card opens: cover swings, the inside is already
 *  printed, the chip lands. */
function MakerBeat3({ c, set, front }: { c: Clock; set: MakerSet; /** The cover, when it isn't the picked front as dealt. */ front?: string }) {
  useDoneAt(c, 1.9);
  return <OpenCard c={c} front={front ?? set.fronts[set.pick]} inside={set.inside} alt={set.pickAlt} />;
}

/** The optional photo step (third of four), drawn as a before and after
 *  (Aidan 2026-11-19: "can we get the small original one with arrows
 *  showing transformation?"). Left: the card they picked and the photo
 *  they added, both small. An arrow from each. Right: the engine's redraw
 *  of that card with them in it, big. Same idea, same words, same hand. */
function MakerPhotoBeat({ c, set }: { c: Clock; set: MakerSet }) {
  useDoneAt(c, 2.2);
  if (!set.cameo) return null;
  const small = 'absolute left-0 w-[28%]';
  const caption = 'mt-[1.4cqw] block text-center text-[3cqw] leading-none text-keeper-meta';
  const arrow = 'absolute left-[29.5%] flex h-[7cqw] w-[7cqw] items-center justify-center rounded-full bg-brand-muted text-brand-dark';
  return (
    <div className="absolute inset-0">
      {/* before: the pick as dealt */}
      <motion.div className={`${small} top-[3%]`}
        initial={from(c, { opacity: 0, x: -10 })} animate={c.play ? { opacity: 1, x: 0 } : undefined} transition={tr(c, 0.15, 0.5)}>
        <CardImg src={set.fronts[set.pick]} alt={`${set.pickAlt}, as first drawn`} className={`ring-1 ring-keeper-hair ${CARD_SHADOW}`} />
        <span className={caption}>Your pick</span>
      </motion.div>
      {/* plus: the photo they added */}
      <motion.div className={`${small} top-[49%]`}
        initial={from(c, { opacity: 0, x: -10 })} animate={c.play ? { opacity: 1, x: 0 } : undefined} transition={tr(c, 0.4, 0.5)}>
        <img
          src={set.cameo.photo}
          alt={`The photo of ${set.who} that was added`}
          width={500}
          height={500}
          loading="lazy"
          decoding="async"
          crossOrigin="anonymous"
          className={`block aspect-square w-full rounded-[6px] border-[3px] border-white object-cover ${CARD_SHADOW}`}
        />
        <span className={caption}>Their photo</span>
      </motion.div>
      {/* the arrows: one from each small picture to the result */}
      {['top-[16%]', 'top-[62%]'].map((top, i) => (
        <motion.span key={top} aria-hidden="true" className={`${arrow} ${top}`}
          initial={from(c, { opacity: 0, x: -6 })} animate={c.play ? { opacity: 1, x: 0 } : undefined} transition={tr(c, 0.8 + i * 0.12, 0.4)}>
          <ArrowRight className="h-[4cqw] w-[4cqw]" strokeWidth={2.25} />
        </motion.span>
      ))}
      {/* after: the same card, redrawn with them in it */}
      <motion.div className="absolute left-[39%] top-[6%] w-[61%]"
        initial={from(c, { opacity: 0, scale: 0.96 })} animate={c.play ? { opacity: 1, scale: 1 } : undefined} transition={tr(c, 1.1, 0.7)}>
        <CardImg src={set.cameo.front} alt={`${set.pickAlt}, redrawn with ${set.who} in it`} className={`ring-1 ring-keeper-hair ${CARD_SHADOW}`} />
      </motion.div>
    </div>
  );
}

// ── the section ───────────────────────────────────────────────────────
/** The three-card steps' stage shapes, in order: the question rows, the
 *  fan, the before and after, the open card. */
const MAKER_ASPECT = ['aspect-square', 'aspect-[4/3]', 'aspect-[5/4]', 'aspect-[4/3]'];

function Beat({
  index,
  label,
  body,
  go,
  near,
  framed,
  onDone,
  liRef,
  headFirst = false,
  aspect = 'aspect-square',
  children,
}: {
  index: number;
  label: string;
  body: string;
  go: boolean;
  near: boolean;
  /** A boxed stage (paper ground, hairline, clipped) for a beat that is
   *  a picture, like step 1's photo. Off, the stage is an invisible
   *  square and the beat's objects stand straight on the page. */
  framed: boolean;
  onDone: (i: number) => void;
  liRef: (el: HTMLLIElement | null) => void;
  /** Words above the picture, a numbered badge and a rule between steps
   *  (the three-card pages). See the note where it is used. */
  headFirst?: boolean;
  /** The stage's shape. Square unless the step's picture is wide: with
   *  no box round it, a square stage left dead space under a fan or an
   *  open card. */
  aspect?: string;
  children: (c: Clock) => React.ReactNode;
}) {
  const reduced = !!useReducedMotion();
  const sent = useRef(false);
  const done = useCallback(() => {
    if (sent.current) return;
    sent.current = true;
    onDone(index);
  }, [onDone, index]);
  const c: Clock = { play: go || reduced, near, reduced, base: 0, done };
  const stageBox = `relative ${aspect} w-full [container-type:inline-size] ${
    framed ? 'overflow-hidden rounded-2xl border border-keeper-hair bg-keeper-paper shadow-[0_18px_42px_-30px_rgba(33,29,25,0.3)]' : ''
  }`;
  if (headFirst) {
    // WORDS FIRST (Aidan 2026-11-19, after the boxes came off: "a bit
    // samey and not clear what each section relates to"). With no box, a
    // heading UNDER its picture sat as close to the next step's picture as
    // to its own. So each step now opens with its number and heading, the
    // picture follows directly beneath, and a hairline closes the step on
    // a phone. The heading block has a fixed minimum height from tablet up
    // so the pictures in a row still line up.
    return (
      <li ref={liRef} className={`flex flex-col ${index > 0 ? 'border-t border-keeper-hair pt-8 md:border-0 md:pt-0' : ''}`}>
        <div className="md:min-h-[8.5rem]">
          <div className="flex items-start gap-3">
            <span className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-brand-muted text-[13px] font-semibold tabular-nums text-brand-dark" aria-hidden="true">{index + 1}</span>
            <h3 className="text-[19px] leading-snug text-keeper-ink"><span className="sr-only">Step {index + 1}: </span>{label}</h3>
          </div>
          <p className="mt-2 max-w-[38ch] pl-10 text-[15px] leading-relaxed text-keeper-body">{body}</p>
        </div>
        <div className={`${stageBox} mt-4`}>{children(c)}</div>
      </li>
    );
  }
  return (
    <li ref={liRef} className="flex flex-col">
      {/* The stage: square at every width so the phone sees the same
          composition as the desktop, and the three headings sit on one
          line. Everything inside is absolutely placed so no beat can push
          the column. Framed = a picture in a box; unframed = objects on
          the page (the 3D canvas is transparent, so only the card and its
          ground shadow are visible). */}
      <div
        className={`relative aspect-square w-full [container-type:inline-size] ${
          framed ? 'overflow-hidden rounded-2xl border border-keeper-hair bg-keeper-paper shadow-[0_18px_42px_-30px_rgba(33,29,25,0.3)]' : ''
        }`}
      >
        {children(c)}
      </div>
      <div className="mt-5 flex items-baseline gap-3">
        <span className={`text-[13px] tabular-nums text-keeper-gold ${DISPLAY}`}>{index + 1}</span>
        <h3 className="text-[19px] text-keeper-ink">{label}</h3>
      </div>
      <p className="mt-1.5 max-w-[34ch] text-[15px] leading-relaxed text-keeper-body">{body}</p>
    </li>
  );
}

/**
 * The beats play IN ORDER (Aidan 2026-10-29: "2 should happen, then 3").
 * A beat starts once it is on screen AND the beat before it has
 * finished, unless that earlier beat is off screen: on a phone the
 * steps stack, so by the time step 3 scrolls in, step 2 has usually
 * played already, and if it hasn't (a fast scroll, a jump link) step 3
 * doesn't sit blank waiting for something nobody can see. On desktop
 * all three are on screen together, so they run 1, 2, 3.
 * One IntersectionObserver for the three, so their visibility lands in
 * a single update and the chain can't race.
 */
/** `pairedBelow` tightens the desktop gap to the section that follows
 *  (the photo LP pairs this with its gallery); `cta` is a button the page
 *  supplies, shown under the steps. Both added 2026-11-11. */
export function HowItWorksSection({ door, pairedBelow = false, cta, christmas = false }: { door: Door; pairedBelow?: boolean; cta?: React.ReactNode; /** The Christmas landing page: the ad's Dad set and five questions. */ christmas?: boolean }) {
  const xmas = christmas && door === 'maker';
  const copy = COPY[xmas ? 'makerChristmas' : door];
  const set = MAKER_SETS[xmas ? 'christmas' : 'default'];
  const stages: Array<(c: Clock) => React.ReactNode> =
    door === 'photo'
      ? [(c) => <PhotoBeat1 c={c} />, (c) => <PhotoBeat2 c={c} />, (c) => <PhotoBeat3 c={c} />]
      : copy.beats.length > 3
        // Four beats (the Christmas page): the photo step sits between the
        // pick and the inside, and the card that opens is the one with
        // them in it, so the last two frames are one story.
        ? [(c) => <MakerBeat1 c={c} set={set} />, (c) => <MakerBeat2 c={c} set={set} />,
          (c) => <MakerPhotoBeat c={c} set={set} />, (c) => <MakerBeat3 c={c} set={set} front={set.cameo?.front} />]
        : [(c) => <MakerBeat1 c={c} set={set} />, (c) => <MakerBeat2 c={c} set={set} />, (c) => <MakerBeat3 c={c} set={set} />];
  const n = stages.length;
  const four = n > 3;

  const els = useRef<Array<HTMLLIElement | null>>([]);
  const listEl = useRef<HTMLOListElement | null>(null);
  const [near, setNear] = useState(false);
  const [visible, setVisible] = useState<boolean[]>(() => Array(n).fill(false));
  const [done, setDone] = useState<boolean[]>(() => Array(n).fill(false));
  const [started, setStarted] = useState<boolean[]>(() => Array(n).fill(false));

  useEffect(() => {
    const io = new IntersectionObserver(
      (entries) => {
        setVisible((prev) => {
          const next = [...prev];
          for (const e of entries) {
            const i = els.current.indexOf(e.target as HTMLLIElement);
            if (i >= 0) next[i] = e.isIntersecting;
          }
          return next;
        });
      },
      { threshold: 0.4 },
    );
    els.current.forEach((el) => el && io.observe(el));
    // Warm-up: once the list is within a viewport of the fold, mount
    // the 3D cards (hidden) so they have painted before their beats.
    const warm = new IntersectionObserver(
      (entries) => { if (entries.some((e) => e.isIntersecting)) { setNear(true); warm.disconnect(); } },
      { rootMargin: '100% 0px' },
    );
    if (listEl.current) warm.observe(listEl.current);
    return () => { io.disconnect(); warm.disconnect(); };
  }, []);

  useEffect(() => {
    setStarted((prev) => {
      const next = prev.map((s, i) => s || (visible[i] && (i === 0 || done[i - 1] || !visible[i - 1])));
      return next.some((s, i) => s !== prev[i]) ? next : prev;
    });
  }, [visible, done]);

  const onDone = useCallback((i: number) => {
    setDone((prev) => (prev[i] ? prev : prev.map((d, j) => d || j === i)));
  }, []);

  return (
    <section id="how-it-works" className={`scroll-mt-32 px-6 py-16 md:pt-32 ${pairedBelow ? 'md:pb-16' : 'md:pb-32'}`}>
      <div className="mx-auto max-w-6xl">
        <Rise>
          <p className={EYEBROW}>{copy.eyebrow}</p>
          <h2 className={`mt-3 text-[clamp(30px,4.4vw,44px)] leading-[1.08] [text-wrap:balance] ${DISPLAY}`}>
            {copy.heading}
          </h2>
          <p className="mt-3 max-w-[52ch] text-[17px] leading-[1.6] text-keeper-body">{copy.sub}</p>
        </Rise>
        {/* Four beats sit two by two from tablet up: four across would
            squeeze step 1's rows past its square. */}
        <ol ref={listEl} className={`mt-12 grid md:mt-16 md:gap-8 ${door === 'maker' ? 'gap-6' : 'gap-10'} ${four ? 'md:max-w-4xl md:grid-cols-2 md:gap-y-14' : 'md:grid-cols-3'}`}>
          {copy.beats.map((b, i) => (
            <Beat
              key={b.label}
              index={i}
              label={b.label}
              body={b.body}
              go={started[i]}
              near={near}
              // Only the photo door's first beat is a picture in a box. The
              // three-card beats stand straight on the page, like the photo
              // door's cards (Aidan 2026-11-19: "don't really need
              // containers… remember we removed them?").
              framed={door === 'photo' && i === 0}
              headFirst={door === 'maker'}
              aspect={door === 'maker' ? MAKER_ASPECT[i] : undefined}
              onDone={onDone}
              liRef={(el) => { els.current[i] = el; }}
            >
              {stages[i]}
            </Beat>
          ))}
        </ol>
        {copy.foot && (
          <p className="mt-10 flex items-start gap-2.5 text-[15px] leading-relaxed text-keeper-body md:mt-12">
            <Truck className="mt-0.5 h-4 w-4 shrink-0 text-keeper-gold" strokeWidth={1.75} aria-hidden="true" />
            <span>{copy.foot}</span>
          </p>
        )}
        {cta && <div className="mt-8 md:mt-10">{cta}</div>}
      </div>
    </section>
  );
}
