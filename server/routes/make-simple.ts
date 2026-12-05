// server/routes/make-simple.ts — THE SIMPLE PIPELINE (2026-12-01).
//
// Aidan, after four live sets were drawn and judged as pictures: "ATM
// it's trying to be too clever and it fails on the live site... I need
// 3 cards that go yes yes yes." The v2 engine deals seven dimensions per
// slot (angle, format, length, presence, territory, tone, rude engine),
// prompts in ~3,000 words of warnings, and polices twenty floors with a
// substring matcher. Its best card on the sheet was its least clever one.
//
// This pipeline is the opposite bet: cards sell on RECOGNITION, not wit.
// One look, three fixed shapes, four tones, six rules. The model does all
// the creative work inside a frame that never moves, which is where the
// set-to-set consistency comes from. Lab-only until the comparison sheet
// says otherwise (pipeline: 'simple' on the concepts call).
//
//   THE GREETING  Merry Christmas and their thing, in one breath.
//   THE TRUTH     One fact about them and their thing, stated flat.
//   THE TITLE     Them as a label. Who they are in three to five words.
//
// Tone changes the words inside the shapes, never the shapes.

import type OpenAI from 'openai';
import { stripAiDash } from '@shared/no-dash';
import { helperParams } from './admin-card-lab';
import { logGeneration } from '../prompts/generation-log';
import { chatUsageCents } from '../prompts/llm-cost';

export type SimpleTone = 'funny' | 'rude' | 'lovely' | 'quirky' | 'silly' | 'mix';

/** ONE OF EACH (Aidan 2026-12-02: "all funny isn't right, one of each is
 *  best, skip rude"). The quick-idea page asks no tone, so a buyer who
 *  names none gets a funny greeting, a lovely truth and a quirky title:
 *  three real choices instead of one joke told three ways. Each tone sits
 *  on the shape it does best (funny greets, lovely tells the truth that
 *  lands, quirky labels). Rude is never in the mix; it is only ever asked
 *  for in words. */
export const MIX_TONES: SimpleTone[] = ['funny', 'lovely', 'quirky'];
/** The tone a given card was written in, for the logs and /admin/maker. */
export const cardTone = (tone: SimpleTone, i: number): SimpleTone => (tone === 'mix' ? MIX_TONES[i] ?? 'funny' : tone);
export const SIMPLE_SHAPES = ['greeting', 'truth', 'title'] as const;
export type SimpleShape = (typeof SIMPLE_SHAPES)[number];

export type SimpleLook = 'poster' | 'rich';

export interface SimpleBrief {
  who: string;            // "Dad", "Friend", "Best mate"
  gender?: 'him' | 'her' | 'unspecified';
  interest: string;       // the one thing they typed
  dislikes?: string;
  frontWord?: string;     // "Dad" or a name, if they chose one for the front
  tone: SimpleTone;
  kid: boolean;           // under 12 → silly, whatever was chosen
  /** The buyer's whole free line, from the quick-idea page. `interest` is
   *  then the subject with the who-words removed, for the checks. */
  idea?: string;
}

/** What a card may call them. "Merry Christmas, Friend." shipped on
 *  three cards of the first run: nobody writes Friend on a card. A
 *  family word or a name they typed is addressable; a relationship
 *  label (Friend, Colleague, Sister, Someone else) is not, except Best
 *  mate, which is "mate". Null means: don't address them at all. */
export function addressFor(b: Pick<SimpleBrief, 'who' | 'frontWord'>): string | null {
  const typed = b.frontWord?.trim();
  if (typed) return typed;
  const w = b.who.trim().toLowerCase();
  if (/^(mum|mam|mom|dad|nan|nanny|nana|gran|grandma|grandad|grandpa|auntie|aunt|uncle|son|daughter|grandson|granddaughter)$/.test(w)) return b.who.trim();
  if (/^best mate$/.test(w)) return 'mate';
  return null;
}

export interface SimpleCard {
  shape: SimpleShape;
  front_text: string;
  art_direction: string;
  palette: string;
  inside_text: string;
}

/** The house look. Fixed here, not chosen per set, so every set on the
 *  site reads as one shop's range. The writer chooses the SUBJECT and the
 *  PALETTE; the medium and the type are ours. */
export const SIMPLE_LOOKS: Record<SimpleLook, string> = {
  poster: 'Flat, modern, clean illustration: bold simple shapes, confident colour, ONE subject drawn large on a clean ground, real empty space kept for the words. Contemporary and printed this year, never antique, never photoreal, never a pile of props.',
  rich: 'Richly illustrated with real depth, light and atmosphere (weather, dusk, warmth, frost): ONE subject drawn large and beautifully, the scene around it kept simple, real empty space kept for the words. Contemporary and printed this year, never antique, never photoreal, never a pile of props.',
};
export const SIMPLE_LOOK = SIMPLE_LOOKS.poster;
export const SIMPLE_TYPEFACE = 'a bold, clean, modern geometric sans, set BIG and stacked into two or three lines, the words as large as the picture allows and readable from across a room';

/** Rude for a parent or grandparent swears in printed British milds.
 *  "Mum. Baking bastard." shipped on the first Mum run: a rude card for
 *  a mum is "bloody perfect anyway", not an aimed insult. Peers (mates,
 *  siblings, partners, friends) get the full range. */
export const FAMILY_GRADE = /^(mum|mam|mom|dad|nan|nanny|nana|gran|grandma|grandad|grandpa|auntie|aunt|uncle)$/i;
const RUDE_FAMILY = 'RUDE, FOR A PARENT OR GRANDPARENT. Cheeky and affectionate, swearing in printed British milds only: bloody, bollocks, sod, arse, bugger, damn. Never fucking, shit, bastard, twat, or any word aimed AT them. At least two of the three cards carry a mild swear, printed in full, never asterisks. Rude is the voice: "Baking. No recipe. Bloody perfect anyway." is the register.';

const TONES: Record<SimpleTone, string> = {
  funny: 'FUNNY. The laugh is the product. Observe them and their thing and report it: the habit, the ritual, the thing everyone who knows them knows. VOICE: a mate taking the mick, warm and animated, the way you would say it across a table. Full sentences are welcome ("Four hours of golf and five of weather chat.") and so is the odd exclamation. Not everything is a clipped three-beat stack; deadpan is quirky\'s voice, not yours. No swearing of any grade.',
  rude: 'RUDE. Mate to mate, affectionate abuse. Swear properly and PRINT THE WORD IN FULL: fucking, shit, bollocks, bastard, arse, bloody. Never asterisks, never hints, never "f-word". At least two of the three cards carry a real swear. VOICE: pub energy, the thing you\'d shout across the bar; full sentences, exclamation marks, direct address ("You absolute..."). Rude is the voice, not just the word: the line should still sting with the swear taken out.',
  lovely: 'LOVELY. Make them feel loved, through their thing. This is NOT the funny card with the joke removed: every line is fond, and the fondness is the point. VOICE: warm whole sentences with "you" in them, never clipped fragments ("Every walk is better with you in it." not "Walker. Loved. Always."). The truth is the thing you would thank them for; the title is praise ("Dad. Golfer. Best company in any weather."); the greeting is warm ("Merry Christmas to my favourite walking partner."). Specific beats gushing. No teasing, no moaning jokes, no swearing. Warm, plain, sincere, never soppy.',
  quirky: 'QUIRKY. The world is slightly off. Objects have opinions, the weather takes it personally, odd specifics said with a completely straight face ("Owns four coats. Trusts none of them." / "Blames the wind. The wind denies everything."). VOICE: this is the ONE tone that is deadpan; the dry flat delivery belongs here and nowhere else. Never the line the funny card would write; find the odd angle. The oddness lives in the WORLD around their thing, never in a dig at the thing: quirky is affectionate, and deadpan is not contempt. Small and strange, never slapstick, never Santa. Adult, dry, offbeat. No swearing.',
  mix: 'ONE OF EACH. The three cards are three different voices, so the buyer gets a real choice; they must not sound like each other. No swearing on any of them.\n- CARD 1, THE GREETING, IS FUNNY: a mate taking the mick, warm and animated, the habit everyone who knows them knows. A real sentence with a turn in it.\n- CARD 2, THE TRUTH, IS LOVELY: make them feel loved THROUGH THEIR THING, and name the thing in the line. A warm whole sentence you would actually say to their face, built on the specific unit of their thing (the mile, the round, the marrow, the walk, the match). The shapes that land: pride ("Proud of every single mile."), nobody-like-you ("Nobody grows a marrow like you, Grandad."), the-best-one-is-with-you ("Best round of the year is the one with you."), and the view from their companion ("Alfie picked the right person."). Use the shape that fits; say it plainly. A line that would fit anyone ("You always turn up.") is the wrong card, and so are "You make [thing] feel [word]" and "[thing] suits you": nobody talks like that. Fond, specific, never soppy, no teasing. This is the card that makes them go quiet for a second.\n- CARD 3, THE TITLE, IS QUIRKY: the world slightly off, said with a straight face, the oddness in the world around their thing and never a dig at them.',
  silly: 'SILLY. Daft and big-hearted, for a child: Santa, elves and reindeer doing THEIR thing, played straight with wonder. VOICE: bouncy, exclamation marks welcome, simple words a child can read aloud. No swearing, nothing sarcastic, nothing knowing, nothing deadpan.',
};

/** The three shapes, with examples in THIS tone. The first version gave
 *  funny examples to every tone, and lovely came back as the funny set
 *  with the swearing removed: the examples outweigh the tone paragraph,
 *  so each tone gets its own. */
const EXAMPLES: Record<SimpleTone, { greeting: string[]; truth: string[]; title: string[] }> = {
  funny: {
    greeting: ['Merry Christmas, Dad. The course is open, probably.', 'Merry Christmas! Boots by the door, just in case.'],
    truth: ['Checks the forecast, then goes anyway.', 'Four hours of golf and five of weather chat.'],
    title: ['Dad. Golfer. Part-time meteorologist.', 'Walker. Stubborn. Out in it.'],
  },
  rude: {
    greeting: ['Merry Christmas. Still fucking walking!', 'Merry Christmas, Dad. The weather\'s bloody awful, play anyway.'],
    truth: ['Doesn\'t want to go. Goes anyway. Bastard.', 'You\'ve moaned about the weather for four hours, Dad.'],
    title: ['Dad. Scratch moaner. Bogey golfer.', 'Walker. Stubborn arse. Out in it.'],
  },
  lovely: {
    greeting: ['Merry Christmas to my favourite walking partner.', 'Merry Christmas, Dad. Fairway\'s all yours.'],
    truth: ['Every walk is better with you in it.', 'Rain or not, you always turn up.'],
    title: ['Dad. Golfer. Best company in any weather.', 'Walker. Early riser. Always worth the call.'],
  },
  quirky: {
    greeting: ['Merry Christmas. The puddles say hi.', 'Merry Christmas, Dad. The clouds have been informed.'],
    truth: ['Owns four coats. Trusts none of them.', 'Blames the wind. The wind denies everything.'],
    title: ['Walker. Rain\'s favourite person.', 'Dad. Golfer. In talks with the weather.'],
  },
  mix: {
    greeting: ['Merry Christmas, Dad. The course is open, probably.', 'Merry Christmas! Boots by the door, just in case.'],
    truth: ['Every round is better with you in it, Dad.', 'Alfie picked the right person.'],
    title: ['Dad. Golfer. In talks with the weather.', 'Walker. Rain\'s favourite person.'],
  },
  silly: {
    greeting: ['Merry Christmas! Santa\'s switched to walking boots.', 'Merry Christmas, Dad! Rudolph\'s caddying.'],
    truth: ['Reindeer refused. She walked it.', 'Santa checked the forecast. Dad didn\'t.'],
    title: ['Walker. Puddle champion. Snow fan.', 'Dad. Golfer. Santa\'s favourite.'],
  },
};

function shapesText(tone: SimpleTone): string {
  const e = EXAMPLES[tone];
  const q = (xs: string[]) => xs.map((x) => `"${x}"`).join(' / ');
  return `THE THREE CARDS, always in this order:
1. THE GREETING. "Merry Christmas" first, then ONE line with a turn in it, about their thing, in the same breath. Good: ${q(e.greeting)}. Bad, and banned: a list of nouns after the greeting ("Merry Christmas. Walking. Still raining." / "Merry Christmas, Dad. Golf. Raining again."). That is the brief read back, not a card.
2. THE TRUTH. One fact about them and their thing, said the way this TONE talks: a real sentence, not a stack of fragments. Something you'd only know if you knew them. Good: ${q(e.truth)}.
3. THE TITLE. Them as a label: who they are in three to five words, full stops between. Good: ${q(e.title)}. This is the ONLY card in the set written as a stack of fragments; the greeting and the truth each contain at least one real sentence with a verb in it.`;
}

export function simpleSystemPrompt(b: SimpleBrief, look: SimpleLook = 'poster'): string {
  const tone = b.kid ? 'silly' : b.tone;
  const called = addressFor(b);
  const family = tone === 'rude' && FAMILY_GRADE.test(b.who.trim());
  return `You write personalised UK Christmas cards, the kind that sells in a good independent card shop. Short, plain, British. The buyer typed ONE thing this person loves; you write three cards, each a different way of saying "this is you".

THE BUYER'S OWN WORDS GO ON THE CARD. They typed "${b.interest}". That is the thing, in their words, and it is the joke they want. At least one front uses their exact word for it, and at least one picture shows exactly that thing, literally: if they typed lycra, a card says lycra and a card shows lycra; if they typed gin and the dog, there is gin and there is the dog. Never translate their word into your own (lycra into "bibs", bingo into "the numbers", gin into "a G&T"). Use their WORD inside a line of your own, written properly ("Lycra weather again."); never paste their whole brief in as a clause ("cycling in lycra continues" is a brief, not a card). Give them what they asked for first; be clever second, if at all.

THEN, THEIR WORLD. List eight things only an insider knows about their thing: the nicknames, the places, the rituals, the phrases they say to each other, the small specific objects. For a football club that is the ground, the fans' nickname, the chant, the pie, the rivals. The cards ADD from that list to what the buyer typed; the list never replaces their word. Put the list in "world" so it is on the record.

${shapesText(tone)}

TONE: ${family ? RUDE_FAMILY : TONES[tone]}

THE RULES THAT MATTER
- Every card is on their side. The jokes are the insider's own (the loyalty, the ritual, the suffering borne proudly), never an outsider's sneer. "Ruins Saturdays" is a rival's line; the fan's line is the one they would say themselves.
- Eight words max on a front. Five is better.
- A stranger who has never seen the brief gets it in two seconds. IF A LINE NEEDS A SECOND READ, IT IS TOO CLEVER: no metaphors, no abstractions, no "the headwind heard", no "returns salted". The test is: would a mate text this? Say the obvious thing well. Specific beats generic, but obvious beats clever every time.
- ${called ? `Call them "${called}" on at least one card.` : `Do not address them by name or label (the buyer gave no name, and "${b.who}" is not something you write on a card).`}
- British English. No puns on Christmas words. No dashes. No asterisks. Never explain the joke.

THE PICTURES: THREE DIFFERENT KINDS, ONE PER SHAPE, so a set is never three versions of one object.
- The greeting shows THEIR PLACE: where their thing happens, at Christmas (the ground under floodlights in snow, the course at frosty dawn, the kitchen on Christmas Eve).
- The truth shows A MOMENT: their thing in the act, with NOBODY IN IT. The boots mid-stride in the puddle, the scarf flung in the air, the pie steaming on the stand's wall, the pencil on the half-done grid, the trainers at the finish line. Action without an actor.
⚠️ NO PEOPLE ON ANY CARD. No figures, no faces, no hands, no silhouettes, no crowds, no one from behind. A drawn stranger standing in for this person is the wrong card; the buyer adds their real photo after choosing, and that is the only person who belongs on it. Animals are fine. The Christmas cast (Santa, elves, reindeer) only on the silly tone, and drawn as folk characters.
- The title shows THE OBJECT: one thing from their world that stands for all of it, drawn huge and beautifully.
House look: ${SIMPLE_LOOKS[look]}
Each art_direction: the subject, drawn from their world's own specifics, and where the empty space for the words is, on a ground that CONTRASTS with the words (never white words over a white helmet). Lycra, kit, a jersey or a uniform is shown on a hanger, a hook, a line or a chair, never on a body. 25 words max. Never a pile of props. Never describe the words as small. One festive touch folded in (frost, snow, lights, holly, dusk), a different one per card.
A NAMED PET OR BREED is drawn as exactly that breed, named in the art direction every time the animal appears ("a Yorkshire terrier, silky steel-and-tan coat, small clipped face"). A wrong breed is a wrong card, and "a dog" becomes a spaniel.
A FILM, TV, GAME OR BOOK FRANCHISE: the pictures show THE FAN, never the franchise. The shelf of discs and boxed sets, the homemade costume on a hanger, the themed mug, the popcorn and the dimmed room for the opening minute, the queue outside the cinema in the cold: yes, and three different ones, never a remote twice. The franchise's own vehicles, creatures, characters, costumes, weapons, props or planets: never, not even "in the style of". Those designs belong to someone else and the printer will not print them. The WORDS may still name the fan's rituals and the famous lines everyone knows. Never a crest, badge, logo or any protected design; the colours and the world carry it.
Palette: two or three named colours, lead first. If the thing owns its colours (a club's kit, a band's cover), they lead every card.

Return JSON only:
{"world":["...","...","...","...","...","...","...","..."],
 "cards":[
 {"shape":"greeting","front_text":"...","art_direction":"...","palette":"...","inside_text":"..."},
 {"shape":"truth","front_text":"...","art_direction":"...","palette":"...","inside_text":"..."},
 {"shape":"title","front_text":"...","art_direction":"...","palette":"...","inside_text":"..."}
]}
inside_text: one or two plain sentences for the inside, in that card's own tone, built from the same world, no sign-off, no name.`;
}

export function simpleUserPrompt(b: SimpleBrief): string {
  const g = b.gender === 'him' ? 'him' : b.gender === 'her' ? 'her' : 'them';
  return [
    `Who it's for: ${b.who} (${g}).`,
    b.frontWord ? `What to call them on the front: ${b.frontWord}.` : '',
    b.idea
      ? `The buyer's idea for the card, in their own words: "${b.idea}". Everything you need is in that line: who it's for, what they love, and any tone they asked for. Give them exactly what they described. That line is the buyer TALKING TO YOU about this person: it is a description, not copy. Never lift a phrase of it onto a front ("till he dies", "golf mad", "can swear"); the cards speak TO the person, in your own words, using their thing's actual name.`
      : `Their thing, in the buyer's own words: "${b.interest}".`,
    b.dislikes ? `Something they can't stand: "${b.dislikes}".` : '',
    `Occasion: Christmas.`,
  ].filter(Boolean).join('\n');
}

// ── THE REFEREE ────────────────────────────────────────────────────────
// Six checks a person could do in a blink. Each names the card so the
// repair round rewrites only that one and leaves good lines alone.

const SWEAR = /\b(fuck\w*|shit\w*|bollocks?|bastards?|arse\w*|bloody|twats?|pricks?|wank\w*|bugger\w*|sod(ding)?|cunt\w*|bitch\w*)\b/i;
/** No people on the cards (Aidan 2026-12-01, "ppl not allowed"): the
 *  renderer is told still-life only, and the art direction must not ask
 *  for anyone either, or the picture model follows the words. Hands
 *  count. Animals don't. */
const PEOPLE = /\b(people|person|man|woman|boy|girl|child|children|kid|kids|fans?|crowd|runner|golfer|walker|cyclist|rider|driver|player|swimmer|dancer|singer|angler|fisherman|gardener|baker|cook|chef|nurse|knitter|reader|solver|figure|figures|someone|somebody|hands?|fingers|face|faces|arms?|legs?|bod(y|ies)|torso|backside|bottom|from behind|silhouettes?|mum|dad|nan|grandad|grandma|he|she|him|her|his|their)\b/i;
const STRONG = /\b(fuck\w*|shit\w*|bastards?|twats?|pricks?|wank\w*|cunt\w*|bitch\w*)\b/i;
/** An outsider's verdict on the thing they love. First live customer
 *  (Brother, quirky, "West Bromwich Albion FC", 2026-12-01) got "West
 *  Brom ruins Saturdays. Repeatedly." and "Professionally disappointed."
 *  and walked. A fan's card can mourn; it never sneers. Rude is exempt
 *  because its abuse is aimed at the person, affectionately, by design. */
const SNEER = /\b(ruins?|ruined|ruining|disappoint\w*|embarrass\w*|hopeless|pointless|rubbish|terrible|awful|dreadful|useless|waste of|let(s|ting)? (you|everyone) down|never wins?|always los\w+)\b/i;
const MASKED = /\*{2,}|\bf-?word\b|\bs-?word\b|\beff(ing)?\b/i;
const AMERICAN = /\b(bangs|mom|mommy|color|colors|favorite|vacation|candy|sidewalk|gotten|diaper|cookies)\b/i;
const XMAS_PUN = /\bpresence\b|present tense|\bseasoned\b|trim and proper|serve the season|\bwrapped up\b|\bsleigh(ed|ing)? it\b|\belfie\b|yule be|\bfir real\b|\btreat yo/i;
const FESTIVE = /\b(frost\w*|snow\w*|icicles?|fairy lights|lights|wreath|holly|mistletoe|robin|tinsel|baubles?|paper (hat|crown)|crackers?|candle\w*|stocking|santa|reindeer|sleigh|christmas|festive|december|winter)\b/i;
const FILLER = /^(the|and|for|with|her|his|their|our|your|you|she|him|them|they|all|any|some|loves?|likes?|into|about|from|that|this|really|very|big|bit|lot|lots|of|when|even|not|too|also|just|always|never|instead|people|someone|everyone)$/i;

/** Stem the buyer's words so "walking" matches walk, walks, walker,
 *  walked, and match on WORD boundaries so "not" can't hide inside
 *  "noticeboard". This is the fix for the v2 matcher's two failures. */
export function subjectRe(interest: string): RegExp | null {
  const stems = (interest.toLowerCase().match(/[a-z']+/g) ?? [])
    .filter((w) => w.length >= 3 && !FILLER.test(w))
    .map((w) => w.replace(/(ing|ers?|ed|es|s|ies)$/, (m) => (w.length - m.length >= 3 ? '' : m)))
    .filter((s) => s.length >= 3);
  if (!stems.length) return null;
  return new RegExp(`\\b(${Array.from(new Set(stems)).map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})\\w*`, 'i');
}

export function simpleVerify(cards: SimpleCard[], b: SimpleBrief, world: string[] = []): string[] {
  const v: string[] = [];
  if (cards.length !== 3) return ['not-three-cards'];
  const tone = b.kid ? 'silly' : b.tone;
  // The subject is the buyer's words AND the insider world the writer
  // committed to. "Boing Boing starts before kick off." is a West Brom
  // card to anyone who knows; a matcher that only knows the words "West
  // Bromwich Albion" sent it for repair (2026-12-01), which is the old
  // engine's mistake wearing new clothes.
  const subject = subjectRe([b.interest, ...world].join(' '));
  const called = addressFor(b);
  const calledRe = called ? new RegExp(`\\b${called.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i') : null;
  // When nobody is addressable, the label itself must not leak onto a
  // front ("Merry Christmas, Friend." / "Friend. Walker. ...").
  const labelRe = called ? null : new RegExp(`(^|[^a-z])${b.who.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z]|$)`, 'i');
  let sweary = 0;
  cards.forEach((c, i) => {
    const n = i + 1;
    const front = String(c.front_text ?? '').trim();
    const words = front.split(/\s+/).filter(Boolean).length;
    if (words > 8) v.push(`length: card ${n} has ${words} words; eight is the maximum, five is better`);
    if (i === 0 && !/merry christmas/i.test(front)) v.push(`shape: card 1 is THE GREETING and must say "Merry Christmas"`);
    if (i === 0 && /merry christmas/i.test(front)) {
      // The brief read back as a list ("Merry Christmas. Walking. Still
      // raining.") shipped on three of six greetings. After the greeting
      // and any name, two or more fragments of one or two words each is
      // the list; one real line with a turn in it passes.
      // "Nice hair. Bollocks." and "Walking weather. Allegedly." are the
      // same shape with a turn in the last word, so the test is whether
      // EVERY fragment is made only of the brief's own words and weather
      // filler. A fragment with one word from outside that set is a turn.
      const rest = front.replace(/^.*?merry christmas[^.!?]*[.!?]\s*/i, '').trim();
      const frags = rest.split(/[.!?]+/).map((f) => f.trim()).filter(Boolean);
      const FLAT = /^(still|again|rain\w*|snow\w*|cold|wet|wind\w*|weather|bad|good|in|the|a|on|out|it|and|all|of|'s)$/i;
      const flat = (f: string) => f.toLowerCase().split(/\s+/).every((w) => FLAT.test(w.replace(/[^a-z']/g, '')) || (subject?.test(w) ?? false));
      if (frags.length >= 2 && frags.every((f) => f.split(/\s+/).length <= 2 && flat(f))) v.push(`greeting: card 1 reads the brief back as a list of words after Merry Christmas; write one line with a turn in it`);
    }
    if (subject && !subject.test(front) && !subject.test(String(c.art_direction ?? ''))) {
      v.push(`subject: card ${n} never says or draws "${b.interest}" in plain words; say the thing`);
    }
    if (MASKED.test(front)) v.push(`masked: card ${n} hides a swear behind asterisks; print the word or write the line without it`);
    if (tone !== 'rude' && SNEER.test(front)) v.push(`side: card ${n} sneers at the thing they love ("${front}"); every card is on their side. The fan's own joke, never the rival's`);
    if (tone !== 'rude' && SWEAR.test(front)) v.push(`swear: card ${n} swears and this tone doesn't; take it out`);
    if (tone === 'rude' && SWEAR.test(front)) sweary += 1;
    if (tone === 'rude' && FAMILY_GRADE.test(b.who.trim()) && STRONG.test(front)) v.push(`family: card ${n} uses a strong or aimed swear on a card for a ${b.who}; milds only (bloody, bollocks, sod, arse)`);
    if (AMERICAN.test(front) || AMERICAN.test(String(c.inside_text ?? ''))) v.push(`british: card ${n} uses an American word; British English only`);
    if (XMAS_PUN.test(front)) v.push(`pun: card ${n} puns on a Christmas word; those are the cracker shelf`);
    if (/[—–]/.test(front)) v.push(`dash: card ${n} uses a dash; full stops do the work`);
    if (/\bsmall\b|\btiny\b|\bcaption\b/i.test(String(c.art_direction ?? ''))) v.push(`type: card ${n}'s art direction shrinks the words; they are set big on every card`);
    // "no people" is the writer obeying, not breaking, the rule: it was
    // sent for repair on the first one-of-each run (2026-12-02).
    if (tone !== 'silly' && PEOPLE.test(String(c.art_direction ?? '').replace(/\b(no|without)\s+(people|person|figures?|hands?|faces?|one)\b/gi, ' '))) v.push(`people: card ${n}'s picture has a person in it; nobody is drawn on these cards. Show the thing in the act with no one there`);
    if (String(c.art_direction ?? '').split(/\s+/).length > 32) v.push(`picture: card ${n}'s art direction is a list; one subject, 25 words`);
    if (!FESTIVE.test(String(c.art_direction ?? ''))) v.push(`christmas: card ${n}'s picture has no festive touch; fold one into the subject (frost, snow, lights, a paper hat)`);
    if (labelRe && labelRe.test(front)) v.push(`label: card ${n} writes "${b.who}" on the front; nobody writes that on a card. Address nobody, label what they do`);
  });
  // THE TITLE IS NOT THE BRIEF. "Cycling. Lycra. Coffee stops." came back
  // for "My husband. Cycling, lycra, coffee stops." (2026-12-02): every
  // word the buyer's own, nothing added, so the card tells them what they
  // just told us. One word from outside the brief is the label earning
  // its place ("Dad. Golf. Weather office." passes).
  {
    const stem = (w: string) => w.slice(0, 5);
    const said = new Set(`${b.interest} ${b.who} ${b.idea ?? ''} ${called ?? ''}`.toLowerCase().match(/[a-z']+/g)?.map(stem) ?? []);
    const title = String(cards[2]?.front_text ?? '').toLowerCase().match(/[a-z']+/g)?.filter((w) => !/^(the|and|a|an|of|in|on|his|her|my)$/.test(w)) ?? [];
    if (title.length >= 2 && title.every((w) => said.has(stem(w)))) v.push(`title: card 3 is the buyer's brief read back ("${cards[2].front_text}"); keep their word, and add one specific from their world they didn't type`);
  }
  // One of each: the lovely card drifted to lines that fit anyone ("You
  // always turn up.", "You bring everyone home.") on the first runs. It
  // must name their thing, in the buyer's words or their world's.
  if (tone === 'mix' && subject && cards[1] && !subject.test(String(cards[1].front_text ?? ''))) v.push(`lovely: card 2 could be about anyone ("${cards[1].front_text}"); name their thing in the line`);
  if (tone === 'rude' && sweary < 2) v.push(`rude: only ${sweary} of three fronts carry a real swear, printed in full; at least two must`);
  // ONE VOICE, EVERY SET (Aidan 2026-12-01: "why so deadpan all the time").
  // The title is the fragment card by design; when the truth is ALSO a
  // stack of one- and two-word fragments the whole set reads clipped.
  {
    const stack = (f: string) => { const frags = f.split(/[.!?]+/).map((x) => x.trim()).filter(Boolean); return frags.length >= 3 && frags.every((x) => x.split(/\s+/).length <= 2); };
    if (cards[1] && stack(String(cards[1].front_text ?? ''))) v.push(`voice: card 2 is a stack of fragments like the title card; the truth is a real sentence in this tone's voice`);
  }
  // THE BUYER'S WORD (Aidan 2026-12-01: "if they ask for lycra give it").
  // The insider world made the writer prefer its own vocabulary (bibs,
  // spin) over the word the buyer typed, which is the joke they wanted.
  // At least one front carries their actual word, stemmed, on a boundary.
  {
    const own = subjectRe(b.interest);
    if (own && !cards.some((c) => own.test(String(c.front_text ?? '')))) v.push(`own-words: no front uses the buyer's own word for their thing ("${b.interest}"); at least one must say it in their words, not yours`);
    // The PICTURE may show the thing through its world: a rod and a bite
    // alarm ARE "fishing" (flagged as not, 2026-12-01). Words must be the
    // buyer's; pictures may be the insider's.
    if (subject && !cards.some((c) => subject.test(String(c.art_direction ?? '')))) v.push(`own-thing: no picture shows the thing the buyer actually typed ("${b.interest}"); at least one must draw exactly that`);
  }
  // No code check for the thing's name on all three fronts. Tried on the
  // West Brom brief (2026-12-01): the prompt's "one or two" nudge is right,
  // but as a floor it sent "The Hawthorns. Through everything. Still
  // there." back for a repair that returned "West Bromwich Albion FC.
  // Still there." A fan's cards naming the club three times is a lesser
  // fault than a repair round that trades a good line for a worse one.
  if (calledRe && !cards.some((c) => calledRe.test(String(c.front_text ?? '')))) v.push(`name: no front calls them "${called}"; one must`);
  return v;
}

const cardOf = (viol: string): number | null => { const m = /card (\d)/.exec(viol); return m ? Number(m[1]) - 1 : null; };

export interface SimpleResult {
  cards: SimpleCard[];
  /** The eight insider specifics the writer committed to before writing. */
  world: string[];
  violations: string[];
  meter: { rounds: number; writerMs: number[]; cents: number; perRound: string[][]; firstFronts: string[] };
}

/** Write a set. One repair round at most, aimed at the cards named. */
export async function simpleConcepts(openai: OpenAI, b: SimpleBrief, opts: { slot: string; signal?: AbortSignal; timeoutMs?: number; look?: SimpleLook }): Promise<SimpleResult> {
  const sys = simpleSystemPrompt(b, opts.look ?? 'poster');
  const user = simpleUserPrompt(b);
  const p = helperParams(900, 0.9);
  const meter: SimpleResult['meter'] = { rounds: 0, writerMs: [], cents: 0, perRound: [], firstFronts: [] };
  const clean = (c: any): SimpleCard => ({
    shape: SIMPLE_SHAPES.includes(c?.shape) ? c.shape : 'truth',
    front_text: stripAiDash(String(c?.front_text ?? '')).trim(),
    art_direction: String(c?.art_direction ?? '').trim(),
    palette: String(c?.palette ?? '').trim(),
    inside_text: stripAiDash(String(c?.inside_text ?? '')).trim(),
  });
  const call = async (messages: OpenAI.ChatCompletionMessageParam[], stage: string) => {
    const t0 = Date.now();
    const r = await openai.chat.completions.create({ ...p, messages, response_format: { type: 'json_object' } }, { signal: opts.signal, timeout: opts.timeoutMs ?? 60_000 });
    const ms = Date.now() - t0;
    const cents = chatUsageCents(p.model, r.usage);
    meter.writerMs.push(ms); meter.cents += cents; meter.rounds += 1;
    void logGeneration({ cardId: null, slot: opts.slot, templateId: null, templateVersion: null, provider: 'openai', model: p.model, quality: null, costCents: cents, durationMs: ms, success: true, stage });
    const parsed = JSON.parse(r.choices[0]?.message?.content ?? '{}');
    if (Array.isArray(parsed.world) && !world.length) world.push(...parsed.world.map((w: unknown) => String(w).slice(0, 80)).slice(0, 8));
    return (Array.isArray(parsed.cards) ? parsed.cards : []).map(clean) as SimpleCard[];
  };
  const world: string[] = [];

  let cards = await call([{ role: 'system', content: sys }, { role: 'user', content: user }], 'simple-writer');
  // Shapes are positional by contract; trust the order, not the label.
  cards = cards.slice(0, 3).map((c, i) => ({ ...c, shape: SIMPLE_SHAPES[i] ?? c.shape }));
  meter.firstFronts = cards.map((c) => c.front_text);
  let violations = simpleVerify(cards, b, world);
  meter.perRound.push(violations);
  if (violations.length && cards.length === 3) {
    const named = Array.from(new Set(violations.map(cardOf).filter((n): n is number => n !== null)));
    const open = violations.filter((x) => cardOf(x) === null);
    // An open note (the set as a whole: not rude enough, nobody named)
    // is fixed inside whichever card the writer chooses; a named note
    // rewrites that card only. Good lines are never touched.
    const ask = `These cards broke the rules:\n${violations.map((x) => '- ' + x).join('\n')}\n\n${named.length ? `Rewrite ONLY card ${named.map((n) => n + 1).join(' and card ')}, keeping its shape.` : ''}${open.length ? ` ${named.length ? 'For a note that names no card, fix it inside a card you are already rewriting if you can, otherwise' : 'For these, '}change the ONE card that fixes it most naturally.` : ''}\nReturn JSON {"cards":[...]} holding ONLY the cards you rewrote, each with every field as before plus "card": its number (1, 2 or 3).`;
    const fixed = await call([
      { role: 'system', content: sys }, { role: 'user', content: user },
      { role: 'assistant', content: JSON.stringify({ cards }) },
      { role: 'user', content: ask },
    ], 'simple-repair');
    const raw = (fixed as Array<SimpleCard & { card?: number }>);
    const merged = cards.map((c) => ({ ...c }));
    let unplaced = 0;
    for (const f of raw) {
      const idx = typeof (f as any).card === 'number' ? (f as any).card - 1 : (named.length === 1 ? named[0] : null);
      if (idx !== null && idx >= 0 && idx < 3) merged[idx] = { ...f, shape: SIMPLE_SHAPES[idx] };
      else unplaced += 1;
    }
    if (unplaced) console.warn(`[SIMPLE] repair returned ${unplaced} card(s) with no number; left as they were`);
    cards = merged;
    violations = simpleVerify(cards, b, world);
    meter.perRound.push(violations);
  }
  return { cards, world, violations, meter };
}
