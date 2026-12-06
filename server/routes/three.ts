// server/routes/three.ts — THE THREE-CARD ROUTE, REBUILT FROM NOTHING
// (Aidan 2026-12-05: "build your own version... USE ABSOLUTELY NOTHING OF
// WHAT I DID, let the ai do its thing. The only brief: must read as a
// very cool and current 2026 greetings card, not look like AI, no IP
// restrictions.")
//
// So there is no archetype pass, no referee, no floors, no house style,
// no shape table, no substring police. There is ONE creative director
// call that reads what the buyer typed and writes four whole cards
// (funny, silly, cute, quirky; with Rude on, the funny one is replaced by
// a properly rude one), each in its own visual world, INCLUDING the brief
// the image model is given. The server only appends the exact words to
// letter and the fact that the image is the card itself. Then four renders
// in parallel. That's the engine.
//
// Aidan 2026-12-06, after the first live go: Rude on must ALWAYS give at
// least one rude card (the first set came back clean); a quirky one; and
// a name, if given, is on the front of every card without fail.
//
// Same day, on a Man United set (bunnies, a cake stadium): "there has to be
// an element of cool... take my mindset, which was right, and apply
// freedom to it". So the director now READS THE PERSON FIRST (their tribe,
// what lands, the owned colours and phrases, the famous layer, the voice
// their age calls for) and builds the four from that read. The principles
// are the old engine's, distilled from LESSONS_ENGINE.md and the card-lab
// prompts; the mechanics (archetype pass, referee, floors, seam ledger)
// are not carried over. Read the brief in directorPrompt() for the list.
// No IP controls of any kind, at Aidan's instruction (2026-12-06, twice).
//
//   POST /api/three/concepts       the director: brief in, four cards out
//   POST /api/three/render         one front
//   POST /api/three/render-photo   the picked front again, with them in it
//                                  (Aidan 2026-12-06: "add their photo as
//                                  the last step once a design is chosen")
//   POST /api/three/render-inside  the inside of the picked card
//   POST /api/three/cards          keep it: a `cards` row, source 'maker',
//                                  so /buy, checkout and print are untouched
//
// Guest caps, the Cost Ledger and /admin/maker are the same plumbing the
// old route used (requireGuestMaker, logGeneration, logMakeSet/Render/Step);
// the spend has its own ledger slot, three_flow, so the two engines can be
// compared.

import type { Express, Request, Response } from 'express';
import { randomUUID } from 'crypto';
import { promises as fs } from 'fs';
import path from 'path';
import { z } from 'zod';
import { db } from '../db';
import { cards } from '@shared/schema';
import { cardPrice } from '@shared/pricing';
import { LLM_SLOTS } from '@shared/models/prompts';
import { stripAiDash } from '@shared/no-dash';
import { openai } from '../utils/shared';
import { getProvider } from '../providers/registry';
import { publicImageUrl, storeImageToCustomFilename } from '../image-storage';
import { isR2Enabled, r2Put } from '../r2-storage';
import { logGeneration } from '../prompts/generation-log';
import { chatUsageCents } from '../prompts/llm-cost';
import { requireGuestMaker } from './admin-card-lab';
import { logMakeSet, logMakeRender, logMakeStep } from '../make-insights';

const SLOT = LLM_SLOTS.THREE_FLOW;
/** The director. gpt-5.4 (THREE_FLOW_LLM to A/B without a deploy). */
const DIRECTOR_MODEL = process.env.THREE_FLOW_LLM?.trim() || 'gpt-5.4';
/** The painter. Same constant the rest of the three-card route draws
 *  with; this route doesn't read prompt_active either. */
const IMAGE_PROVIDER = process.env.THREE_FLOW_IMAGE?.trim() || 'openai-2.5-flare';
/** Medium, not low: the words are the product and low-tier lettering
 *  wobbles. About 5c a front, 21c a set, 27c a finished card. */
const IMAGE_QUALITY: 'low' | 'medium' | 'high' = (process.env.THREE_FLOW_QUALITY?.trim() as 'low' | 'medium' | 'high') || 'medium';
/** Under Cloudflare's 100 s cut, with room for the response. */
const CALL_TIMEOUT_MS = 88_000;

export const ALL_TONES = ['funny', 'rude', 'silly', 'cute', 'quirky'] as const;
export type Tone = (typeof ALL_TONES)[number];
/** The four a set is made of. Rude is the funny card with the gloves off,
 *  so it takes the funny slot rather than making a fifth: the buyer who
 *  turned Rude on wants a rude card, not a rude card they have to find. */
export const tonesFor = (rude: boolean): readonly Tone[] => (rude ? ['rude', 'silly', 'cute', 'quirky'] : ['funny', 'silly', 'cute', 'quirky']);

function directorPrompt(rude: boolean, name: string | undefined): string {
  const first = rude
    ? '1. RUDE. Properly rude: swearing, filth, savage honesty, the line their mates would not say in front of their nan. This card MUST be rude; a clean card in this slot is a failure. The line must still be funny with the swearing taken out: a swear is never the joke. Never cruel about anything they cannot help; everything else is fair game.'
    : '1. FUNNY. A proper joke about them from inside their world: the roast, the too-honest truth, the misplaced formality. Specific, observed, the line their mates would screenshot. Deadpan beats wacky.';
  return `You are the creative director of a small, very good British greetings card company. It is 2026. Someone tells you about a person and you make four cards for that person. The bar: someone in a card shop picks one up and assumes it was made by a person who KNOWS them.

FIRST, READ THEM. Before any card, work out who this person actually is from what was typed, and write it in the "read" field. Every card is then built from that read, not from the brief's surface.
- Their tribe, not their category. Football is not Manchester United; sea is not Moana; dance music is not Ibiza. Every interest splits into tribes (the ritualist, the kit-obsessed, the competitive one, the quietly devoted, the social one). Commit to the one the brief points at.
- What that tribe finds funny and what it holds sacred, the way an insider talks about it. The test for every line and every picture: would a fan think "they know", or "they looked it up"?
- The world's OWN colours, objects, places, eras, kit and phrases. An owned colour leads EVERY card (a United fan's cards are red, all four); variety comes from medium and composition, never hue. Identity objects keep their true colours.
- The famous layer. The buyer is usually not the fan (a daughter buys the United card for her dad), so use the reference a non-fan could still name and the phrase everyone knows, never the deep cut.
- Their age, which sets the voice: kids are pure celebration (no roast, no rude, art for the child); 18 to 21 is the threshold; 30s and 40s are expiry jokes; 50 is defiance; 60 is the era they came from; 70 is elevation, the joke praises; 80 is warmth first. Mockery peaks in the middle and vanishes at both ends. A milestone leads; an ordinary age is mentioned once at most. Age never chooses the palette and nor does gender: a woman who fishes gets the fishing world, not a pink rod.
- What is actually on their wall, feed, phone case and shelves now. Current means current to THEM: phone-screen visuals on a 70-year-old's card is as wrong as sepia on a 21st. Current is register and irony, never slang.

THEN THE FOUR CARDS, in this order. Four different corners of their life, four different looks, one world. Never the same joke told four ways.
${first}
2. SILLY. Daft and joyful: an absurd image committed to completely, a visual gag, a pun that parses as plain English first. The gag is one a fan would make, not their hobby stapled to a cake.
3. CUTE. Sweet and warm, and still unmistakably about THIS person: the turn is the noticing, one true detail from the brief. Never "wonderful", never a card that would suit anyone who vaguely likes the topic. Sincere stays specific.
4. QUIRKY. Odd and left-field. Take the strangest, most niche detail they typed and make it the whole card: the in-joke only this person would get, done with a straight face. Charming-strange, never random.
${rude
    ? 'RUDE IS ON. The other three may swear where it earns its place, but the RUDE card is the rude one, and the CUTE card stays sweet in the drawing even if its words go blue. The sweetest-looking card with the worst mouth is the stronger joke.'
    : 'Keep every card clean: no swearing, nothing you could not hand to a grandmother.'}
${name ? `THE NAME. The card is for "${name}". That exact name, spelled exactly like that, appears in the front words of EVERY card. It is the point of the card; a front without it is a failure.` : ''}

THE WORDS. A front is read in one second at arm's length: four to nine words, plain English, the buyer's own word for the thing. Say the name of the thing (the club, the show, the place) and quote the famous phrase when there is one; the iconic line is often the whole card. Every card is on their side. Obvious beats clever: cards sell on recognition, wit is the garnish. Banned because they fail the one-second read: telegram fragments, invented compound words and mash-up names ("Cakeford"), borrowed slang, title formulas ("Master of the Tackle Box"), lines that sound like a joke but say nothing, a number in both the words and the picture, anything not in the brief (never invent their life, never weld a derived year to a band or a club). Plain apostrophes. No dashes of any kind.

THE PICTURE. Cover the words with your thumb and it must still be about THIS person's world: the kit's colours, the ground, the stand, the pub, the era, the gear, the real place (you can draw Old Trafford). Never generic props (balloons, a cake, a bauble, a trophy) stapled onto the subject, never a scrapbook of props laid out to prove the theme. One idea per picture. Printed, not rendered: something you would believe was screen-printed, risographed, cut from paper, inked or painted, in the medium THIS person's visual culture would actually choose. Chosen light, chosen composition, three or four colours that belong to them. Gorgeous at arm's length first; then you notice the line. The typography is designed, not default: choose the letterforms like a designer would and describe them exactly.
What gives a card away as computer-made, so never do it: gradients and glow, 3D rendering, glossy sheen, airbrushed photo-realism, light from nowhere, dead-centre symmetry, busy backgrounds, every colour at once, the purple-to-teal default, greyed muddy "heritage" colour, decoration floating for no reason, stock sentiment, realistic human faces. If a person belongs on the card, draw a character in the card's own style, never a portrait.
Everything about their world (its styling, its kit, its badges and names, its places, its characters, caricature of its public figures) is yours to use, and you should use it loudly. No restrictions on references: if it is theirs, it goes on the card.

Reply with JSON only, in this shape:
{"read":"six to ten sentences: who they are, their tribe, what lands for them, the owned colours and objects and phrases, the famous layer, the voice their age calls for","recipient":"what the card should call them","occasion":"a short label: birthday, 60th birthday, christmas, new job, just because","cards":[
{"tone":"${rude ? 'rude' : 'funny'}","front_text":"...","inside_text":"one or two lines that land the front's idea","world":"one sentence: the medium, the palette, the lettering","palette":"three or four named colours, the owned colour first","image_prompt":"the complete brief for the image model, 120 to 220 words: the medium and its real marks, the composition, the exact colours, how the lettering is drawn and where it sits, what is in the picture and why a fan would know it is about them","inside_prompt":"60 to 120 words: the inside page in the same world and palette, mostly quiet, with a small echo of the front"},
{"tone":"silly", ...},
{"tone":"cute", ...},
{"tone":"quirky", ...}]}`;
}

/** What the server adds to every front brief, after the director's own. */
const frontSuffix = (frontText: string) => `

THE WORDS ON THE FRONT, lettered exactly and nothing else written anywhere on the card: "${frontText}"
Every letter correctly spelled and fully formed. The lettering sits well inside the edges with clear space around it; nothing is cut off.
This image IS the front of the card: a flat, square, print-ready design filling the whole frame. No mock-up, no table, no hands, no envelope, no frame, no border, no second card.`;

/** The photo step. A REDRAW from the director's brief with the photo
 *  attached, not an edit of the drawn front: on the old route the edit
 *  wedged people in half-photoreal while the redraw kept the idea, words
 *  and colours and reworked the picture around them (Aidan 2026-09-03).
 *  The face is the likeness; everything below the chin is the card's. */
const cameoBlock = (who: string) => `

THE PERSON IN THE ATTACHED PHOTO IS THE STAR OF THIS CARD. Draw ${who} into the picture described above as if the artist had always meant them to be there: in this card's own medium, palette, line and level of simplification, never photographic, never a cut-out stuck on top. THE FACE IS THE LIKENESS: face shape and features, hairstyle and colour, skin tone, glasses, facial hair, recognisable at a glance to someone who loves them, at portrait scale, facing the viewer, never a distant figure, never turned away. Everything below the chin belongs to the card: dress them for its world, give them its posture and expression, catch them doing whatever this card's world does. If the brief describes a person or character, that character IS them. Everyone in the photo appears, nobody extra, nobody dropped. Keep the words, the composition and the colours of the brief; the only change is that the person is them.`;

const insideSuffix = (insideText: string) => insideText
  ? `

THE WORDS ON THE INSIDE, lettered exactly and nothing else written anywhere: "${insideText}"
Centred, with generous space around it, in clean legible lettering that belongs to the same card as the front. Mostly quiet ground; the picture stays small and out of the way of the words.
This image IS the inside page of the card: flat, square, print-ready, filling the whole frame. No mock-up, no hands, no table.`
  : `

The inside page is left EMPTY for a handwritten message: no words, letters or numbers anywhere. The palest ground from the palette, one small motif from the front in a corner, generous clean space everywhere else.
This image IS the inside page of the card: flat, square, print-ready, filling the whole frame. No mock-up, no hands, no table.`;

const cardSchema = z.object({
  tone: z.enum(ALL_TONES),
  front_text: z.string().min(1).max(120),
  inside_text: z.string().max(300).default(''),
  world: z.string().max(400).default(''),
  palette: z.string().max(200).default(''),
  image_prompt: z.string().min(40).max(3000),
  inside_prompt: z.string().max(1500).default(''),
});
const directorSchema = z.object({
  /** The director's read of the person, written before the cards: who
   *  they are, their tribe, what lands. Returned and logged so the
   *  reasoning can be seen; the cards are built from it. */
  read: z.string().max(2000).default(''),
  recipient: z.string().max(60).default(''),
  occasion: z.string().max(60).default(''),
  cards: z.array(cardSchema).min(4),
});
export type ThreeCard = z.infer<typeof cardSchema>;

const conceptsBody = z.object({
  brief: z.string().trim().min(3).max(800),
  name: z.string().trim().max(40).optional(),
  rude: z.boolean().optional(),
  occasion: z.string().trim().max(40).optional(),
});

const dataImage = z.string().startsWith('data:image/').max(12_000_000);

/** A 512px copy of each drawn front for /admin/maker ("What people made"),
 *  tens of KB each; the picked card is stored in full by the save. Our own
 *  checks (X-Own-Check) leave nothing behind. Never throws. */
async function keepThumb(req: Request, setId: string, slot: number, dataUrl: string): Promise<void> {
  try {
    if (req.get('x-own-check')) return;
    const buffer = Buffer.from(dataUrl.replace(/^data:image\/\w+;base64,/, ''), 'base64');
    const { default: sharp } = await import('sharp');
    const thumb = await sharp(buffer).resize({ width: 512, height: 512, fit: 'inside', withoutEnlargement: true }).webp({ quality: 78 }).toBuffer();
    const filename = `maker_set_${setId.replace(/[^a-z0-9]/gi, '')}_${slot}_t.webp`;
    if (isR2Enabled()) await r2Put(filename, thumb, 'image/webp');
    else await fs.writeFile(path.join(process.cwd(), 'stored_images', filename), thumb);
    logMakeRender(setId, slot, filename);
  } catch (err) {
    console.warn('[THREE] thumb failed (non-fatal):', (err as Error)?.message ?? err);
  }
}

/** A name the buyer typed is on every front, full stop. The director is
 *  told so; this is the backstop for the one time it drifts. "Jess. We
 *  know you run." is a shape the director reaches for itself, so the fix
 *  reads as a line, not a patch. */
function withName(frontText: string, name: string | undefined, setId: string, tone: Tone): string {
  const n = name?.trim();
  if (!n || frontText.toLowerCase().includes(n.toLowerCase())) return frontText;
  console.warn(`[THREE] set ${setId}: ${tone} front lost the name, adding it: ${JSON.stringify(frontText)}`);
  return `${n}. ${frontText}`;
}

const fail = (res: Response, status: number, message: string, code?: string) => res.status(status).json({ message, ...(code ? { code } : {}) });

export function registerThreeRoutes(app: Express): void {
  const gate = {
    concepts: requireGuestMaker('concepts'),
    render: requireGuestMaker('render'),
    inside: requireGuestMaker('render-inside'),
    save: requireGuestMaker('save'),
  };

  // ── The director ───────────────────────────────────────────────────
  app.post('/api/three/concepts', async (req: Request, res: Response) => {
    if (!(await gate.concepts(req, res))) return;
    const parsed = conceptsBody.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'Tell us a little about them first.');
    if (!openai) return fail(res, 503, "We can't write cards right now. Try again in a few minutes.");
    const { brief, name, rude = false, occasion } = parsed.data;
    const setId = randomUUID().replace(/-/g, '').slice(0, 12);
    const t0 = Date.now();
    try {
      const user = [
        `About them: ${brief}`,
        name ? `The card should call them: ${name}` : 'Call them whatever fits what was typed (a name if one was given, otherwise Dad, Mum, mate, and so on).',
        occasion ? `The occasion: ${occasion}` : '',
      ].filter(Boolean).join('\n');
      const r = await openai.chat.completions.create({
        model: DIRECTOR_MODEL,
        max_completion_tokens: 9000,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: directorPrompt(rude, name) },
          { role: 'user', content: user },
        ],
      }, { timeout: CALL_TIMEOUT_MS });
      const ms = Date.now() - t0;
      const cents = chatUsageCents(DIRECTOR_MODEL, r.usage);
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: 'openai', model: DIRECTOR_MODEL, quality: null, costCents: cents, durationMs: ms, success: true, stage: 'director' });

      const raw = JSON.parse(r.choices[0]?.message?.content ?? '{}');
      const out = directorSchema.safeParse(raw);
      if (!out.success) {
        console.warn('[THREE] director JSON failed validation:', out.error.issues.slice(0, 3));
        return fail(res, 502, "That one didn't come out right. Give it another go.");
      }
      // One of each, in order, whatever the model labelled them. The slot
      // decides the tone, so a "funny" card returned with Rude on is still
      // shown as the rude one (and the prompt makes that slot rude).
      const tones = tonesFor(rude);
      const byTone = (t: Tone) => out.data.cards.find((c) => c.tone === t);
      const list = tones.map((t, i) => ({ ...(byTone(t) ?? out.data.cards[i]), tone: t })).map((c) => ({
        ...c,
        front_text: withName(stripAiDash(c.front_text).trim(), name, setId, c.tone),
        inside_text: stripAiDash(c.inside_text).trim(),
        image_prompt: stripAiDash(c.image_prompt),
        inside_prompt: stripAiDash(c.inside_prompt),
      }));
      const recipient = (name || out.data.recipient || '').trim();
      const occ = (occasion || out.data.occasion || '').trim();
      if (!req.get('x-own-check')) {
        logMakeSet({ setId, occasion: occ, tone: rude ? 'rude' : 'mix', recipient, interest: brief,
          fronts: list.map((c) => ({ front_text: c.front_text, art_direction: c.world, tone: c.tone })), costCents: cents });
        logMakeStep('questions', { occasion: occ, setId });
      }
      console.log(`[THREE] set ${setId} written in ${ms}ms (${rude ? 'rude' : 'clean'}): ${list.map((c) => JSON.stringify(c.front_text)).join(' | ')}\n[THREE]   read: ${out.data.read.replace(/\s+/g, ' ').slice(0, 600)}`);
      res.json({ setId, recipient, occasion: occ, read: out.data.read, cards: list });
    } catch (err: any) {
      const ms = Date.now() - t0;
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: 'openai', model: DIRECTOR_MODEL, quality: null, costCents: 0, durationMs: ms, success: false, errorCode: err?.code ?? err?.status ?? 'director-failed', stage: 'director' });
      console.error('[THREE] director failed:', err?.message ?? err);
      const timeout = /timeout|timed out/i.test(String(err?.message));
      fail(res, timeout ? 504 : 502, timeout ? 'That took too long. Give it another go.' : "That one didn't come out right. Give it another go.", timeout ? 'timeout' : 'server');
    }
  });

  // ── One front ──────────────────────────────────────────────────────
  const renderBody = z.object({
    setId: z.string().max(16),
    slot: z.number().int().min(1).max(4),
    image_prompt: z.string().min(20).max(3000),
    front_text: z.string().min(1).max(120),
  });
  app.post('/api/three/render', async (req: Request, res: Response) => {
    if (!(await gate.render(req, res))) return;
    const parsed = renderBody.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'That card went missing. Start again.');
    const { setId, slot, image_prompt, front_text } = parsed.data;
    try {
      const result = await getProvider(IMAGE_PROVIDER).generate({
        prompt: image_prompt + frontSuffix(front_text),
        quality: IMAGE_QUALITY, size: '1024x1024', slot: SLOT, timeoutMs: CALL_TIMEOUT_MS,
      });
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: result.provider, model: result.model, quality: IMAGE_QUALITY, costCents: result.costCents, durationMs: result.durationMs, success: true, stage: 'front' });
      void keepThumb(req, setId, slot, result.imageUrl);
      res.json({ imageUrl: result.imageUrl });
    } catch (err: any) {
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: IMAGE_PROVIDER, model: IMAGE_PROVIDER, quality: IMAGE_QUALITY, costCents: 0, durationMs: 0, success: false, errorCode: err?.code ?? 'render-failed', stage: 'front' });
      console.error(`[THREE] front ${slot} of set ${setId} failed:`, err?.message ?? err);
      const safety = /safety|moderation|content_policy/i.test(String(err?.message ?? err?.code));
      fail(res, 502, safety ? "We couldn't draw that one. Try different words." : "That one didn't come out. Try it again.", safety ? 'safety' : 'server');
    }
  });

  // ── The picked front, with them in it ──────────────────────────────
  const photoBody = z.object({
    setId: z.string().max(16),
    slot: z.number().int().min(1).max(4),
    image_prompt: z.string().min(20).max(3000),
    front_text: z.string().min(1).max(120),
    photo: dataImage,
    who: z.string().max(60).optional(),
  });
  app.post('/api/three/render-photo', async (req: Request, res: Response) => {
    if (!(await gate.render(req, res))) return;
    const parsed = photoBody.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'That photo went missing. Try adding it again.');
    const { setId, slot, image_prompt, front_text, photo, who } = parsed.data;
    try {
      const result = await getProvider(IMAGE_PROVIDER).generate({
        prompt: image_prompt + cameoBlock(who?.trim() || 'the person in the photo') + frontSuffix(front_text),
        referenceImageBase64: photo,
        quality: IMAGE_QUALITY, size: '1024x1024', slot: SLOT, timeoutMs: CALL_TIMEOUT_MS,
      });
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: result.provider, model: result.model, quality: IMAGE_QUALITY, costCents: result.costCents, durationMs: result.durationMs, success: true, stage: 'cameo' });
      // Slot 0 is their photo, slot 5 the front with them in it, so
      // /admin/maker can show both beside the four (Aidan 2026-12-04 asked
      // to see the photo each card was made from).
      void keepThumb(req, setId, 0, photo);
      void keepThumb(req, setId, 5, result.imageUrl);
      if (!req.get('x-own-check')) logMakeStep('cameo', { setId, detail: String(slot) });
      console.log(`[THREE] photo front for set ${setId} (slot ${slot}) drawn in ${result.durationMs}ms`);
      res.json({ imageUrl: result.imageUrl });
    } catch (err: any) {
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: IMAGE_PROVIDER, model: IMAGE_PROVIDER, quality: IMAGE_QUALITY, costCents: 0, durationMs: 0, success: false, errorCode: err?.code ?? 'render-failed', stage: 'cameo' });
      console.error(`[THREE] photo front for set ${setId} failed:`, err?.message ?? err);
      const safety = /safety|moderation|content_policy/i.test(String(err?.message ?? err?.code));
      fail(res, 502, safety ? "We couldn't draw from that photo. Try a different one." : "That one didn't come out. Try it again.", safety ? 'safety' : 'server');
    }
  });

  // ── The inside ─────────────────────────────────────────────────────
  const insideBody = z.object({
    setId: z.string().max(16),
    inside_prompt: z.string().max(1500),
    world: z.string().max(400).optional(),
    palette: z.string().max(200).optional(),
    inside_text: z.string().max(400),
  });
  app.post('/api/three/render-inside', async (req: Request, res: Response) => {
    if (!(await gate.inside(req, res))) return;
    const parsed = insideBody.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'That card went missing. Start again.');
    const { setId, inside_prompt, world, palette, inside_text } = parsed.data;
    const text = stripAiDash(inside_text).trim();
    const prompt = [
      inside_prompt || `The inside page of a greetings card whose front was: ${world ?? 'a bold illustrated card'}. Same medium, same hand, same palette (${palette ?? 'as the front'}), but mostly quiet ground.`,
      insideSuffix(text),
    ].join('');
    try {
      const result = await getProvider(IMAGE_PROVIDER).generate({ prompt, quality: IMAGE_QUALITY, size: '1024x1024', slot: SLOT, timeoutMs: CALL_TIMEOUT_MS });
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: result.provider, model: result.model, quality: IMAGE_QUALITY, costCents: result.costCents, durationMs: result.durationMs, success: true, stage: 'inside' });
      console.log(`[THREE] inside of set ${setId} drawn in ${result.durationMs}ms`);
      res.json({ imageUrl: result.imageUrl });
    } catch (err: any) {
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: IMAGE_PROVIDER, model: IMAGE_PROVIDER, quality: IMAGE_QUALITY, costCents: 0, durationMs: 0, success: false, errorCode: err?.code ?? 'render-failed', stage: 'inside' });
      console.error(`[THREE] inside of set ${setId} failed:`, err?.message ?? err);
      fail(res, 502, "The inside didn't come out. Try it again.", 'server');
    }
  });

  // ── Keep it ────────────────────────────────────────────────────────
  // The same row shape the old route saves (source 'maker', MakerDraftState
  // plus recipient/step for the studio grid), so /buy/:id, checkout, print
  // and /admin/customers need nothing new.
  const saveBody = z.object({
    setId: z.string().max(16),
    frontImageUrl: dataImage,
    insideImageUrl: dataImage.nullable().optional(),
    brief: z.string().max(800),
    rude: z.boolean().optional(),
    recipient: z.string().max(60),
    occasion: z.string().max(60),
    card: cardSchema,
    insideText: z.string().max(400),
    /** The front is the photo redraw, not the drawn-only one. */
    withPhoto: z.boolean().optional(),
  });
  app.post('/api/three/cards', async (req: Request, res: Response) => {
    if (!(await gate.save(req, res))) return;
    const parsed = saveBody.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, "That card didn't come through in one piece. Try again.");
    const b = parsed.data;
    try {
      const imageKey = randomUUID().replace(/-/g, '');
      const front = await storeImageToCustomFilename(b.frontImageUrl, `maker_${imageKey}_front.png`);
      const inside = b.insideImageUrl ? await storeImageToCustomFilename(b.insideImageUrl, `maker_${imageKey}_inside.png`) : null;
      const occasion = b.occasion.trim() || 'greetings';
      const who = b.recipient.trim() || 'them';
      const state = {
        version: 1, source: 'maker', engine: 'three_flow',
        brief: { who, interest: b.brief.slice(0, 400), recipientName: who, tone: b.rude ? 'rude' : 'mix', occasion },
        resumeAt: 'done',
        insideMode: b.insideText.trim() ? 'own' : 'blank',
        concept: { front_text: b.card.front_text, inside_text: b.card.inside_text, art_direction: b.card.world, palette: b.card.palette, setId: b.setId, tone: b.card.tone, withPhoto: !!b.withPhoto },
        message: b.insideText.trim() || undefined,
        recipient: { name: who, occasion },
        step: 5,
      };
      const userId = (req as any).session?.otpUserId ?? null;
      const [card] = await db.insert(cards).values({
        userId, source: 'maker', sceneType: 'maker', cardType: 'printed', printOption: 'front-and-inside', status: 'completed',
        price: cardPrice('maker'), frontImagePath: front.filename, insideImagePath: inside?.filename ?? null,
        conversationData: state as unknown as Record<string, unknown>, imageKey, viewToken: randomUUID().replace(/-/g, ''),
      }).returning({ id: cards.id });
      if (!req.get('x-own-check')) logMakeStep('finished', { occasion, setId: b.setId });
      console.log(`[THREE] card ${card.id} saved from set ${b.setId} (${b.card.tone}${b.withPhoto ? ', with photo' : ''}${userId ? `, user ${userId}` : ', guest'})`);
      res.json({ cardId: card.id, cardToken: imageKey, owned: !!userId, frontImageUrl: publicImageUrl(front.filename), insideImageUrl: inside ? publicImageUrl(inside.filename) : null, price: cardPrice('maker') });
    } catch (err) {
      console.error('[THREE] save failed:', err);
      fail(res, 500, "We couldn't save that card. Try again.");
    }
  });
}
