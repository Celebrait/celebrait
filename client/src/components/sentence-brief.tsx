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

// Inline blanks: an underline in the sentence, not a box. Width follows
// what's in it (or the example) so the sentence never jumps a line for
// a two-letter answer.
const BLANK = 'mx-0.5 inline-block rounded-none border-0 border-b-2 border-brand bg-transparent px-0.5 py-0 align-baseline font-[inherit] text-[inherit] leading-[inherit] text-brand-dark placeholder:text-brand/40 focus:bg-brand-muted/60 focus:outline-none';
// maxWidth: a long answer ("Leeds United and the pub quiz") wraps to its own
// line rather than pushing the page sideways on a phone.
const w = (v: string, ex: string, min = 2) => ({ width: `${Math.max(min, (v || ex).length + 0.6)}ch`, maxWidth: '100%' });

export function SentenceBrief({ value, onChange, occasion, onSubmit, onFirstTouch, error }: {
  value: SentenceParts;
  onChange: (p: SentenceParts) => void;
  /** Occasion slug ('christmas', 'birthday') or '' for any card. */
  occasion: string;
  /** Enter in any blank. */
  onSubmit?: () => void;
  /** Once, on the first thing they do — the funnel's "started typing". */
  onFirstTouch?: () => void;
  error?: string | null;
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

  return (
    <div data-testid="sentence-brief">
      <p className="font-display text-[22px] leading-[1.85] text-keeper-ink sm:text-[26px]">
        Design me {occasionPhrase(occasion)} for my
        <input aria-label="Who it's for" value={value.rel} onChange={(e) => set({ rel: e.target.value.slice(0, 30) })} onKeyDown={enter}
          placeholder="Dad" autoComplete="off" className={BLANK} style={w(value.rel, 'Dad', 3)} data-testid="sentence-rel" />,
        <input ref={nameRef} aria-label="Their name, for the front (optional)" value={value.name} onChange={(e) => set({ name: e.target.value.slice(0, 30) })} onKeyDown={enter}
          placeholder={`${poss} name`} autoComplete="off" autoCapitalize="words" className={BLANK} style={w(value.name, `${poss} name`)} data-testid="sentence-name" />.
        {' '}{subj}{who === 'they' ? '’re' : '’s'}
        <input aria-label="Their age (optional)" value={value.age} onChange={(e) => set({ age: e.target.value.replace(/\D/g, '').slice(0, 3) })} onKeyDown={enter}
          placeholder="62" inputMode="numeric" autoComplete="off" className={BLANK} style={w(value.age, '62')} data-testid="sentence-age" />,
        {' '}and {subj.toLowerCase()} {who === 'they' ? 'love' : 'loves'}
        {value.likes.map((l, i) => (
          <span key={i}>
            {i > 0 && ' and'}
            <input ref={(el) => { likeRefs.current[i] = el; }} aria-label={i === 0 ? 'Something they love' : 'Something else they love'} value={l}
              onChange={(e) => setLike(i, e.target.value.slice(0, 60))} onKeyDown={enter}
              placeholder={LIKE_EXAMPLES[i]} autoComplete="off" className={BLANK} style={w(l, LIKE_EXAMPLES[i], 4)} data-testid={`sentence-like-${i + 1}`} />
          </span>
        ))}
        {value.likes.length < MAX_LIKES && (
          <button type="button" onClick={addLike}
            className="ml-1.5 inline-flex -translate-y-0.5 items-center rounded-full border border-dashed border-brand/50 px-2.5 py-0 align-middle font-sans text-[15px] leading-7 text-brand-dark transition-colors hover:border-brand hover:bg-brand-muted/50"
            data-testid="sentence-add-like">
            + and
          </button>
        )}
      </p>

      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Who it's for">
        {CHIPS.map((c) => {
          const on = value.rel.trim().toLowerCase() === c.toLowerCase();
          return (
            <button key={c} type="button" aria-pressed={on}
              onClick={() => { set({ rel: c }); nameRef.current?.focus(); }}
              className={`rounded-full border px-3.5 py-1.5 text-[14px] transition-colors ${on ? 'border-brand bg-brand-muted font-semibold text-brand-dark' : 'border-brand/25 bg-white text-keeper-body hover:border-brand/60'}`}>
              {c}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-[13px] text-keeper-meta">The name goes on the front. Leave it blank if you&rsquo;d rather not.</p>
      {error && <p className="mt-3 text-[14px] text-accent-red-dark" role="alert">{error}</p>}
    </div>
  );
}
