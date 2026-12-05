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
import type { CatalogueCard } from '@/components/catalogue/rack-wall';

const FRONTS: string[] = [
  "Merry Christmas, Dad. Course open, probably.", // funny
  "Nobody grows a marrow like you.", // lovely
  "Marathon. Mentioned. Again.", // quirky
  "Merry Christmas, Mum. Gin first.", // funny
  "Nobody does darts like you, Dave.", // lovely
  "Cyclist. Lycra. Flat white.", // quirky
  "Merry Christmas, Nan. Alfie still runs this place.", // funny
  "Nobody bakes like you.", // lovely
  "Dad. Golfer. Weather commentator.", // quirky
  "Merry Christmas. Lycra weather again.", // funny
  "Proud of every marathon.", // lovely
  "Grandad. Marrow man. Allotment royalty.", // quirky
  "Merry Christmas, mate. Kebab first, doubles later.", // funny
  "Nan, Alfie picked the best one.", // lovely
];

export const CHRISTMAS_WALL: CatalogueCard[] = FRONTS.map((front_text, i) => ({
  id: -(i + 1),
  front_text,
  imageUrl: `/xmas-wall/${String(i + 1).padStart(2, '0')}.webp?v=2`,
  insideImageUrl: `/xmas-wall/${String(i + 1).padStart(2, '0')}-inside.webp?v=2`,
  published: false,
}));
