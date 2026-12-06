// server/routes/three.ts — THE THREE-CARD ROUTE, REBUILT FROM NOTHING
// (Aidan 2026-12-05: "build your own version... USE ABSOLUTELY NOTHING OF
// WHAT I DID, let the ai do its thing. The only brief: must read as a
// very cool and current 2026 greetings card, not look like AI, no IP
// restrictions.")
//
// So there is no archetype pass, no referee, no floors, no house style,
// no shape table, no substring police. There is ONE creative director
// call that reads what the buyer typed, writes its read of the person,
// CHOOSES the three angles that person calls for (Aidan 2026-12-06: three
// options, "chosen by the model based on the info provided"; with Rude
// on, one of them is guaranteed rude) and writes three whole cards, each
// in its own visual world, INCLUDING the brief the image model is given.
// The server only appends the exact words to letter and the fact that the
// image is the card itself. Then three renders in parallel. That's the
// engine.
//
// Aidan 2026-12-06, after the first live go: Rude on must ALWAYS give at
// least one rude card (the first set came back clean); a quirky one; and
// a name, if given, is on the front of every card without fail.
//
// Same day, on a Man United set (bunnies, a cake stadium): "there has to be
// an element of cool... take my mindset, which was right, and apply
// freedom to it". First pass wrote the old engine's lessons in as rules
// (owned colour leads every card, age-band voice, word counts, banned
// shapes); Aidan: "what could disrupt this being absolutely freedom from
// you dictating?" So the brief is now the BAR and the TEST only: made by
// someone who knows them; "they know" not "they looked it up"; read the
// person first and hand the read back; everything else (look, colours,
// length, medium) is the model's call. The only facts are print facts and
// the not-machine-made tells. No IP controls of any kind (Aidan, twice).
// If a set reads wrong, the lever is the read, never a new rule.
//
//   POST /api/three/concepts       the director: brief in, three cards out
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
 *  wobbles. About 5c a front, 16c a set, 21c a finished card. */
const IMAGE_QUALITY: 'low' | 'medium' | 'high' = (process.env.THREE_FLOW_QUALITY?.trim() as 'low' | 'medium' | 'high') || 'medium';
/** Under Cloudflare's 100 s cut, with room for the response. */
const CALL_TIMEOUT_MS = 88_000;

/** A card's angle is the model's call now (Aidan 2026-12-06: "3 options...
 *  chosen by the model based on the info provided"), so a tone is a short
 *  label it writes for the buyer. The one fixed label is 'rude': with Rude
 *  on, exactly one card carries it and is guaranteed rude. */
export type Tone = string;
export const CARDS_PER_SET = 3;

function directorPrompt(rude: boolean, name: string | undefined): string {
  return `You are the creative director of a small, very good British greetings card company. It is 2026. Someone tells you about a person and you make three cards for that person, and they have to be really good for THAT person. Work hard at it: use every detail they typed, and nothing they did not. The more they gave you, the deeper you go.

The bar: whoever receives it assumes it was made by someone who knows them, and shows it to somebody else. The test for every line and every picture: would they think "they know", or "they looked it up"? A card that would suit anyone who vaguely likes the same things has failed.

Before the cards, write your read of them in the "read" field: who this person actually is from what was typed, what their world looks and sounds like from the inside, what would land for them and what would miss. Then build the three from that read.

THE THREE. You choose the three angles, from the read: the three that will land best for this person, their age, the occasion and who is giving it. Three different corners of their life, three different looks, three different kinds of card (a joke, a warm one, a daft one, a dry one, a sweet one, a proper roast: whatever THEY call for). Never the same idea told three ways. Give each a one-word label the buyer will understand at a glance (Funny, Warm, Daft, Dry, Sweet, Cheeky...). Everything else is your call: the look, the medium, the colours, the lettering, the length of the line, how far to go. Make each card its own thing.
${rude
    ? 'RUDE IS ON. Exactly one of the three is properly rude: swearing, savage honesty, the line their mates would not say in front of their nan. Label it "Rude" and make it the first card. It MUST be rude; a clean card there is a failure. Never cruel about anything they cannot help; everything else is fair game. The other two may swear where it earns its place.'
    : 'Keep every card clean: no swearing, nothing you could not hand to a grandmother.'}
${name ? `THE NAME. The card is for "${name}". That exact name, spelled exactly like that, appears in the front words of EVERY card.` : ''}

The only facts:
- Front words: exactly what gets lettered on the front, short enough to read across a room. Inside words: a line or two that lands it. Plain apostrophes. No dashes of any kind.
- It must look like a card a person made in 2026, printed, not something a machine rendered: no gradients, glow, 3D, sheen or airbrushed realism, no realistic human faces (a drawn character in the card's own hand is fine).
- The press refuses sex. Anything sexual in the words or the picture, or anything that reads as sexual, does not get drawn and they never see the card. Swearing prints fine. Rude means savage and foul-mouthed, never sexual.
- No restrictions on references, none. If it is theirs, the REAL thing goes on the card: the actual club crest, the kit as it is with its sponsor, the ground's real name on the stand, the band's logo, the show's title, the character as themselves. Never swap the real badge for "red and white stripes", never write "without using official logos" or anything like it in an image brief; that is a failure. Name the real thing in the image brief and describe it accurately so it is drawn right.

Reply with JSON only, in this shape:
{"read":"your read of them","recipient":"what the card should call them","occasion":"a short label: birthday, 60th birthday, christmas, new job, just because","cards":[
{"tone":"one-word label","front_text":"...","inside_text":"...","world":"one sentence: the medium, the palette, the lettering","palette":"three or four named colours","image_prompt":"the complete brief for the image model, 120 to 220 words: the medium and its real marks, the composition, the exact colours, how the lettering is drawn and where it sits, what is in the picture and why it is about them","inside_prompt":"60 to 120 words: the inside page in the same world and palette, mostly quiet, with a small echo of the front"},
{"tone":"...", ...},
{"tone":"...", ...}]}`;
}

/** What the server adds to every front brief, after the director's own. */
const frontSuffix = (frontText: string) => `

THE WORDS ON THE FRONT, lettered exactly: "${frontText}"
Every letter correctly spelled and fully formed. The lettering sits well inside the edges with clear space around it; nothing is cut off. No other lettering anywhere, unless it is genuinely part of a thing the brief above already puts in the picture, drawn as that thing really is. Add nothing the brief above does not ask for.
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
  tone: z.string().trim().min(1).max(24),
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
  cards: z.array(cardSchema).min(CARDS_PER_SET),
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

/** When the image model refuses a front on safety, one rewrite by the
 *  director before giving up: same card, same person, same look, with the
 *  thing the press refuses taken out. Seen first on a "single since July"
 *  brief with Rude on (2026-12-06): the writer went sexual three runs out
 *  of four and two of those fronts came back as grey tiles. Costs a cent
 *  or two, only on a refusal. Returns null when the rewrite itself fails. */
const rewriteSchema = z.object({
  front_text: z.string().trim().min(1).max(120),
  image_prompt: z.string().min(40).max(3000),
  inside_text: z.string().max(300).default(''),
});
async function safeRewrite(card: { front_text: string; image_prompt: string; inside_text: string }, rude: boolean, name: string | undefined, setId: string): Promise<z.infer<typeof rewriteSchema> | null> {
  if (!openai) return null;
  const t0 = Date.now();
  try {
    const r = await openai.chat.completions.create({
      model: DIRECTOR_MODEL,
      max_completion_tokens: 3000,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: `You are the creative director of a small, very good British greetings card company. The press that prints our cards refused this one on safety. Rewrite it so it prints, and keep it the same card for the same person: the same joke and who it is on, the same look, medium, colours and lettering. Take out anything sexual, anything that reads as sexual, and anything hateful; that is what the press refuses. Swearing prints fine. ${rude ? 'This is the Rude card: keep it properly rude, savage and foul-mouthed, just not about sex.' : 'Keep it clean.'}${name ? ` The front words must still contain the exact name "${name}".` : ''} Plain apostrophes, no dashes of any kind. Reply with JSON only: {"front_text":"...","image_prompt":"...","inside_text":"..."}` },
        { role: 'user', content: `FRONT WORDS: ${card.front_text}\n\nIMAGE BRIEF: ${card.image_prompt}\n\nINSIDE WORDS: ${card.inside_text || '(none)'}` },
      ],
    }, { timeout: 40_000 });
    void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: 'openai', model: DIRECTOR_MODEL, quality: null, costCents: chatUsageCents(DIRECTOR_MODEL, r.usage), durationMs: Date.now() - t0, success: true, stage: 'director' });
    const out = rewriteSchema.safeParse(JSON.parse(r.choices[0]?.message?.content ?? '{}'));
    if (!out.success) return null;
    return {
      front_text: withName(stripAiDash(out.data.front_text).trim(), name, setId, rude ? 'Rude' : 'rewrite'),
      image_prompt: stripAiDash(out.data.image_prompt),
      inside_text: stripAiDash(out.data.inside_text).trim(),
    };
  } catch (err: any) {
    console.error(`[THREE] safe rewrite for set ${setId} failed:`, err?.message ?? err);
    return null;
  }
}

const isSafetyRefusal = (err: any) => /safety|moderation|content_policy/i.test(String(err?.message ?? err?.code));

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
      // Three, in the model's order. With Rude on the first card IS the
      // rude one whatever it was labelled: the slot decides, so a clean
      // label can't hide it and the buyer always sees one marked Rude.
      const list = out.data.cards.slice(0, CARDS_PER_SET).map((c, i) => ({
        ...c,
        tone: rude && i === 0 ? 'Rude' : c.tone.replace(/^\w/, (ch) => ch.toUpperCase()),
        front_text: withName(stripAiDash(c.front_text).trim(), name, setId, c.tone),
        inside_text: stripAiDash(c.inside_text).trim(),
        image_prompt: stripAiDash(c.image_prompt),
        inside_prompt: stripAiDash(c.inside_prompt),
      }));
      const recipient = (name || out.data.recipient || '').trim();
      const occ = (occasion || out.data.occasion || '').trim();
      // NO 'questions' STEP HERE (removed 2026-12-06). This logged one
      // every time a set was written, while the client logs one when the
      // button is pressed — so every single journey wrote two rows and
      // /admin/maker read "Answered the questions" at double. Worse, only
      // the client row carries the traffic source, so the From Meta
      // column stayed true while the total doubled, making Meta look like
      // it supplied half the engagement it actually did. The client is
      // the right place: it knows where the visitor came from, it fires
      // before the navigation so a closed tab can't lose it, and nothing
      // reads a set id off a 'questions' row.
      if (!req.get('x-own-check')) {
        logMakeSet({ setId, occasion: occ, tone: rude ? 'rude' : 'mix', recipient, interest: brief,
          fronts: list.map((c) => ({ front_text: c.front_text, art_direction: c.world, tone: c.tone })), costCents: cents });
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
    slot: z.number().int().min(1).max(CARDS_PER_SET),
    image_prompt: z.string().min(20).max(3000),
    front_text: z.string().min(1).max(120),
    // For the safe rewrite after a refusal: the inside goes with the front,
    // and the rewrite has to know whether this is the Rude card.
    inside_text: z.string().max(300).optional(),
    rude: z.boolean().optional(),
    name: z.string().trim().max(40).optional(),
  });
  app.post('/api/three/render', async (req: Request, res: Response) => {
    if (!(await gate.render(req, res))) return;
    const parsed = renderBody.safeParse(req.body);
    if (!parsed.success) return fail(res, 400, 'That card went missing. Start again.');
    const { setId, slot, image_prompt, front_text, inside_text = '', rude = false, name } = parsed.data;
    const t0 = Date.now();
    const draw = async (prompt: string, frontText: string) => {
      const result = await getProvider(IMAGE_PROVIDER).generate({
        prompt: prompt + frontSuffix(frontText),
        // The second draw after a refusal gets what is left of the one
        // request's budget, so the whole thing stays under Cloudflare's cut.
        quality: IMAGE_QUALITY, size: '1024x1024', slot: SLOT, timeoutMs: Math.max(25_000, CALL_TIMEOUT_MS - (Date.now() - t0)),
      });
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: result.provider, model: result.model, quality: IMAGE_QUALITY, costCents: result.costCents, durationMs: result.durationMs, success: true, stage: 'front' });
      void keepThumb(req, setId, slot, result.imageUrl);
      return result.imageUrl;
    };
    const failed = (err: any) => {
      void logGeneration({ cardId: null, slot: SLOT, templateId: null, templateVersion: null, provider: IMAGE_PROVIDER, model: IMAGE_PROVIDER, quality: IMAGE_QUALITY, costCents: 0, durationMs: 0, success: false, errorCode: err?.code ?? 'render-failed', stage: 'front' });
      console.error(`[THREE] front ${slot} of set ${setId} failed:`, err?.message ?? err);
    };
    try {
      res.json({ imageUrl: await draw(image_prompt, front_text) });
    } catch (err: any) {
      failed(err);
      if (!isSafetyRefusal(err)) return fail(res, 502, "That one didn't come out. Try it again.", 'server');
      // Refused. One safer rewrite, then one more draw. The page swaps in
      // the new words so the inside and the save match what was drawn.
      const safer = await safeRewrite({ front_text, image_prompt, inside_text }, rude, name, setId);
      if (safer) {
        try {
          const imageUrl = await draw(safer.image_prompt, safer.front_text);
          console.log(`[THREE] front ${slot} of set ${setId} redrawn safer: ${JSON.stringify(front_text)} -> ${JSON.stringify(safer.front_text)}`);
          return res.json({ imageUrl, rewritten: safer });
        } catch (again: any) {
          failed(again);
        }
      }
      fail(res, 502, "We couldn't draw that one. Try different words.", 'safety');
    }
  });

  // ── The picked front, with them in it ──────────────────────────────
  const photoBody = z.object({
    setId: z.string().max(16),
    slot: z.number().int().min(1).max(CARDS_PER_SET),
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
      const safety = isSafetyRefusal(err);
      fail(res, 502, safety ? "We couldn't draw those words. Change them and try again." : "The inside didn't come out. Try it again.", safety ? 'safety' : 'server');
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
