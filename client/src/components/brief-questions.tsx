// client/src/components/brief-questions.tsx — THE BRIEF, ONE QUESTION AT A TIME
//
// The research maker's questions (who → celebration → age → vibe → one
// thing → can't stand → name), one per screen, as a component with two
// skins: 'landing' (the doorway hero — white pills on paper, so the
// questions swap in place under the headline) and 'studio' (inside the
// builder's panel). Aidan 2026-09-02: "keep the initial journey on one
// page, one question at a time but it changes as they click." The brief
// itself round-trips through the URL (briefToSearch / readBriefFromSearch)
// so refresh, back and the hand-off to /make all carry it.

import { useMemo, useState, useEffect, useRef } from 'react';
import { Check, ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useTypewriter } from '@/hooks/use-typewriter';
import { OCCASION_ICON } from '@/components/studio/steps/recipient-step';
import { OCCASION_OPTIONS, getOccasionLabel } from '@/components/studio/scene-presets';
import { marketId } from '@shared/market';
import { CARD_LANGUAGES, type CardLanguage } from '@shared/sa-languages';
import { cardLanguageAvailable, isCardLanguage } from '@shared/card-language';

/** South Africa (MARKET=ZA, 2026-10-15). The words a South African buyer
 *  uses for their people, and a gentler top register: the engine still
 *  receives 'rude', and in ZA it writes playful, never sweary. */
const ZA = marketId() === 'ZA';

// ── the brief ────────────────────────────────────────────────────────
/** THE FOUR TONES (Aidan 2026-12-01, the simple pipeline): the tones a
 *  buyer would name, not the engine's. 'warm' became 'lovely', 'quirky'
 *  is new, and "One of each" is gone: a buyer who picks Rude wants three
 *  rude options, not one rude card chaperoned by two polite ones. Old
 *  links carrying vibe=warm or vibe=mix are mapped on the way in. */
export type Vibe = 'funny' | 'rude' | 'lovely' | 'quirky';
/** What goes on the front of all three cards (Aidan 2026-09-15: a Dad
 *  card with DAVE across it "kinda weird… they might want Dad there
 *  instead"). 'role' = the relationship word (Dad), 'name' = the first
 *  name, 'none' = no name or relationship word on any front,
 *  'custom' = a few words of the buyer's own ("Big Dave", "Nanny Pat"),
 *  kept in `frontText` so it is never mistaken for their first name
 *  (Aidan 2026-11-19: "they should be able to write anything they want"). */
export type FrontWord = 'role' | 'name' | 'custom' | 'none';
/** Short on purpose: it rides on all three fronts beside our own line. A
 *  whole headline of the buyer's own is a different product (lab first). */
export const FRONT_TEXT_MAX = 25;
export interface Brief {
  who: string; gender: 'him' | 'her' | null; occasion: string; age: string;
  vibe: Vibe; thing: string; cant: string; name: string; front: FrontWord;
  /** The buyer's own words for the front, when `front` is 'custom'. */
  frontText: string;
  /** The card's language (ZA only, 2026-10-16). Always 'en' in GB. */
  lang: CardLanguage;
}
export const emptyBrief = (): Brief => ({ who: '', gender: null, occasion: '', age: '', vibe: 'funny', thing: '', cant: '', name: '', front: 'none', frontText: '', lang: 'en' });
/** The languages this occasion can be written in (ZA). English first, always. */
export const languagesFor = (occasion: string) => (ZA ? CARD_LANGUAGES.filter((l) => cardLanguageAvailable(l.id, occasion)) : CARD_LANGUAGES.filter((l) => l.id === 'en'));
/** The language the engine is asked for: the buyer's choice when this
 *  occasion offers it, English otherwise (or in GB). */
export const briefLanguage = (b: Pick<Brief, 'lang' | 'occasion'>): CardLanguage => (ZA && cardLanguageAvailable(b.lang, b.occasion) ? b.lang : 'en');
/** The literal word the engine may set on the front, or nothing. */
export function frontWordOf(b: Pick<Brief, 'who' | 'name' | 'front'> & { frontText?: string }): string | undefined {
  if (b.front === 'role') return NAME_LIKE.has(b.who.trim()) ? b.who.trim() : undefined;
  if (b.front === 'name') return b.name.trim() || undefined;
  if (b.front === 'custom') return (b.frontText ?? '').trim().slice(0, FRONT_TEXT_MAX) || undefined;
  return undefined;
}

export const VIBE_LABEL: Record<Vibe, string> = { funny: 'Funny', rude: ZA ? 'Playful' : 'Rude', lovely: 'Lovely', quirky: 'Quirky' };
/** Customer-facing labels. "Rude", not "Cheeky" (Aidan 2026-11-24): the
 *  tile switches on proper swearing, and "Cheeky" undersold it. The swear
 *  is printed in full now, never starred (Aidan 2026-12-01: asterisks in
 *  a headline font looked like a text message). */
const VIBE_META: Record<Vibe, { label: string; sub: string }> = {
  funny: { label: 'Funny', sub: 'the laugh, kindly meant' },
  rude: ZA ? { label: 'Playful', sub: 'light teasing, kindly meant' } : { label: 'Rude', sub: 'proper swearing, printed in full' },
  lovely: { label: 'Lovely', sub: 'heartfelt, the kind they keep' },
  quirky: { label: 'Quirky', sub: 'dry, odd, slightly off' },
};
/** The vibe sub-lines, for pages that draw their own vibe tiles (/make's re-deal). */
export const VIBE_SUB: Record<Vibe, string> = { funny: VIBE_META.funny.sub, rude: VIBE_META.rude.sub, lovely: VIBE_META.lovely.sub, quirky: VIBE_META.quirky.sub };
/** "Mum" in GB, "Mom" in ZA: for example copy. */
export const MUM_WORD = ZA ? 'Mom' : 'Mum';
export const VIBES: Vibe[] = ['funny', 'rude', 'lovely', 'quirky'];
/** Old links and saved drafts: the retired values land on their nearest tone. */
export const vibeFrom = (v: string | null | undefined): Vibe =>
  v === 'warm' ? 'lovely' : v === 'rude' || v === 'lovely' || v === 'quirky' ? v : 'funny';
// Wife, Husband, Girlfriend, Boyfriend, Auntie, Uncle and Cousin added
// 2026-11-19 (Aidan: "the recipients selector needs more… my mate
// mentioned husband wife"): the list had "Partner" and nothing else for
// the person most cards are bought for. Partners sit straight after the
// parents, where people look first.
const GB_RECIPIENTS: Array<{ label: string; implies?: 'him' | 'her' }> = [
  { label: 'Mum', implies: 'her' }, { label: 'Dad', implies: 'him' },
  { label: 'Wife', implies: 'her' }, { label: 'Husband', implies: 'him' },
  { label: 'Girlfriend', implies: 'her' }, { label: 'Boyfriend', implies: 'him' },
  { label: 'Partner' },
  { label: 'Nan', implies: 'her' }, { label: 'Grandad', implies: 'him' },
  { label: 'Sister', implies: 'her' }, { label: 'Brother', implies: 'him' },
  { label: 'Daughter', implies: 'her' }, { label: 'Son', implies: 'him' },
  { label: 'Granddaughter', implies: 'her' }, { label: 'Grandson', implies: 'him' },
  { label: 'Auntie', implies: 'her' }, { label: 'Uncle', implies: 'him' },
  { label: 'Niece', implies: 'her' }, { label: 'Nephew', implies: 'him' },
  { label: 'Cousin' },
  { label: 'Best mate' }, { label: 'Friend' },
  { label: 'Colleague' }, { label: 'Someone else' },
];
const ZA_RECIPIENTS: Array<{ label: string; implies?: 'him' | 'her' }> = [
  { label: 'Mom', implies: 'her' }, { label: 'Dad', implies: 'him' },
  { label: 'Ouma', implies: 'her' }, { label: 'Oupa', implies: 'him' },
  { label: 'Gogo', implies: 'her' }, { label: 'Granny', implies: 'her' },
  { label: 'Grandpa', implies: 'him' },
  { label: 'Sister', implies: 'her' }, { label: 'Brother', implies: 'him' },
  { label: 'Daughter', implies: 'her' }, { label: 'Son', implies: 'him' },
  { label: 'Wife', implies: 'her' }, { label: 'Husband', implies: 'him' },
  { label: 'Partner' }, { label: 'Friend' },
  { label: 'Colleague' }, { label: 'Someone else' },
];
export const RECIPIENTS = ZA ? ZA_RECIPIENTS : GB_RECIPIENTS;
const AMBIGUOUS = new Set(['Partner', 'Cousin', 'Best mate', 'Friend', 'Colleague', 'Someone else']);
/** The relations people use AS a name ("How old is Mum?"). Every other
 *  chip is a role and needs "your" in front of it — "How old is
 *  Partner?" read as a bug (Aidan 2026-09-09). */
const NAME_LIKE = new Set(ZA ? ['Mom', 'Dad', 'Ouma', 'Oupa', 'Gogo', 'Granny', 'Grandpa'] : ['Mum', 'Dad', 'Nan', 'Grandad']);
/** The recipient as a phrase that fits inside a sentence: their first
 *  name if we have it, else "Mum" / "your partner" / "them". */
export function whoPhrase(b: Pick<Brief, 'who' | 'name'>): string {
  const name = b.name.trim();
  if (name) return name;
  const who = b.who.trim();
  if (!who || who === 'Someone else') return 'them';
  return NAME_LIKE.has(who) ? who : `your ${who.toLowerCase()}`;
}
/** "Linda's" / "Mum's" / "your partner's" / "their". */
export function whoPossessive(b: Pick<Brief, 'who' | 'name'>): string {
  const p = whoPhrase(b);
  return p === 'them' ? 'their' : `${p}${p.endsWith('s') ? '’' : '’s'}`;
}
/** True when the phrase is a name (or used as one), so a UI may style it
 *  as a name rather than a plain role. */
export function whoIsName(b: Pick<Brief, 'who' | 'name'>): boolean {
  return !!b.name.trim() || NAME_LIKE.has(b.who.trim());
}
/** A deliberate mix of short and long — a word works, and so does a whole little story. */
/** Example answers for "What's their thing?", typed out one after
 *  another (Aidan 2026-09-08: "typing animation, varying lengths, decided
 *  by recipient"). Deliberately mixed in length — two words to a whole
 *  clause — so the shape says "anything goes". Keyed by the recipient
 *  chip; unknown / "Someone else" gets the general set. */
const THING_EXAMPLES: Record<string, string[]> = {
  Mum: ['her allotment', 'Strictly and a glass of prosecco', 'the garden centre, every single weekend', 'sea swimming, all year round'],
  // Air fryer FIRST, golf gone (mobile audit 2026-11-27): the Christmas
  // ad's whole opening mocks the golf-and-beer Dad card, then types "his
  // air fryer" — and the first example this box used to type was "his
  // golf handicap". The page should finish the ad's sentence, not argue
  // with it.
  Dad: ['his air fryer, obviously', 'Liverpool, since 1977', 'the shed, and everything in it', 'a barbecue in any weather'],
  Nan: ['bingo Tuesdays', 'her roses', 'Corrie, never missed an episode', 'the best Sunday roast in the county'],
  Grandad: ['the allotment', 'crosswords and a strong tea', 'his old Triumph, still running', 'telling the same joke since 1985'],
  Sister: ['Ibiza with the girls in June', 'true crime podcasts', 'her new flat in Manchester', 'oat lattes and yoga'],
  Brother: ['Man United', 'FIFA until 3am', 'his first marathon in April', 'the campervan'],
  Daughter: ['just passed her driving test', 'Taylor Swift', 'her first year at uni', 'horses, always horses'],
  Son: ['Minecraft', 'his first job at the garage', 'Arsenal, sadly', 'skateboarding'],
  Granddaughter: ['a Barbie-themed party', 'unicorns', 'her first day at big school', 'gymnastics on Saturdays'],
  Grandson: ['Toy Story', 'dinosaurs, all of them, by name', 'football boots for Christmas', 'Lego, everywhere'],
  Niece: ['her ballet exam', 'Harry Potter', 'the new puppy', 'baking with Nan'],
  Nephew: ['Pokémon cards', 'his new bike', 'Spider-Man', 'the school play'],
  Wife: ['wild swimming', 'our trip to Lisbon', 'the dog she loves more than me', 'her book club, and its wine'],
  Husband: ['30 years of questionable golf', 'his coffee machine', 'the shed he calls an office', 'terrible puns'],
  Girlfriend: ['her houseplants, all 40 of them', 'our first holiday in Greece', 'true crime podcasts', 'stealing my hoodies'],
  Boyfriend: ['five-a-side on Thursdays', 'his trainers', 'our first flat', 'the PlayStation'],
  Partner: ['30 years of questionable golf', 'our trip to Lisbon', 'the dog we talk about more than each other', 'terrible puns'],
  Auntie: ['her garden', 'a cruise every spring', 'the best trifle in the family', 'bingo with the girls'],
  Uncle: ['his vinyl collection', 'fishing', 'the pub quiz', 'the same joke every Christmas'],
  Cousin: ['festivals every summer', 'her new puppy', 'the family group chat', 'Sunday league'],
  'Best mate': ['that stag do in Prague', 'the Sunday league', 'the air fryer obsession', 'twenty years of bad decisions'],
  Friend: ['wild swimming', 'the book club', 'Ibiza with the girls in June', 'the pub quiz, every Thursday'],
  Colleague: ['the office coffee machine', 'the spreadsheets', 'retiring after 25 years', 'the Friday quiz'],
};
const THING_EXAMPLES_DEFAULT = ['fishing', 'just passed her driving test', 'Man United', 'a Barbie-themed party', 'her allotment', 'Ibiza with the girls in June', 'Toy Story', '30 years of questionable golf'];
const ZA_THING_EXAMPLES: Record<string, string[]> = {
  Mom: ['her garden', 'Sunday lunch for the whole family', 'her book club', 'walks on the beach, every morning'],
  Dad: ['the braai, every weekend', 'fishing at the dam', 'his old bakkie, still running', 'the rugby, never misses a game'],
  Ouma: ['baking rusks', 'her roses', 'crosswords and a strong coffee', 'the grandchildren, all of them'],
  Oupa: ['his vegetable garden', 'telling the same stories', 'the cricket on the radio', 'fixing things in the garage'],
  Gogo: ['her church choir', 'cooking for everyone', 'her garden', 'the grandchildren, all of them'],
  Granny: ['knitting for the grandchildren', 'her roses', 'baking on Sundays', 'a good cup of tea'],
  Grandpa: ['his vegetable garden', 'the cricket', 'fishing', 'crosswords in the morning'],
  Sister: ['her new flat in Cape Town', 'yoga and flat whites', 'true crime podcasts', 'a road trip with the girls'],
  Brother: ['the Bokke', 'gaming until 3am', 'his first marathon', 'mountain biking'],
  Daughter: ['just passed her driving test', 'Taylor Swift', 'her first year at varsity', 'horses, always horses'],
  Son: ['gaming', 'his first job', 'soccer on Saturdays', 'skateboarding'],
  Wife: ['our trip to Mozambique', 'her garden', 'a good book and a quiet morning', 'the dogs'],
  Husband: ['his golf', 'the braai', 'fishing trips with the guys', 'the rugby'],
  Partner: ['hiking on weekends', 'our trip to the Drakensberg', 'the dog we talk about more than each other', 'terrible puns'],
  Friend: ['trail running', 'the book club', 'a road trip up the coast', 'the quiz night, every Thursday'],
  Colleague: ['the office coffee machine', 'the spreadsheets', 'retiring after 25 years', 'the Friday braai'],
};
const ZA_THING_EXAMPLES_DEFAULT = ['fishing', 'just passed her driving test', 'the Bokke', 'her garden', 'hiking on weekends', 'baking rusks', 'gaming', '30 years of questionable golf'];
const thingExamplesFor = (who: string): string[] => (ZA ? ZA_THING_EXAMPLES[who] ?? ZA_THING_EXAMPLES_DEFAULT : THING_EXAMPLES[who] ?? THING_EXAMPLES_DEFAULT);
/** The studio's occasion picker: four up front, the rest behind More, and Other as free text. */
const PRIMARY_OCCASIONS: readonly string[] = ['birthday', 'christmas', 'anniversary', 'wedding'];
export function readBriefFromSearch(search: string): Brief {
  const q = new URLSearchParams(search);
  const who = q.get('who') ?? '';
  const g = q.get('gender');
  const v = q.get('vibe') ?? '';
  const f = q.get('front');
  const name = (q.get('name') ?? '').slice(0, 40);
  return {
    who,
    gender: g === 'him' || g === 'her' ? g : (RECIPIENTS.find((r) => r.label === who)?.implies ?? null),
    occasion: (q.get('occasion') ?? '').toLowerCase().slice(0, 40),
    age: (q.get('age') ?? '').replace(/\D/g, '').slice(0, 3),
    vibe: vibeFrom(v),
    thing: (q.get('thing') ?? '').slice(0, 160),
    cant: (q.get('cant') ?? '').slice(0, 60),
    name,
    front: f === 'role' || f === 'name' || f === 'none' || f === 'custom' ? f : defaultFront(who, name),
    frontText: (q.get('ft') ?? '').slice(0, FRONT_TEXT_MAX),
    lang: ZA && isCardLanguage(q.get('lang')) ? (q.get('lang') as CardLanguage) : 'en',
  };
}
/** Mum/Dad/Nan/Grandad (ZA: Mom/Dad/Ouma/Oupa/Gogo/Granny/Grandpa) lead with the word itself; anyone else leads
 *  with the name if we have one, else nothing. */
export const defaultFront = (who: string, name: string): FrontWord => (NAME_LIKE.has(who.trim()) ? 'role' : name.trim() ? 'name' : 'none');
export function briefToSearch(b: Brief): string {
  const q = new URLSearchParams();
  if (b.who) q.set('who', b.who);
  if (b.gender) q.set('gender', b.gender);
  if (b.occasion) q.set('occasion', b.occasion);
  if (b.age) q.set('age', b.age);
  if (b.vibe !== 'funny') q.set('vibe', b.vibe);
  if (b.thing) q.set('thing', b.thing);
  if (b.cant) q.set('cant', b.cant);
  if (b.name) q.set('name', b.name);
  if (b.front !== defaultFront(b.who, b.name)) q.set('front', b.front);
  if (b.front === 'custom' && b.frontText.trim()) q.set('ft', b.frontText.trim());
  if (ZA && b.lang && b.lang !== 'en') q.set('lang', b.lang);
  return q.toString();
}
export const ageOf = (b: Brief): number | null => { const n = parseInt(b.age, 10); return Number.isInteger(n) && n >= 1 && n <= 110 ? n : null; };
export const isKidBrief = (b: Brief) => { const a = ageOf(b); return a !== null && a < 18; };
const isKnownOccasion = (o: string) => (OCCASION_OPTIONS as readonly string[]).includes(o);
export function occasionLabelFor(b: Brief): string {
  if (b.occasion === 'birthday' || !b.occasion) { const a = ageOf(b); return a ? `${a}th Birthday` : 'Birthday'; }
  return isKnownOccasion(b.occasion) ? getOccasionLabel(b.occasion) : b.occasion.trim();
}
/** Enough to generate: who, and a real occasion. */
/** ── THE QUICK IDEA (Aidan 2026-12-02: "just land and have a screen where
 *  they can just quickly type... forget age, forget vibe... cut the BS").
 *  One free line ("my dad, golf mad, moans about the weather") becomes a
 *  brief the rest of the route already understands: who it's for read out
 *  of their words, the tone Funny unless they ask for another, and the
 *  whole line as their thing. Deterministic on purpose: no model call
 *  before the one that writes the cards. */
const IDEA_WHO: Array<[RegExp, string, 'him' | 'her' | null]> = [
  [/\b(mum|mam|mom|mummy|mother)\b/i, 'Mum', 'her'], [/\b(dad|daddy|father)\b/i, 'Dad', 'him'],
  [/\b(nan|nanna|nana|nanny|gran|granny|grandma)\b/i, 'Nan', 'her'], [/\b(grandad|grandpa|grampa|grandfather)\b/i, 'Grandad', 'him'],
  [/\b(wife)\b/i, 'Wife', 'her'], [/\b(husband|hubby)\b/i, 'Husband', 'him'],
  [/\b(girlfriend)\b/i, 'Girlfriend', 'her'], [/\b(boyfriend)\b/i, 'Boyfriend', 'him'], [/\b(partner|other half)\b/i, 'Partner', null],
  [/\b(sister|sis)\b/i, 'Sister', 'her'], [/\b(brother|bro)\b/i, 'Brother', 'him'],
  [/\b(daughter)\b/i, 'Daughter', 'her'], [/\b(son)\b/i, 'Son', 'him'],
  [/\b(granddaughter)\b/i, 'Granddaughter', 'her'], [/\b(grandson)\b/i, 'Grandson', 'him'],
  [/\b(auntie|aunty|aunt)\b/i, 'Auntie', 'her'], [/\b(uncle)\b/i, 'Uncle', 'him'],
  [/\b(niece)\b/i, 'Niece', 'her'], [/\b(nephew)\b/i, 'Nephew', 'him'], [/\b(cousin)\b/i, 'Cousin', null],
  [/\b(best mate|bestie|best friend|bff)\b/i, 'Best mate', null], [/\b(mate|pal|friend)\b/i, 'Friend', null],
  [/\b(colleague|boss|workmate|coworker)\b/i, 'Colleague', null],
];
/** The tone a quick idea asks for IN WORDS, or null when it names none.
 *  Null is the common case and means one of each (funny, lovely, quirky)
 *  on /make (Aidan 2026-12-02: "one of each is best, skip rude"); a
 *  buyer who writes "can swear" or "something soppy" gets what they
 *  wrote, on all three. */
export function ideaTone(text: string): Vibe | null {
  if (/\b(rude|swear\w*|filthy|sweary|fuck\w*|shit\w*|bollocks|cheeky)\b/i.test(text)) return 'rude';
  if (/\b(soppy|lovely|sweet|heartfelt|emotional|sentimental|loving|romantic|warm)\b/i.test(text)) return 'lovely';
  if (/\b(quirky|weird|odd|strange|surreal|dry)\b/i.test(text)) return 'quirky';
  return null;
}

/** THEIR NAME, when the idea gives one (Aidan 2026-12-02: "Definitely put
 *  a name if it's mentioned"). "My brother Tom. Fishing..." drew three
 *  cards and none said Tom: the box had nowhere to put a name, so the
 *  engine never knew it was one. It goes in as the questions' "Their
 *  name" answer does, and the engine's own check then holds at least one
 *  front to it.
 *  Only where a name sits: straight after the relation ("my brother Tom",
 *  "best mate, Dave") or leading as "Tom, my brother". Anything else in
 *  the line is the story: "Nan and her terrier, Alfie" is the dog, "Best
 *  mate, West Brom" is the club (two capitals in a row = a place or a
 *  team, never a first name here). A capitalised word is taken unless it
 *  is an ordinary word that starts a clause; a lower-case one ("my brother
 *  tom", phone typing) only when it is a common first name, since "my
 *  brother fishing" must never print Fishing on a card. */
const NOT_A_NAME = new Set(('the a an and or but who whose which that this he she they him her his hers their it its is was has had does did '
  + 'loves love likes like lives plays runs always never still just really obsessed mad big huge total proper absolute '
  + 'golf football rugby cricket fishing running cycling gin wine beer tea coffee dog dogs cat cats christmas xmas birthday '
  + 'in on at of for from with to by about my our your can cant can\'t will would should could mum dad nan grandad').split(' '));
const COMMON_NAMES = new Set(('tom thomas dave david dan daniel sam samuel ben benjamin jack james jim jamie joe joseph john jon jonny mark matt matthew mike michael '
  + 'paul pete peter phil rob robert bob rich richard steve steven stephen chris christopher andy andrew alex adam ali alan alfie archie '
  + 'charlie harry harrison henry olly oliver ollie george fred freddie leo luke liam lewis kev kevin gary gaz graham ian iain neil nick '
  + 'nathan noah oscar owen ryan sean shaun simon stuart stu tony toby will william billy craig darren dean jason jake josh joshua karl lee '
  + 'martin nigel ray ron ronnie roy russ scott terry tim tommy wayne frank ted teddy stan bert ken keith colin derek barry brian '
  + 'sarah sara kate katie kat emma emily em amy amelia anna hannah hayley holly jess jessica jo joanne jen jenny lucy lou louise laura '
  + 'lisa liz lizzie beth bethany becky rebecca rachel rach claire clare chloe ellie eleanor ella grace gemma georgia helen jade jane '
  + 'julie karen kim kirsty leanne lily linda lorraine lydia maddie maisie megan meg mia millie molly nat natalie nicola nikki olivia '
  + 'pam penny phoebe poppy rose rosie ruby ruth sally sam sophie soph sue susan tash tasha tracy val vicky victoria wendy zoe '
  + 'ann anne annie bev carol caroline cath catherine charlotte debbie dee diane donna elaine eve evie fiona freya gill gillian '
  + 'jackie jan janet jean jill joan judy kath kathy maggie margaret mary maureen pat patricia sandra shirley sheila trish').split(' '));
const RELATION_THEN_NAME = /\b(?:mum|mam|mom|mummy|mother|dad|daddy|father|nan|nanna|nana|nanny|gran|granny|grandma|grandad|grandpa|grampa|grandfather|wife|husband|hubby|girlfriend|boyfriend|partner|other half|sister|sis|brother|bro|daughter|son|granddaughter|grandson|auntie|aunty|aunt|uncle|niece|nephew|cousin|best mate|bestie|best friend|bff|mate|pal|friend|colleague|boss|workmate|coworker)\b,?\s+([A-Za-z][a-z'’]{1,14})(\s+[A-Z][a-z]+)?/;
export function ideaName(text: string): string | null {
  const ok = (w: string): string | null => {
    const bare = w.replace(/['’]s$/i, '');
    const lower = bare.toLowerCase();
    if (bare.length < 2 || NOT_A_NAME.has(lower)) return null;
    if (/^[A-Z]/.test(bare) || COMMON_NAMES.has(lower)) return bare[0].toUpperCase() + bare.slice(1);
    return null;
  };
  const lead = /^\s*([A-Z][a-z'’]{1,14}),?\s+(?:my|our)\b/.exec(text);
  if (lead) { const n = ok(lead[1]); if (n) return n; }
  const m = RELATION_THEN_NAME.exec(text);
  if (!m || m[2]) return null; // "West Brom": two capitals is a place or a team
  return ok(m[1]);
}

export function briefFromIdea(idea: string, occasion: string): Brief {
  const text = idea.trim().slice(0, 160);
  // The earliest relation named wins: people lead with who it's for ("my
  // dad, golf mad..."), and anyone mentioned later is part of the story.
  let best: { at: number; who: string; g: 'him' | 'her' | null } | null = null;
  for (const [re, who, g] of IDEA_WHO) {
    const m = re.exec(text);
    if (m && (best === null || m.index < best.at)) best = { at: m.index, who, g };
  }
  let g = best?.g ?? null;
  if (!g && /\b(she|her|hers)\b/i.test(text)) g = 'her';
  else if (!g && /\b(he|him|his)\b/i.test(text)) g = 'him';
  // The tone field needs a value; /make asks for one of each when the
  // idea names none (see ideaTone).
  const vibe: Vibe = ideaTone(text) ?? 'funny';
  const who = best?.who ?? 'Someone else';
  // A name they typed goes on the front over the role word: "my dad
  // Dave" is Dave on the card, as the questions' name answer would be.
  const name = ideaName(text);
  return { ...emptyBrief(), who, gender: g, occasion, vibe, thing: text, name: name ?? '', front: name ? 'name' : defaultFront(who, '') };
}

export const isBriefComplete = (b: Brief) => b.who.trim().length > 0 && b.occasion.trim().length > 0 && b.occasion !== 'other';

export type QuestionKey = 'who' | 'occasion' | 'age' | 'vibe' | 'interest' | 'dislike' | 'name';
/** The research maker's order; occasion after who; age on EVERY
 *  occasion (Aidan 2026-09-03: it arms the kids register and switches
 *  Rude off under 18, which matters at Christmas as much as a
 *  birthday); dislike only when there's humour to feed. */
export function questionsFor(b: Brief, askDislike = false): QuestionKey[] {
  // 'dislike' is not a step of its own (Aidan 2026-09-06), and the
  // pop-up that asked it instead is gone too (2026-11-19): customers are
  // not asked for a dislike at all.
  // /demo can still ask it as its own page (Aidan 2026-09-16).
  const q: QuestionKey[] = askDislike ? ['who', 'occasion', 'age', 'vibe', 'interest', 'dislike', 'name'] : ['who', 'occasion', 'age', 'vibe', 'interest', 'name'];
  void b;
  return q;
}

// ── two skins ────────────────────────────────────────────────────────
type Skin = 'landing' | 'studio';
const SKIN = {
  landing: {
    h1: 'text-[17px] font-medium text-keeper-ink',
    sub: 'mt-1 text-[14px] text-keeper-body',
    chip: (on: boolean) => `rounded-full border px-4 py-2.5 text-[15px] font-medium shadow-[0_1px_2px_rgba(33,29,25,0.05)] transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-keeper-gold ${on ? 'border-keeper-gold bg-keeper-gold-wash text-keeper-gold-deep' : 'border-keeper-hair bg-white/80 text-keeper-ink hover:border-keeper-gold hover:bg-keeper-gold-wash hover:text-keeper-gold-deep'}`,
    tile: (on: boolean) => `relative flex items-center gap-3 text-left p-3 rounded-xl border transition-colors ${on ? 'border-keeper-gold bg-keeper-gold-wash' : 'border-keeper-hair bg-white/80 hover:border-keeper-gold'}`,
    tileIcon: (on: boolean) => `flex items-center justify-center w-9 h-9 rounded-lg shrink-0 ${on ? 'bg-keeper-gold text-white' : 'bg-keeper-gold-wash text-keeper-gold'}`,
    tick: 'ml-auto w-5 h-5 rounded-full bg-keeper-gold text-white flex items-center justify-center shrink-0',
    input: 'h-12 rounded-full border-keeper-hair bg-white/90 px-4 text-[15px] focus-visible:border-keeper-gold focus-visible:ring-keeper-gold/20',
    textarea: 'block w-full min-h-[112px] resize-none rounded-2xl border border-keeper-hair bg-white/90 px-4 py-3 text-[15px] leading-relaxed text-keeper-ink placeholder:text-keeper-meta focus-visible:outline-none focus-visible:border-keeper-gold focus-visible:ring-2 focus-visible:ring-keeper-gold/20',
    helper: 'mt-2 text-[12.5px] text-keeper-meta',
    next: 'inline-flex items-center gap-1.5 rounded-full bg-keeper-ink px-5 py-2.5 text-sm font-semibold text-keeper-paper transition-colors hover:bg-black disabled:opacity-40 disabled:pointer-events-none',
    done: 'inline-flex items-center gap-2 rounded-full bg-keeper-ink px-5 py-2.5 text-sm font-semibold text-keeper-paper transition-colors hover:bg-black disabled:opacity-40 disabled:pointer-events-none',
    doneIcon: 'h-4 w-4 text-cta',
    back: 'inline-flex items-center gap-1 text-sm text-keeper-meta transition-colors hover:text-keeper-ink',
    skip: 'text-sm text-keeper-meta underline decoration-keeper-hair underline-offset-4 transition-colors hover:text-keeper-ink',
    dotOn: 'w-6 bg-keeper-gold', dotOff: 'w-1.5 bg-keeper-hair',
    warn: 'mt-2 text-xs font-medium text-accent-red-dark',
  },
  studio: {
    h1: 'text-xl sm:text-2xl font-display font-bold tracking-[-0.015em] text-keeper-ink',
    sub: 'mt-1 text-sm text-keeper-body',
    chip: (on: boolean) => `rounded-full px-3 py-1.5 text-[12.5px] font-medium transition-colors ${on ? 'bg-brand text-brand-foreground' : 'bg-stone-100 text-keeper-body hover:bg-stone-200'}`,
    tile: (on: boolean) => `relative flex items-center gap-3 text-left p-3 rounded-xl border-2 transition-all ${on ? 'border-brand bg-brand-muted shadow-sm' : 'border-keeper-hair hover:border-brand hover:bg-brand-muted/40 bg-white'}`,
    tileIcon: (on: boolean) => `flex items-center justify-center w-9 h-9 rounded-lg shrink-0 transition-colors ${on ? 'bg-brand text-brand-foreground' : 'bg-keeper-gold-wash text-keeper-gold'}`,
    tick: 'ml-auto w-5 h-5 rounded-full bg-brand text-brand-foreground flex items-center justify-center shrink-0 shadow-sm',
    input: 'text-base border-brand-light focus-visible:border-brand focus-visible:ring-brand/20',
    textarea: 'block w-full min-h-[112px] resize-none rounded-xl border border-brand-light bg-white px-3.5 py-3 text-base leading-relaxed text-keeper-ink placeholder:text-keeper-meta focus-visible:outline-none focus-visible:border-brand focus-visible:ring-2 focus-visible:ring-brand/20',
    helper: 'mt-1.5 text-[11px] text-keeper-meta',
    next: 'inline-flex items-center gap-1.5 rounded-full bg-go px-5 py-2.5 text-sm font-semibold text-go-foreground transition-colors hover:bg-go-hover disabled:opacity-50 disabled:pointer-events-none',
    done: 'inline-flex items-center justify-center gap-2 bg-cta hover:bg-cta-hover text-cta-foreground rounded-full px-5 py-2.5 text-sm font-semibold transition-colors shadow-sm disabled:opacity-50 disabled:pointer-events-none',
    doneIcon: 'w-4 h-4',
    back: 'inline-flex items-center gap-1 text-sm text-keeper-body hover:text-keeper-ink',
    skip: 'text-sm text-brand hover:text-brand-dark underline underline-offset-4',
    dotOn: 'w-6 bg-brand', dotOff: 'w-1.5 bg-stone-200',
    warn: 'mt-2 text-xs font-medium text-accent-red-dark',
  },
} as const;

interface BriefQuestionsProps {
  brief: Brief;
  onChange: (b: Brief) => void;
  /** The last question's button — fires with the finished brief. */
  onDone: (b: Brief) => void;
  skin: Skin;
  /** Which question to open on (e.g. 1 when "who" arrived answered). */
  initialStep?: number;
  doneLabel?: string;
  /** The landing hero keeps the lead short; the studio panel can breathe. */
  compact?: boolean;
  /** Fires whenever the open question changes — lets a page draw its own
   *  progress (the step chips on /make). */
  onStepChange?: (index: number, questions: QuestionKey[]) => void;
  /** A page-driven jump (tapping a done chip). Changes are honoured once each. */
  jumpTo?: number | null;
  /** Hide the built-in dots when the page draws progress itself. */
  hideDots?: boolean;
  /** Questions and answers only — no helper copy. For /demo, where the
   *  screen is filmed (Aidan 2026-09-15: "drop all sub-copy… keep clean");
   *  the real pages keep their helper copy (2026-09-16). */
  minimal?: boolean;
  /** Ask "anything they can't stand?" as its own page after their thing. */
  askDislike?: boolean;
  /** Questions answered before the screen (the demo builder sets them). */
  hide?: QuestionKey[];
}

export function BriefQuestions({ brief, onChange, onDone, skin, initialStep = 0, doneLabel = 'Design my three cards', compact = false, onStepChange, jumpTo = null, hideDots = false, minimal = false, askDislike = false, hide }: BriefQuestionsProps) {
  const s = SKIN[skin];
  const [qIndex, setQIndex] = useState(initialStep);
  // In the filmed demo nothing shows as chosen until it's tapped (a
  // default 'Funny' or 'Mum' already lit reads as a glitch).
  const [touched, setTouched] = useState<Set<string>>(() => new Set());
  const touch = (k: string) => setTouched((t) => (t.has(k) ? t : new Set(t).add(k)));
  const shown = (k: string, on: boolean) => on && (!minimal || touched.has(k));
  // Anything past the big four is typed, not scrolled for (Aidan 2026-09-16).
  const [occQuery, setOccQuery] = useState(() => (!brief.occasion || PRIMARY_OCCASIONS.includes(brief.occasion) || brief.occasion === 'other' ? '' : isKnownOccasion(brief.occasion) ? getOccasionLabel(brief.occasion) : brief.occasion));

  const hideKey = (hide ?? []).join(',');
  const questions = useMemo(() => questionsFor(brief, askDislike).filter((k) => !hide?.includes(k)), [brief.occasion, brief.vibe, askDislike, hideKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const idx = Math.min(qIndex, questions.length - 1);
  useEffect(() => { onStepChange?.(idx, questions); }, [idx, questions]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (jumpTo != null) setQIndex(jumpTo); }, [jumpTo]);
  // PHONES: bring each new question to the top of the screen (Aidan
  // 2026-11-30). The questions swap in place, so without this the next
  // one renders wherever the last chip happened to be — tap something
  // near the bottom of the viewport and the new question's heading is
  // off-screen above you, which reads as "nothing happened". Skipped on
  // the first render (the page must not yank on load) and on desktop,
  // where the whole block is already in view and a scroll is a jolt for
  // nothing. Hooks live above every early return (hard rule).
  const qRef = useRef<HTMLDivElement | null>(null);
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current) { settled.current = true; return; }
    const el = qRef.current;
    if (!el || typeof window === 'undefined' || window.innerWidth >= 768) return;
    // scroll-mt on the element below, not an offset computed here: the
    // banner and the floating header are ~116px of fixed chrome at the
    // top, and a plain scrollTo put the question's heading underneath
    // them. Over-clearing by a few pixels just leaves a little air; under-
    // clearing hides the heading, which is the whole bug.
    const jump = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    el.scrollIntoView({ block: 'start', behavior: jump ? 'auto' : 'smooth' });
  }, [idx]);
  const question = questions[idx];
  // The interest field's placeholder types itself out while it's empty —
  // examples chosen for the recipient, restarting if they change who.
  const thingExamples = useMemo(() => thingExamplesFor(brief.who), [brief.who]);
  // The filmed demo shows no example text in any box — on a recording it
  // reads as an answer (Aidan 2026-09-16: "they're misleading").
  const placeholder = useTypewriter(thingExamples, !minimal && question === 'interest' && !brief.thing);
  const ph = (t: string) => (minimal ? undefined : t);
  const isLast = idx === questions.length - 1;
  const isKid = isKidBrief(brief);
  const set = (patch: Partial<Brief>) => onChange({ ...brief, ...patch });
  const canNext = question === 'who' ? brief.who.trim().length > 0 : question === 'occasion' ? isBriefComplete(brief) : question === 'interest' ? brief.thing.trim().length > 0 : true;
  const optionalQ = question === 'age' || question === 'dislike' || question === 'name';
  // The "Fancy a joke on one of them?" pop-up used to interrupt the
  // interest step's Next to ask for something they can't stand. Dropped
  // (Aidan 2026-11-19: "drop the joke pop up, not needed"). The dislike
  // is now only ever asked as its own page, on /demo (askDislike).
  const next = () => { if (!isLast) setQIndex(idx + 1); else onDone(brief); };
  const back = () => { if (idx > 0) setQIndex(idx - 1); };

  const isOtherPicked = brief.occasion === 'other' || (!!brief.occasion && !isKnownOccasion(brief.occasion));
  const occQ = occQuery.trim().toLowerCase();
  const occMatches = occQ
    ? OCCASION_OPTIONS.filter((o) => o !== 'other' && (getOccasionLabel(o).toLowerCase().includes(occQ) || o.includes(occQ))).slice(0, 4)
    : [];
  const occExact = occMatches.some((o) => getOccasionLabel(o).toLowerCase() === occQ);
  const pickOccasion = (o: string) => { set({ occasion: o }); setQIndex(idx + 1); };
  const pickTyped = () => { if (occMatches.length) pickOccasion(occMatches[0]); else if (occQuery.trim()) pickOccasion(occQuery.trim().slice(0, 40)); };
  const occasionTile = (o: string, labelText: string, Icon: typeof OCCASION_ICON[string] | undefined, on: boolean, onPick: () => void) => (
    <button key={o} type="button" onClick={onPick} className={s.tile(on)}>
      {Icon && <span className={s.tileIcon(on)}><Icon className="w-[18px] h-[18px]" strokeWidth={1.75} /></span>}
      <span className="text-sm font-medium text-keeper-ink truncate">{labelText}</span>
      {on && <span className={s.tick}><Check className="w-3 h-3" strokeWidth={3} /></span>}
    </button>
  );
  // No 'optional' tags in the filmed demo (Aidan 2026-09-16).
  const optionalTag = minimal ? null : <span className="ml-2 align-middle text-xs font-normal text-keeper-meta">optional</span>;

  return (
    <div className={compact ? 'min-h-[300px] flex flex-col' : 'flex flex-col'}>
      <div className="flex-1 scroll-mt-[128px]" ref={qRef}>
        {question === 'who' && (
          <>
            <p className={s.h1}>{skin === 'landing' ? "Start here. Who's it for?" : "Right, who's the card for?"}</p>
            {skin === 'studio' && !minimal && <p className={`${s.sub} mb-4`}>Three original cards, written and drawn for one person.</p>}
            <div className="flex flex-wrap gap-2 mt-4">
              {RECIPIENTS.map((r) => (
                <button key={r.label} type="button" className={s.chip(brief.who === r.label)} onClick={() => { const b = { ...brief, who: r.label, gender: r.implies ?? null, front: defaultFront(r.label, brief.name) }; onChange(b); if (!AMBIGUOUS.has(r.label)) setQIndex(idx + 1); }}>{r.label}</button>
              ))}
            </div>
            {brief.who && AMBIGUOUS.has(brief.who) && (
              // Six of the 24 chips (Partner, Cousin, Best mate, Friend,
              // Colleague, Someone else) imply no him or her, so the flow
              // has to stop and ask. It used to ask in a whisper: a "for
              // a…" lead-in in body text, chips at the bottom of a long
              // grid, and NO auto-advance — so tapping one of those six
              // looked like it had done nothing at all, and a quarter of
              // the recipient list was a silent dead end (Aidan
              // 2026-11-30: "too discrete"). Now it's a question in its
              // own right, at the same weight as the one above it, and
              // any of the three answers moves you on.
              <div className="mt-5 border-t border-keeper-hair pt-4">
                <p className={s.h1}>Is that a him or a her?</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {(['him', 'her'] as const).map((g) => (
                    <button
                      key={g}
                      type="button"
                      className={s.chip(shown('gender', brief.gender === g))}
                      onClick={() => { touch('gender'); onChange({ ...brief, gender: g }); setQIndex(idx + 1); }}
                    >
                      {g === 'him' ? 'Him' : 'Her'}
                    </button>
                  ))}
                  {/* Only lit once it has actually been chosen: null is also
                      the untouched state, and a pre-lit chip read as an
                      answer nobody had given. */}
                  <button
                    type="button"
                    className={s.chip(shown('gender', touched.has('gender') && brief.gender === null))}
                    onClick={() => { touch('gender'); onChange({ ...brief, gender: null }); setQIndex(idx + 1); }}
                  >
                    Rather not say
                  </button>
                </div>
              </div>
            )}
          </>
        )}

        {question === 'occasion' && (
          <>
            <p className={s.h1}>What's the celebration{whoPhrase(brief) !== 'them' ? ` for ${whoPhrase(brief)}` : ''}?</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 mt-4">
              {PRIMARY_OCCASIONS.map((o) => occasionTile(o, getOccasionLabel(o), OCCASION_ICON[o], brief.occasion === o, () => { set({ occasion: o }); setQIndex(idx + 1); }))}
            </div>
            <Input value={occQuery} onChange={(e) => setOccQuery(e.target.value.slice(0, 40))}
              onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); pickTyped(); } }}
              placeholder={ph('Something else? Type it… e.g. Retirement')} className={`${s.input} mt-3`} aria-label="Type the occasion" />
            {occQ && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {occMatches.map((o) => occasionTile(o, getOccasionLabel(o), OCCASION_ICON[o], brief.occasion === o, () => pickOccasion(o)))}
                {!occExact && occasionTile('typed', `“${occQuery.trim()}”`, OCCASION_ICON.other, isOtherPicked && brief.occasion === occQuery.trim(), () => pickOccasion(occQuery.trim().slice(0, 40)))}
              </div>
            )}
          </>
        )}

        {question === 'age' && (
          <>
            <p className={s.h1}>How old {whoPhrase(brief) !== 'them' ? `is ${whoPhrase(brief)}` : 'are they'}{brief.occasion === 'birthday' ? ' turning' : ''}?{optionalTag}</p>
            {!minimal && (brief.occasion === 'birthday'
              ? <p className={s.sub}>This one matters more than it looks. The age sets the tone of the whole card: the jokes, the references, the look. A big one (18, 21, 30, 40…) becomes the star of the front. Roughly is fine. Skip it and we keep the card age-free.</p>
              : <p className={s.sub}>This one matters more than it looks. The age sets the tone of the whole card: the jokes, the references, the look. Under 18 keeps it kid-safe. Roughly is fine. Skip it and we keep the card age-free.</p>)}
            <Input value={brief.age} onChange={(e) => set({ age: e.target.value.replace(/\D/g, '').slice(0, 3) })} inputMode="numeric" placeholder={ph('Their age')} aria-label="Their age" className={`${s.input} mt-5 h-14 text-center text-2xl max-w-[220px]`} autoFocus onKeyDown={(e) => { if (e.key === 'Enter') next(); }} />
          </>
        )}

        {question === 'vibe' && (
          <>
            <p className={s.h1}>What's the vibe?</p>
            {!minimal && <p className={s.sub}>You'll see three cards either way. This sets what they lean towards.</p>}
            <div className="space-y-2.5 mt-4">
              {VIBES.map((t) => {
                const off = t === 'rude' && isKid;
                return (
                  <button key={t} type="button" disabled={off} onClick={() => { touch('vibe'); set({ vibe: t }); setQIndex(idx + 1); }} className={`${s.tile(shown('vibe', brief.vibe === t))} w-full disabled:opacity-40`}>
                    {minimal
                      ? <span className="block text-sm font-medium text-keeper-ink">{VIBE_META[t].label}{off ? ' (not under 18)' : ''}</span>
                      : <span className="min-w-0"><span className="block text-sm font-medium text-keeper-ink">{VIBE_META[t].label}</span><span className="block text-xs text-keeper-meta">{off ? 'off for under-18s' : VIBE_META[t].sub}</span></span>}
                    {shown('vibe', brief.vibe === t) && <span className={s.tick}><Check className="w-3 h-3" strokeWidth={3} /></span>}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {question === 'interest' && (
          <>
            {/* Reframed 2026-11-05 (Aidan): the sender is choosing what the
                card is about, not describing a personality. */}
            <p className={s.h1}>What should {whoPossessive(brief)} card be about?</p>
            {/* "One thing… the whole card around it" was only half true (Aidan
                2026-11-24: "Is this accurate? One thing?"). The box takes a
                list, customers type lists, and the engine gives each of the
                three cards ONE item from it (SUBJECT_ANCHOR_V2). */}
            {!minimal && <p className={s.sub}>One thing about {brief.gender ?? 'them'}, or a few. Each of the three cards is built around one.</p>}
            {/* A box, not a line (Aidan 2026-09-15: "needs to be bigger,
                sitewide — the text is too long to fit"). Enter still moves on. */}
            <textarea value={brief.thing} onChange={(e) => set({ thing: e.target.value.replace(/\n/g, ' ').slice(0, 120) })} placeholder={minimal ? undefined : placeholder} aria-label="Their thing" rows={3} className={`${s.textarea} mt-4`} autoFocus onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); if (canNext) next(); } }} />
          </>
        )}

        {question === 'dislike' && (
          <>
            <p className={s.h1}>Anything {whoPhrase(brief) !== 'them' ? whoPhrase(brief) : 'they'} can’t stand?</p>
            <Input value={brief.cant} onChange={(e) => set({ cant: e.target.value.slice(0, 60) })} placeholder={ph('The rival team, mornings, slow walkers…')} className={`${s.input} mt-4`} autoFocus aria-label="Something they can't stand" onKeyDown={(e) => { if (e.key === 'Enter') next(); }} />
          </>
        )}

        {question === 'name' && (
          <>
            {/* The buyer chooses the front word (Aidan 2026-09-15): the
                relationship word for Mum/Dad/Nan/Grandad, the first name,
                or nothing. ALL THREE cards carry it (Aidan 2026-11-19: "all
                3 must serve with the name on"; it was one card until then);
                the engine gets the literal word via frontWordOf().
                Asked as a NAME question again (Aidan 2026-11-24: "kinda
                confusing now. Probably needs to be name only focussed. Do
                you want their name? So Mum, their name, no thanks"). "What
                goes on the front?" with four chips read as a question about
                the whole front, which we write. No "optional" tag: "No
                thanks" already says so, and on a phone the tag wrapped onto
                a line of its own under the longer question. */}
            <p className={s.h1}>Do you want their name on the front?</p>
            {!minimal && <p className={s.sub}>It goes on all three of your cards, sometimes as the artwork itself.</p>}
            <div className="flex flex-wrap gap-2 mt-4">
              {NAME_LIKE.has(brief.who.trim()) && (
                <button type="button" className={s.chip(shown('front', brief.front === 'role'))} onClick={() => { touch('front'); set({ front: 'role' }); }}>{brief.who.trim()}</button>
              )}
              <button type="button" className={s.chip(shown('front', brief.front === 'name'))} onClick={() => { touch('front'); set({ front: 'name' }); }}>Their name</button>
              {/* "Something else" (a nickname or a few words of their own,
                  2026-11-19) is no longer offered: it was the chip that made
                  this a question about the front rather than the name. It
                  still shows for a brief that ARRIVES with front=custom (an
                  older link), so words that will be printed are never
                  chosen out of sight. */}
              {brief.front === 'custom' && (
                <button type="button" className={s.chip(true)} data-testid="front-custom">Something else</button>
              )}
              <button type="button" className={s.chip(shown('front', brief.front === 'none'))} onClick={() => { touch('front'); set({ front: 'none' }); }}>No thanks</button>
            </div>
            {brief.front === 'custom' && (
              <>
                <Input value={brief.frontText} onChange={(e) => set({ frontText: e.target.value.slice(0, FRONT_TEXT_MAX) })} maxLength={FRONT_TEXT_MAX} placeholder={ph('A nickname or a few words, e.g. Big Dave')} aria-label="Your own words for the front" className={`${s.input} mt-4`} autoFocus onKeyDown={(e) => { if (e.key === 'Enter') next(); }} data-testid="front-custom-text" />
                {!minimal && <p className={s.helper}>Up to {FRONT_TEXT_MAX} characters. {brief.frontText.trim() ? 'It’ll be printed exactly as you type it, so worth a double-check.' : 'It goes on the front as you type it.'}</p>}
                {/* Their name is asked for separately so the words above
                    are never used as a name inside the card. */}
                <Input value={brief.name} onChange={(e) => set({ name: e.target.value.slice(0, 40) })} placeholder={ph('Their name, for the inside')} aria-label="Their first name, for the inside" className={`${s.input} mt-3`} onKeyDown={(e) => { if (e.key === 'Enter') next(); }} />
              </>
            )}
            {brief.front === 'name' && (
              <>
                <Input value={brief.name} onChange={(e) => set({ name: e.target.value.slice(0, 40) })} placeholder={ph('Their first name')} aria-label="Their first name" className={`${s.input} mt-4`} autoFocus onKeyDown={(e) => { if (e.key === 'Enter') next(); }} />
                {/* Not in the filmed demo — red copy under the name reads as
                    an error on video (Aidan 2026-09-17). Real buyers keep it. */}
                {!minimal && brief.name.trim() && <p className={s.warn}>It’ll be printed exactly as you type it, so worth a double-check.</p>}
              </>
            )}
            {/* ZA only (2026-10-16): the card's language, one tap, English
                by default; only languages this occasion can be written in. */}
            {ZA && languagesFor(brief.occasion).length > 1 && (
              <div className="mt-6" data-testid="lang-row">
                <p className={`${s.sub} font-medium text-keeper-ink`}>Write it in</p>
                <div className="flex flex-wrap gap-2 mt-2.5">
                  {languagesFor(brief.occasion).map((l) => (
                    <button key={l.id} type="button" className={s.chip(briefLanguage(brief) === l.id)} onClick={() => set({ lang: l.id })} aria-pressed={briefLanguage(brief) === l.id}>{l.label}</button>
                  ))}
                </div>
                {!minimal && <p className={s.helper}>{CARD_LANGUAGES.find((l) => l.id === briefLanguage(brief))?.sub}</p>}
              </div>
            )}
            {!minimal && <p className={`${s.helper} mt-4`}>Got a photo of {whoPhrase(brief)} handy? After you pick your favourite, we can put them right in the card.</p>}
          </>
        )}
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-4">
          {idx > (minimal ? initialStep : 0) ? <button type="button" onClick={back} className={s.back}><ChevronLeft className="w-4 h-4" /> Back</button> : <span />}
          {optionalQ && !isLast && <button type="button" onClick={next} className={s.skip}>Skip this one</button>}
        </div>
        {isLast
          ? <button type="button" disabled={!canNext} onClick={next} className={s.done}><Sparkles className={s.doneIcon} strokeWidth={1.75} /> {doneLabel}</button>
          : (question !== 'who' && question !== 'occasion' && question !== 'vibe') || canNext
            ? <button type="button" disabled={!canNext} onClick={next} className={s.next}>Next <ChevronRight className="w-4 h-4" /></button>
            : <span />}
      </div>
      <div className="flex gap-1.5 pt-5">
        {!hideDots && questions.map((q, i) => <span key={q} className={`h-1.5 rounded-full transition-all ${i === idx ? s.dotOn : s.dotOff}`} />)}
      </div>
    </div>
  );
}
