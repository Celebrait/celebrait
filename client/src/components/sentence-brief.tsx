// client/src/components/sentence-brief.tsx — THE SENTENCE (2026-12-08).
//
// Aidan, on the Christmas quick box: "it is simply not compelling at all
// when you land... It should be really simple as soon as you look.
// Design me a Christmas card / For my Dad / Age / Who likes... Also the
// option to add more likes 'and'... We bring the old 3 card way into the
// new i.e. one screen but still capture key details and make it read
// like an inviting sentence."
//
// So the old route's questions (who, age, what they love) and the quick
// box's single screen, as one sentence with blanks in it:
//
//   Design me a Christmas card for my [Dad], [Dave].
//   He's [62], and he loves [golf] and [the air fryer] [+ and]
//
// The placeholders read as a finished example at rest, so the page shows
// what to do before anyone touches it. Who it's for is a chip row under
// the sentence (a <select> on an iPhone opens a scroll wheel and breaks
// the sentence) with the blank itself still typeable for anyone the
// chips don't cover. The name is optional and goes on the front — the
// old quick box only found a name when someone happened to type "my dad
// Dave", so most fronts went out without one.
//
// NO ENGINE CHANGE. sentenceToBrief() folds the blanks into the same
// one-line prose the quick box sent ("My dad Dave, 62. Loves golf and
// the air fryer.") and the name travels separately as before, so nothing
// here touches a prompt.
//
// Shared by the Christmas doorway (pages/doorway-b.tsx) and the everyday
// box (pages/three.tsx). The blanks are kept for the tab's life in
// sessionStorage, so "Change what you wrote" and the back button land on
// the sentence filled in rather than empty.

import { useEffect, useRef } from 'react';

export interface SentenceParts { rel: string; name: string; age: string; likes: string[] }
export const EMPTY_SENTENCE: SentenceParts = { rel: '', name: '', age: '', likes: [''] };
const MAX_LIKES = 3;
const STORE = 'celebrait:sentence:v1';

/** Tap targets, in the order people actually send cards. */
const CHIPS = ['Mum', 'Dad', 'Nan', 'Grandad', 'Wife', 'Husband', 'Partner', 'Sister', 'Brother', 'Best mate'];
const SHE = /^(mum|mam|mom|mother|nan|nana|nanna|nanny|gran|granny|grandma|wife|girlfriend|sister|sis|daughter|auntie|aunty|aunt|niece|granddaughter)$/i;
const HE = /^(dad|daddy|father|grandad|grandpa|grandfather|husband|hubby|boyfriend|brother|bro|son|uncle|nephew|grandson)$/i;
const LIKE_EXAMPLES = ['golf', 'the air fryer', 'a good moan'];

export function loadSentence(): SentenceParts {
  try {
    const raw = window.sessionStorage.getItem(STORE);
    const p = raw ? JSON.parse(raw) : null;
    if (p && typeof p.rel === 'string' && Array.isArray(p.likes)) return { rel: p.rel, name: p.name ?? '', age: p.age ?? '', likes: p.likes.length ? p.likes.slice(0, MAX_LIKES) : [''] };
  } catch { /* private mode */ }
  return EMPTY_SENTENCE;
}
export function saveSentence(p: SentenceParts): void {
  try { window.sessionStorage.setItem(STORE, JSON.stringify(p)); } catch { /* private mode */ }
}

type Who = 'she' | 'he' | 'they';
function pronoun(rel: string): Who {
  const r = rel.trim();
  return SHE.test(r) ? 'she' : HE.test(r) ? 'he' : 'they';
}

/** A chip word reads lower-case mid-sentence ("my dad"); anything typed
 *  ("Auntie Sue", "boss") is kept as they wrote it. */
function relInSentence(rel: string): string {
  const r = rel.trim();
  return CHIPS.some((c) => c.toLowerCase() === r.toLowerCase()) ? r.toLowerCase() : r;
}

function joinAnd(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

/** The blanks as the plain sentence the engine already reads. */
export function sentenceToBrief(p: SentenceParts): string {
  // "Auntie Sue" in the first gap and "Sue" in the second reads once.
  const nm = p.name.trim();
  const named = nm && !p.rel.toLowerCase().includes(nm.toLowerCase()) ? ` ${nm}` : '';
  const who = `My ${relInSentence(p.rel)}${named}`;
  const age = p.age.trim() ? `, ${p.age.trim()}` : '';
  const likes = p.likes.map((l) => l.trim()).filter(Boolean);
  return `${who}${age}.${likes.length ? ` Loves ${joinAnd(likes)}.` : ''}`.slice(0, 800);
}

/** What's missing before we can draw, in words for the page, or null. */
export function sentenceProblem(p: SentenceParts): string | null {
  if (!p.rel.trim()) return 'Tap who it’s for first.';
  if (!p.likes.some((l) => l.trim())) return 'Tell us one thing they love.';
  return null;
}

/** "Christmas", "birthday", "anniversary"... with its article. */
function occasionPhrase(slug: string): string {
  const s = slug.trim().toLowerCase().replace(/[-_]+/g, ' ');
  if (!s) return 'a card';
  const word = /christmas|easter|valentine|mother|father|new year|diwali|eid|hanukkah/.test(s)
    ? s.replace(/(^|\s)\w/g, (m) => m.toUpperCase())
    : s;
  return `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word} card`;
}

// THE GAPS (second pass, Aidan 2026-12-08: "the text that people input
// needs PROPER work... clear what people are supposed to do"). The first
// pass drew each gap as an underline holding a pale example ("Dad",
// "62", "golf"), which read as a sentence already written. Now a gap
// looks like a gap:
//   empty   dashed violet box, the hint inside in small plain type, so
//           it reads as an instruction and never as an answer
//   next    the one to fill now (who, then a love) solid and lit, so the
//           eye knows where to start
//   filled  a violet highlight in the display face, so the finished
//           sentence reads back as theirs
const GAP = 'ml-1.5 mr-0.5 my-1 inline-block h-[1.45em] rounded-lg border-2 px-2 py-0 align-baseline font-[inherit] text-[inherit] leading-[1.3] outline-none transition-colors placeholder:font-sans placeholder:text-[15px] placeholder:font-normal placeholder:text-keeper-meta focus:border-solid focus:border-brand focus:bg-white focus:ring-4 focus:ring-brand/15';
const gapState = (v: string, next: boolean) => v.trim()
  ? 'border-transparent bg-brand-muted font-semibold text-brand-dark'
  : next
    ? 'border-solid border-brand bg-white ring-4 ring-brand/15'
    : 'border-dashed border-brand/45 bg-white';
// Filled, the box hugs the words in the display face; empty, it fits the
// hint in its small sans (about 8px a letter). Never wider than the line.
const gapW = (v: string, hint: string) => ({
  width: v ? `calc(${v.length + 0.5}ch + 1.25rem)` : `${Math.round(hint.length * 8 + 30)}px`,
  maxWidth: '100%',
});

export function SentenceBrief({ value, onChange, occasion, onSubmit, onFirstTouch, error, headingClass, lede }: {
  value: SentenceParts;
  onChange: (p: SentenceParts) => void;
  /** Occasion slug ('christmas', 'birthday') or '' for any card. */
  occasion: string;
  /** Enter in any blank. */
  onSubmit?: () => void;
  /** Once, on the first thing they do — the funnel's "started typing". */
  onFirstTouch?: () => void;
  error?: string | null;
  /** Given, "Design me a Christmas card" is the page's <h1> in this
   *  class and the gaps follow under it (the Christmas doorway, Aidan
   *  2026-12-08: "Make Design me a christmas card the headline"). */
  headingClass?: string;
  /** One plain line between the heading and the gaps: what to do. */
  lede?: React.ReactNode;
}) {
  const touched = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  const likeRefs = useRef<Array<HTMLInputElement | null>>([]);
  const set = (p: Partial<SentenceParts>) => {
    if (!touched.current) { touched.current = true; onFirstTouch?.(); }
    const next = { ...value, ...p };
    saveSentence(next);
    onChange(next);
  };
  const who = pronoun(value.rel);
  const subj = who === 'she' ? 'She' : who === 'he' ? 'He' : 'They';
  const poss = who === 'she' ? 'her' : who === 'he' ? 'his' : 'their';
  const loves = who === 'they' ? 'love' : 'loves';
  const enter = (e: React.KeyboardEvent) => { if (e.key === 'Enter') { e.preventDefault(); onSubmit?.(); } };
  const setLike = (i: number, v: string) => set({ likes: value.likes.map((l, j) => (j === i ? v : l)) });
  // Focus the new blank once it exists. A timeout raced the render and
  // left the cursor in the first blank, so the second thing they love
  // got glued onto the first.
  const focusLike = useRef<number | null>(null);
  useEffect(() => {
    if (focusLike.current == null) return;
    likeRefs.current[focusLike.current]?.focus();
    focusLike.current = null;
  }, [value.likes.length]);
  const addLike = () => {
    if (value.likes.length >= MAX_LIKES) return;
    focusLike.current = value.likes.length;
    set({ likes: [...value.likes, ''] });
  };
  // Where to start: who it's for, then the first thing they love. The
  // optional gaps (name, age) never take the light, so skipping them
  // doesn't leave a box shouting at you.
  const nextGap = !value.rel.trim() ? 'rel' : !value.likes[0]?.trim() ? 'like0' : null;
  const likeHints = [`something ${who === 'they' ? 'they' : subj.toLowerCase()} ${loves}`, 'something else', 'and another'];
  const nameHint = `${poss} name (optional)`;

  return (
    <div data-testid="sentence-brief">
      {headingClass && <h1 className={headingClass}>Design me {occasionPhrase(occasion)}</h1>}
      {lede && <p className="mt-3 font-sans text-[15px] leading-relaxed text-keeper-body sm:text-[16px]">{lede}</p>}
      <div className={`font-display text-[22px] leading-[1.6] text-keeper-ink sm:text-[28px] ${headingClass ? 'mt-4' : ''}`}>
        <p>
          {!headingClass && <>Design me {occasionPhrase(occasion)} </>}for my
          <input aria-label="Who it's for" value={value.rel} onChange={(e) => set({ rel: e.target.value.slice(0, 30) })} onKeyDown={enter}
            placeholder="who's it for?" autoComplete="off" className={`${GAP} ${gapState(value.rel, nextGap === 'rel')}`} style={gapW(value.rel, "who's it for?")} data-testid="sentence-rel" />,
          <input ref={nameRef} aria-label="Their name, for the front (optional)" value={value.name} onChange={(e) => set({ name: e.target.value.slice(0, 30) })} onKeyDown={enter}
            placeholder={nameHint} autoComplete="off" autoCapitalize="words" className={`${GAP} ${gapState(value.name, false)}`} style={gapW(value.name, nameHint)} data-testid="sentence-name" />.
        </p>

        {/* Right under the gap they answer, not after the whole sentence:
            the first pass put them at the bottom, a screen away from the
            "who" they fill on a phone. */}
        <div className="mb-4 mt-2 flex flex-wrap gap-2 font-sans" role="group" aria-label="Who it's for">
          {CHIPS.map((c) => {
            const on = value.rel.trim().toLowerCase() === c.toLowerCase();
            return (
              <button key={c} type="button" aria-pressed={on}
                onClick={() => { set({ rel: c }); nameRef.current?.focus(); }}
                className={`rounded-full border px-3.5 py-1.5 text-[14px] leading-5 transition-colors ${on ? 'border-brand bg-brand font-semibold text-white' : 'border-brand/25 bg-white text-keeper-body hover:border-brand/60'}`}>
                {c}
              </button>
            );
          })}
        </div>

        <p>
          {subj}{who === 'they' ? '’re' : '’s'}
          <input aria-label="Their age (optional)" value={value.age} onChange={(e) => set({ age: e.target.value.replace(/\D/g, '').slice(0, 3) })} onKeyDown={enter}
            placeholder="age" inputMode="numeric" autoComplete="off" className={`${GAP} ${gapState(value.age, false)}`} style={gapW(value.age, 'age')} data-testid="sentence-age" />
          and {subj.toLowerCase()} {loves}
          {value.likes.map((l, i) => (
            <span key={i}>
              {i > 0 && ' and'}
              <input ref={(el) => { likeRefs.current[i] = el; }} aria-label={i === 0 ? 'Something they love' : 'Something else they love'} value={l}
                onChange={(e) => setLike(i, e.target.value.slice(0, 60))} onKeyDown={enter}
                placeholder={likeHints[i]} autoComplete="off" className={`${GAP} ${gapState(l, i === 0 && nextGap === 'like0')}`} style={gapW(l, likeHints[i])} data-testid={`sentence-like-${i + 1}`} />
            </span>
          ))}
          {value.likes.length < MAX_LIKES && (
            <button type="button" onClick={addLike}
              className="ml-1 inline-flex -translate-y-1 items-center rounded-full border border-brand/40 bg-white px-3 align-middle font-sans text-[14px] font-medium leading-7 text-brand-dark transition-colors hover:border-brand hover:bg-brand-muted/60"
              data-testid="sentence-add-like">
              + add another
            </button>
          )}
        </p>
      </div>

      <p className="mt-3 text-[13px] text-keeper-meta">Their name goes on the front of the card. Leave it out if you&rsquo;d rather.</p>
      {error && <p className="mt-3 text-[14px] font-medium text-accent-red-dark" role="alert">{error}</p>}
    </div>
  );
}
