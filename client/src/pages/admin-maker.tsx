// /admin/maker — what people make on the three-card route, and where
// they stop (Aidan 2026-11-27). Data: GET /api/admin/maker, from
// server/make-insights.ts. The funnel is counts per step (no person is
// followed); the sets list is every customer set with what they typed,
// the three fronts we wrote, which one they picked, and whether it sold.
import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Loader2 } from 'lucide-react';
import { CardImage } from '@/components/card-image';

type FunnelRow = { step: string; n: number; fromMeta: number | null };
type SetRow = {
  set_id: string; created_at: string; occasion: string | null; tone: string | null;
  recipient: string | null; interest: string | null; dislike: string | null;
  fronts: Array<{ front_text: string; art_direction?: string; tone?: string }>;
  flagged: string[] | null; picked: string | null; card_id: number | null; paid: boolean;
  /** The front we drew, once they finished a card from this set. Null
   *  while they only picked, or never picked. */
  front_src: string | null;
  /** The three fronts as drawn for this set, by slot, picked or not.
   *  Null per slot where nothing was kept (sets before 2026-12-01). */
  renders: Array<string | null>;
  /** /create from 2026-12-06: the photo they added and the picked front
   *  redrawn with them in it. Null when they skipped the photo step. */
  photo?: string | null;
  cameo?: string | null;
};
type PhotoRow = {
  card_id: number; created_at: string; status: string; recipient: string | null; occasion: string | null;
  scene: string | null; front_mode: string | null; front_text: string | null; guest: boolean | null; paid: boolean;
  /** What they typed into "Email me my card", if they did. */
  contact_email?: string | null;
  /** Ready-to-render URLs from the server (R2 or local). Null until that
   *  side has actually been drawn. */
  front_src: string | null; inside_src: string | null;
  /** The photo(s) they uploaded, only once the card was sent to be drawn. */
  photos?: Array<{ thumb: string; full: string }>;
};
type MakerResponse = { days: number; occasion: string | null; route: 'maker' | 'photo'; countFrom?: string; funnel: FunnelRow[]; sets: SetRow[]; photoCards?: PhotoRow[];
  /** Three cards only: how many answered each question (from 2026-12-02). */
  questions?: Array<{ key: string; n: number; fromMeta: number }> };

/** The questions in the order the /create page asks them. 'occasion' is
 *  skipped on the Christmas page; 'name' is last, and finishing it is
 *  "Answered the questions" itself, so it has no row here. */
const QUESTION_ROWS: Array<[string, string]> = [['who', 'Who it\'s for'], ['occasion', 'The occasion'], ['age', 'Their age'], ['vibe', 'The vibe'], ['interest', 'Their thing (typed)']];

const STEP_LABEL: Record<string, string> = {
  landed: 'Landed on the page',
  started: 'Tapped Get started',
  questions: 'Answered the questions',
  named: 'Gave a name',
  popstart: 'Pop-up: tapped Start with a photo',
  popclose: 'Pop-up: closed it (X or outside)',
  example: 'Tapped See an example',
  uploadtap: 'Tapped Upload photos',
  picker: 'Read the photo tips, opened their photos',
  chosen: 'Chose a photo',
  photo: 'Added a photo (pressed Next)',
  scene: 'Wrote the scene',
  generate: 'Pressed Generate',
  drawn: 'Got their cards',
  cameo: 'Drew them in from a photo',
  drawnPhoto: 'Front drawn',
  finishedPhoto: 'Finished the card (inside done)',
  buyPhoto: 'Tapped Send this card',
  picked: 'Picked one',
  finished: 'Finished the card',
  buy: 'Tapped Buy',
  paid: 'Paid',
};

/** A drawn side of a card, at thumbnail size. Square because the product
 *  is 6x6. <CardImage> not <img>: R2 only sends CORS headers when the
 *  request carries an Origin, and a bare <img> poisons the cache for the
 *  3D viewer (see card-image.tsx). Click opens the full-size file. */
function Thumb({ src, label, href }: { src: string | null; label: string; href?: string }) {
  if (!src) return null;
  return (
    <a
      href={href ?? src}
      target="_blank"
      rel="noreferrer"
      title={`${label} — open full size`}
      className="block w-20 shrink-0 overflow-hidden rounded-lg border border-keeper-hair bg-stone-50 md:w-28"
    >
      <CardImage src={src} alt={label} loading="lazy" className="aspect-square w-full object-cover" />
    </a>
  );
}

const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

export default function AdminMakerPage() {
  const [route, setRoute] = useState<'maker' | 'photo'>('maker');
  const [days, setDays] = useState(7);
  const [occasionPick, setOccasion] = useState<'christmas' | ''>('christmas');
  // The photo route no longer asks the occasion (Aidan 2026-12-05): every
  // photo card counts, so no occasion filter there.
  const occasion = route === 'photo' ? '' : occasionPick;
  const { data, isLoading, error } = useQuery<MakerResponse>({
    queryKey: ['/api/admin/maker', route, days, occasion],
    queryFn: async () => {
      const r = await fetch(`/api/admin/maker?route=${route}&days=${days}${occasion ? `&occasion=${occasion}` : ''}`, { credentials: 'include' });
      if (!r.ok) throw new Error((await r.json().catch(() => null))?.message ?? 'Could not load');
      return r.json();
    },
  });

  const top = data?.funnel.find((f) => f.n > 0)?.n ?? 0;

  return (
    <div className="space-y-8 p-6 md:p-8">
      <div>
        <h1 className="font-display text-2xl font-semibold text-keeper-ink">Card maker</h1>
        <p className="mt-1 max-w-2xl text-sm text-keeper-meta">
          Where people stop on each route, and what they make. Counts only: nobody is followed from step to step.
          Paid comes from the orders themselves. Counting started 27 November 2026.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {([['maker', 'Three cards'], ['photo', 'Photo']] as const).map(([v, l]) => (
            <button key={v} type="button" onClick={() => setRoute(v)}
              className={`rounded-full border px-3 py-1.5 text-sm ${route === v ? 'border-2 border-brand bg-brand-muted font-semibold text-brand-dark' : 'border-keeper-hair bg-white text-keeper-body'}`}>
              {l}
            </button>
          ))}
          {route !== 'photo' && <>
          <span className="mx-1 w-px bg-keeper-hair" />
          {([['christmas', 'Christmas'], ['', 'All occasions']] as const).map(([v, l]) => (
            <button key={l} type="button" onClick={() => setOccasion(v)}
              className={`rounded-full border px-3 py-1.5 text-sm ${occasionPick === v ? 'border-brand bg-brand-muted font-semibold text-brand-dark' : 'border-keeper-hair bg-white text-keeper-body'}`}>
              {l}
            </button>
          ))}
          </>}
          <span className="mx-1 w-px bg-keeper-hair" />
          {[1, 7, 30].map((d) => (
            <button key={d} type="button" onClick={() => setDays(d)}
              className={`rounded-full border px-3 py-1.5 text-sm ${days === d ? 'border-brand bg-brand-muted font-semibold text-brand-dark' : 'border-keeper-hair bg-white text-keeper-body'}`}>
              {d === 1 ? 'Last 24 hours' : `Last ${d} days`}
            </button>
          ))}
        </div>
        {/* The reset (2026-12-02): every window starts no earlier than
            this, so say so, or "Last 30 days" reads as thirty days. */}
        {data?.countFrom && (
          <p className="mt-2 text-xs text-keeper-meta">
            Counting from {new Date(data.countFrom).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}. Earlier activity is kept but not shown.
          </p>
        )}
      </div>

      {isLoading ? (
        <div className="flex h-40 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin text-brand" /></div>
      ) : error || !data ? (
        <p className="text-sm text-red-600">{(error as Error)?.message ?? 'Could not load'}</p>
      ) : (
        <>
          <div className="rounded-xl border border-keeper-hair bg-white">
            <h2 className="border-b border-keeper-hair px-4 py-3 text-sm font-semibold text-keeper-ink">The journey</h2>
            <div className="divide-y divide-keeper-hair">
              {data.funnel.map((f) => {
                const pct = top ? Math.round((f.n / top) * 100) : 0;
                return (
                  <div key={f.step} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                    <span className="w-52 shrink-0 text-keeper-body">{(data.route === 'photo' && STEP_LABEL[`${f.step}Photo`]) || STEP_LABEL[f.step] || f.step}</span>
                    <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-stone-100">
                      <div className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${pct}%` }} />
                    </div>
                    <span className="w-14 text-right font-semibold tabular-nums text-keeper-ink">{f.n}</span>
                    <span className="w-24 text-right text-xs tabular-nums text-keeper-meta">
                      {f.fromMeta == null ? '' : `${f.fromMeta} from Meta`}
                    </span>
                  </div>
                );
              })}
            </div>
            <p className="border-t border-keeper-hair px-4 py-2.5 text-xs text-keeper-meta">
              {data.route === 'photo'
                ? '"Landed" is counted on /photo and on /photo/make (once per visit, whichever they reach first); "Tapped Get started" on /photo. "Front drawn" and "Finished" are counted by the server as each card is drawn. "From Meta" needs utm_source=meta on the ad\'s link. From 2 December the Christmas photo ad opens straight on "Who\'s this card for?", so ad visitors never press Get started. From 3 December it opens on the photo upload and asks the name second, so for ad visitors "Added a photo" comes before "Gave a name". From 3 December ad visitors first see a pop-up (price, the three steps); its two rows show which way they left it. "Tapped Upload photos", "opened their photos" and "Chose a photo" count the public maker only.'
                : '"Landed", "Tapped Get started" and "Answered the questions" are counted on the Christmas page and the everyday /create page. "From Meta" needs utm_source=meta on the ad\'s link. An ad link carrying start=1 opens straight on the questions, so those visitors never press the button: judge them on "Answered the questions", not on "Tapped Get started". From 2 December the Christmas page opens on the quick box for everyone, so Christmas visitors never press the button either: judge them on the Quick page rows below.'}
            </p>
          </div>

          {data.route === 'maker' && (() => {
            const landed = data.funnel.find((f) => f.step === 'landed');
            const qs = new Map((data.questions ?? []).map((q) => [q.key, q]));
            const done = qs.get('done');
            const rows = [
              // Zeros show: a question nobody answers is the row that matters.
              // Occasion only when counted (the Christmas page skips it).
              ...QUESTION_ROWS.filter(([k]) => k !== 'occasion' || qs.has(k)).map(([k, label]) => ({ k, label, n: qs.get(k)?.n ?? 0, fromMeta: qs.get(k)?.fromMeta ?? 0 })),
              // The one-box page (?quick=1 on the ad link), when it has run.
              ...(qs.has('typing') || qs.has('idea') ? [
                { k: 'typing', label: 'Quick page: started typing', n: qs.get('typing')?.n ?? 0, fromMeta: qs.get('typing')?.fromMeta ?? 0 },
                { k: 'idea', label: 'Quick page: sent the idea', n: qs.get('idea')?.n ?? 0, fromMeta: qs.get('idea')?.fromMeta ?? 0 },
                { k: 'to-questions', label: 'Quick page: chose the questions instead', n: qs.get('to-questions')?.n ?? 0, fromMeta: qs.get('to-questions')?.fromMeta ?? 0 },
              ] : []),
              ...(done ? [{ k: 'done', label: 'Name, then Design (all done)', n: done.n, fromMeta: done.fromMeta ?? 0 }] : []),
            ];
            const base = landed?.n ?? 0;
            return (
              <div className="rounded-xl border border-keeper-hair bg-white">
                <h2 className="border-b border-keeper-hair px-4 py-3 text-sm font-semibold text-keeper-ink">
                  Inside the questions <span className="font-normal text-keeper-meta">(how many answered each one · counted from 2 December)</span>
                </h2>
                {!(data.questions ?? []).some((q) => q.key !== 'done' && q.n > 0) ? (
                  <p className="px-4 py-6 text-center text-sm text-keeper-meta">Nothing counted yet in this window. Each question is counted as it is answered, from 2 December.</p>
                ) : (
                  <div className="divide-y divide-keeper-hair">
                    {rows.map((r) => {
                      const pct = base ? Math.round((r.n / base) * 100) : 0;
                      return (
                        <div key={r.k} className="flex items-center gap-4 px-4 py-2.5 text-sm">
                          <span className="w-52 shrink-0 text-keeper-body">{r.label}</span>
                          <div className="relative h-2 flex-1 overflow-hidden rounded-full bg-stone-100">
                            <div className="absolute inset-y-0 left-0 rounded-full bg-brand" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="w-14 text-right font-semibold tabular-nums text-keeper-ink">{r.n}</span>
                          <span className="w-24 text-right text-xs tabular-nums text-keeper-meta">{r.fromMeta} from Meta</span>
                        </div>
                      );
                    })}
                  </div>
                )}
                <p className="border-t border-keeper-hair px-4 py-2.5 text-xs text-keeper-meta">
                  Bars are against everyone who landed. If "Who it's for" is close to zero, people leave before touching anything: that is the ad. If it is healthy and a later row drops off a cliff, that question is the wall.
                </p>
              </div>
            );
          })()}

          {data.route === 'photo' ? (
          <div className="rounded-xl border border-keeper-hair bg-white">
            <h2 className="border-b border-keeper-hair px-4 py-3 text-sm font-semibold text-keeper-ink">
              What people made <span className="font-normal text-keeper-meta">({data.photoCards?.length ?? 0}{data.photoCards?.length === 150 ? ', newest 150' : ''} · their photo, their words and the card we drew · your own admin cards left out)</span>
            </h2>
            {!data.photoCards?.length ? (
              <p className="px-4 py-8 text-center text-sm text-keeper-meta">No photo cards yet in this window.</p>
            ) : (
              <div className="divide-y divide-keeper-hair">
                {data.photoCards.map((c) => (
                  <div key={c.card_id} className="flex gap-3 px-4 py-4 md:gap-4">
                    {(c.photos?.length || c.front_src || c.inside_src) && (
                      <div className="flex shrink-0 gap-2">
                        {c.photos?.map((p, i) => (
                          <Thumb key={p.full} src={p.thumb} href={p.full} label={`Their photo${c.photos!.length > 1 ? ` ${i + 1}` : ''}`} />
                        ))}
                        <Thumb src={c.front_src} label="Front" />
                        <Thumb src={c.inside_src} label="Inside" />
                      </div>
                    )}
                    <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                      <span className="text-xs tabular-nums text-keeper-meta">{when(c.created_at)}</span>
                      <span className="font-semibold text-keeper-ink">{c.recipient || 'Someone'}</span>
                      {c.occasion && <span className="text-keeper-body">{c.occasion}</span>}
                      {c.guest && <span className="rounded-full border border-keeper-hair px-2 py-0.5 text-xs text-keeper-meta">guest</span>}
                      {c.paid ? (
                        <span className="rounded-full bg-cta-light px-2 py-0.5 text-xs font-semibold text-cta-dark">Paid</span>
                      ) : c.status === 'completed' ? (
                        <span className="rounded-full bg-brand-muted px-2 py-0.5 text-xs font-semibold text-brand-dark">Finished, not paid</span>
                      ) : ['front-ready', 'inside-ready', 'inside-failed'].includes(c.status) ? (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-keeper-body">Front drawn, didn't finish</span>
                      ) : c.status === 'failed' ? (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-accent-red-dark">Drawing failed</span>
                      ) : (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-keeper-meta">Not drawn</span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-keeper-body">
                      <span className="text-keeper-meta">Scene: </span>
                      <span className="font-medium text-keeper-ink">{c.scene}</span>
                    </p>
                    <p className="mt-0.5 text-sm text-keeper-body">
                      <span className="text-keeper-meta">Front: </span>
                      {c.front_mode === 'none' ? 'no words' : c.front_text || 'left blank'}
                    </p>
                    {c.contact_email && (
                      <p className="mt-0.5 text-sm text-keeper-body">
                        <span className="text-keeper-meta">Emailed their card to: </span>
                        <a href={`mailto:${c.contact_email}`} className="font-medium text-brand-dark underline underline-offset-2">{c.contact_email}</a>
                      </p>
                    )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          ) : (
          <div className="rounded-xl border border-keeper-hair bg-white">
            <h2 className="border-b border-keeper-hair px-4 py-3 text-sm font-semibold text-keeper-ink">
              What people made <span className="font-normal text-keeper-meta">({data.sets.length}{data.sets.length === 150 ? ', newest 150' : ''})</span>
            </h2>
            {data.sets.length === 0 ? (
              <p className="px-4 py-8 text-center text-sm text-keeper-meta">No sets yet in this window.</p>
            ) : (
              <div className="divide-y divide-keeper-hair">
                {data.sets.map((s) => (
                  <div key={`${s.set_id}-${s.created_at}`} className="flex gap-3 px-4 py-4 md:gap-4">
                    <Thumb src={s.front_src} label="Front" />
                    <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 text-sm">
                      <span className="text-xs tabular-nums text-keeper-meta">{when(s.created_at)}</span>
                      <span className="font-semibold text-keeper-ink">{s.recipient || 'Anyone'}</span>
                      {s.occasion && <span className="text-keeper-body">{s.occasion}</span>}
                      {s.tone && <span className="rounded-full border border-keeper-hair px-2 py-0.5 text-xs text-keeper-meta">{s.tone}</span>}
                      {s.paid ? (
                        <span className="rounded-full bg-cta-light px-2 py-0.5 text-xs font-semibold text-cta-dark">Paid</span>
                      ) : s.card_id ? (
                        <span className="rounded-full bg-brand-muted px-2 py-0.5 text-xs font-semibold text-brand-dark">Finished, not paid</span>
                      ) : s.picked ? (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-keeper-body">Picked, didn't finish</span>
                      ) : (
                        <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs text-keeper-meta">Didn't pick</span>
                      )}
                    </div>
                    <p className="mt-1.5 text-sm text-keeper-body">
                      <span className="text-keeper-meta">Typed: </span>
                      <span className="font-medium text-keeper-ink">{s.interest || '(nothing)'}</span>
                      {s.dislike && <><span className="text-keeper-meta"> · Can't stand: </span><span className="text-keeper-ink">{s.dislike}</span></>}
                    </p>
                    <ol className="mt-2 grid gap-2 md:grid-cols-3">
                      {s.fronts.map((f, i) => {
                        const isPick = s.picked === String(i + 1);
                        return (
                          <li key={i} className={`rounded-lg border p-3 text-[13px] ${isPick ? 'border-brand bg-brand-muted' : 'border-keeper-hair'}`}>
                            {s.renders?.[i] && (
                              <a href={s.renders[i]!} target="_blank" rel="noreferrer" title="Open full size" className="mb-2 block overflow-hidden rounded-md border border-keeper-hair bg-stone-50">
                                <CardImage src={s.renders[i]!} alt={`Card ${i + 1} as drawn`} loading="lazy" className="aspect-square w-full object-cover" />
                              </a>
                            )}
                            <div className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-keeper-meta">
                              Card {i + 1}{isPick ? ' · picked' : ''}{f.tone ? ` · ${f.tone}` : ''}
                            </div>
                            <div className="whitespace-pre-line font-medium text-keeper-ink">{f.front_text}</div>
                            {f.art_direction && <div className="mt-1.5 text-xs leading-snug text-keeper-meta">{f.art_direction}</div>}
                          </li>
                        );
                      })}
                    </ol>
                    {(s.photo || s.cameo) && (
                      <div className="mt-2 grid grid-cols-2 gap-2 sm:max-w-[320px]">
                        {s.photo && <Thumb src={s.photo} href={s.photo} label="Their photo" />}
                        {s.cameo && <Thumb src={s.cameo} href={s.cameo} label="Drawn in" />}
                      </div>
                    )}
                    {s.flagged && s.flagged.length > 0 && (
                      <details className="mt-2 text-xs text-keeper-meta">
                        <summary className="cursor-pointer">Shipped with {s.flagged.length} rule{s.flagged.length === 1 ? '' : 's'} still broken</summary>
                        <ul className="mt-1 list-disc space-y-0.5 pl-5">{s.flagged.map((v, i) => <li key={i}>{v}</li>)}</ul>
                      </details>
                    )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
          )}
        </>
      )}
    </div>
  );
}
