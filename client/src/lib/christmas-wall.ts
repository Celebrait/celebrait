// client/src/lib/christmas-wall.ts — the Christmas landing page's wall
//
// Fourteen fronts for /create?occasion=christmas. Rebuilt 2026-11-19
// (Aidan: the carousel should be "a mix of ones with people in the photo
// and also have names on", names on the majority, "it will feel super
// personal"): ten carry the name or word the brief asked for, six have the
// person drawn in, four are plain.
//
// All real engine output. The named ones come from briefs run through the
// production front-word rule (server/scripts/front-word-bench.ts); the
// ones with a person are those cards redrawn by the maker's own "put them
// in it" route (server/scripts/wall-cameo.ts) from portrait photos made
// for the purpose (server/scripts/wall-portraits.ts).
// ⚠️ NOBODY HERE IS REAL: the briefs and the faces are OURS, so the page
// must not call these cards "made for real people" or a customer's (DMCC:
// no invented customers). The label says what is true: each one drawn
// from a few answers.
// Images live in client/public/xmas-wall as WebP. Negative ids: these are
// not catalogue rows and must never collide with one.
//
// INSIDES (2026-11-26). Each front has an inside, <nn>-inside.webp, so a tap
// on the carousel opens the card onto a real message instead of a blank page
// (Aidan: the cards "should not be clickable as there are no insides - unless
// you can create insides for them"; card-drift.tsx only makes a tile a button
// when its card has one). Drawn by the maker's own inside request
// (server/scripts/wall-insides.ts, jobs in wall-insides.christmas.json). The original design notes for these
// fronts were gone, so each inside's colours, lettering and style were written
// down from the front picture itself. The messages and the names signing them
// are OURS, like the names on the fronts: nobody here is real.
// REDRAWN 2026-12-02 (Aidan: "worth updating the carousel ... with the new
// approach?"). The page is one box now and the route puts NO PEOPLE on a
// front, so the six cameo cards above were promising something the box
// won't make, and the old engine's lines were long. All fourteen are now
// the live engine's own output from one typed line each (the quick box's
// "one of each": funny greeting, lovely truth, quirky title), drawn on
// the rich look, picked for a spread of tones and subjects with no two
// neighbours alike. Seven lines: dad/golf, Grandad/marrows, sister/
// marathons, Mum/gin and dog, Dave/darts, husband/lycra, Nan/Alfie, wife/
// baking. The insides are the engine's own inside_text, drawn by
// wall-insides.ts (jobs in wall-insides.christmas.json); the Dear/From
// names are OURS, as before. ?v=2 because the file names are unchanged and
// a cached old front would show old words. The notes above about cameo
// and front-word scripts describe the previous set.
// REDRAWN AGAIN 2026-12-06. The Christmas page now hands its brief to the
// rebuilt /create engine (one director call, three cards with the tone
// chosen per person, a name on every front), so the wall had to show what
// that engine makes or it would be a promise of the old one. All fourteen
// are its real output from one typed brief each (scratchpad xmas-wall.mjs,
// results in marketing/three-tests-2026-12-06/xmas-wall-redraw.json), the
// front picked by slot so the three tones are spread across the wall. Four
// (02 Grandad, 06 Nan, 08 Tom, 11 Jess) went through the engine's own photo
// step from the made-up portraits in marketing/engine-tests/walls/
// portraits, because the new route draws a real person in again. Still
// NOBODY REAL. The insides are the same engine's inside_text drawn by its
// render-inside route. ?v=3 for the same reason as ?v=2.
import type { CatalogueCard } from '@/components/catalogue/rack-wall';

// The front words as one line each (alt text and the open-card title only;
// the picture carries the real lettering).
const FRONTS: string[] = [
  "Dad, Christmas golf report: course still to blame", // 01 Dad: funny
  "Grandad, Even your marrows are having a bigger Christmas than the rest of us", // 02 Grandad: daft · drawn in from a made-up portrait
  "Priya, Merry Christmas, This could have been a text but it arrived as a 4 minute festive voice note", // 03 Priya: daft
  "Mum, Christmas runs to your timetable. Gin at five. No appeals.", // 04 Mum: funny
  "Dave, Even your Christmas jumper knows no fear.", // 05 Dave: cheeky
  "Nan, Alfie says Merry Christmas, and everyone else says yes love", // 06 Nan: cheeky · drawn in from a made-up portrait
  "Mike, 5am. Lycra. Strava. It must be Christmas.", // 07 Mike: cheeky
  "Tom, two Christmas pints in, strictly convinced he's unbelievable", // 08 Tom: cheeky · drawn in from a made-up portrait
  "Claire, No one has ever accidentally just popped into a garden centre with you", // 09 Claire: daft
  "Isla, Santa heard you want a T-Rex for Christmas", // 10 Isla: funny
  "Jess, Christmas, Taylor's Version", // 11 Jess: warm · drawn in from a made-up portrait
  "Raj, Office by day, karaoke icon by night", // 12 Raj: daft
  "Sam, one does not simply improve on your roast potatoes.", // 13 Sam: funny
  "Miss Hughes, You are the Christmas miracle", // 14 Miss Hughes: warm
];

export const CHRISTMAS_WALL: CatalogueCard[] = FRONTS.map((front_text, i) => ({
  id: -(i + 1),
  front_text,
  imageUrl: `/xmas-wall/${String(i + 1).padStart(2, '0')}.webp?v=3`,
  insideImageUrl: `/xmas-wall/${String(i + 1).padStart(2, '0')}-inside.webp?v=3`,
  published: false,
}));
