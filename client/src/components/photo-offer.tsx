// client/src/components/photo-offer.tsx — the price, said where the ad
// lands (Aidan 2026-12-03: "put the price on this page clear", "design
// before you pay").
//
// NO STRIKETHROUGH, ANYWHERE (2026-12-08). These showed £6.99 struck
// through beside a £4.99 "Christmas price" with "back to £6.99 after 14
// December". Aidan then made £4.99 the permanent price on every door, so
// there is no price to go back to — and a struck "was" figure with no
// genuine return is a misleading reference price (DMCC Act 2024). The
// components stay because the pages still want the price said plainly;
// they just say one number now. If a real, dated offer ever comes back,
// the strikethrough comes back WITH its end date, never without.

import { useState } from 'react';
import { cardPrice, shippingPrice, DRAW_TIME, MAKE_TIME, type CardSource } from '@shared/pricing';
import { christmasPhase, christmasOrderLine } from '@shared/christmas';
import { formatMoney } from '@shared/market';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { makeStep } from '@/lib/make-steps';

export function PhotoOffer({ className = '' }: { className?: string }) {
  return (
    <div className={`rounded-xl border border-brand-light bg-white px-4 py-3 ${className}`} data-testid="photo-offer">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-keeper-ink">{formatMoney(cardPrice('photo'))}</span>
        <span className="text-[14px] text-keeper-body">plus {formatMoney(shippingPrice())} postage</span>
      </div>
      <p className="mt-2 text-[14px] font-semibold leading-snug text-keeper-ink">Design it free. Pay only when you post it.</p>
    </div>
  );
}

/** One line, for under the order-by note once the arrival pop-up has said
 *  the rest (Aidan 2026-12-03: the full box pushed the upload below the
 *  fold). Door-agnostic: the Christmas three-card page passes
 *  source="maker". */
export function PhotoOfferSlim({ className = '', source = 'photo' }: { className?: string; source?: CardSource }) {
  return (
    <p className={`text-[13px] leading-snug text-keeper-body ${className}`} data-testid="photo-offer-slim">
      <span className="font-bold text-keeper-ink">{formatMoney(cardPrice(source))}</span> plus {formatMoney(shippingPrice())} postage. Design it free, pay only when you post it.
    </p>
  );
}

const ARRIVAL_SEEN = 'celebrait:photo-arrival-seen';

/** THE ARRIVAL POP-UP for Christmas ad visitors (Aidan 2026-12-03, picked
 *  from three: "pop-up, then upload"). What it is, what it costs, the three
 *  steps and how long, then one button. Closing it any way (button, X,
 *  tapping outside, Esc) leaves them on the upload. Once per tab. */
export function PhotoArrival({ enabled }: { enabled: boolean }) {
  // Christmas-only by its own clock now, not by the old Christmas price:
  // the pop-up's title and its order-by line are about Christmas.
  const xmas = christmasPhase() === 'open';
  const [open, setOpen] = useState(() => {
    if (!enabled || !xmas) return false;
    try { return window.sessionStorage.getItem(ARRIVAL_SEEN) !== '1'; } catch { return true; }
  });
  // /admin/maker counts which way they left it: the button, or the X /
  // outside / Esc.
  const close = (how: 'popstart' | 'popclose') => {
    makeStep(how, { route: 'photo', occasion: 'christmas' });
    setOpen(false);
    try { window.sessionStorage.setItem(ARRIVAL_SEEN, '1'); } catch { /* private mode */ }
  };
  if (!xmas) return null;
  const steps = ['Add a photo of them', 'Describe the scene you want', `We draw it, ${DRAW_TIME.wholeCard}`];
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close('popclose'); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md gap-0 p-6 sm:p-7" data-testid="photo-arrival">
        <DialogTitle className="pr-6 font-display text-[24px] font-bold leading-tight tracking-[-0.015em] text-keeper-ink [text-wrap:balance]">
          {/* Aidan's words, 2026-12-03. Keep as written. */}
          Design them an Unbinnable Christmas Card
        </DialogTitle>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <span className="font-display text-[34px] font-bold leading-none tracking-[-0.02em] text-keeper-ink">{formatMoney(cardPrice('photo'))}</span>
        </div>
        <p className="mt-1 text-[13px] text-keeper-body">Plus {formatMoney(shippingPrice())} postage.</p>

        <ol className="mt-5 grid gap-2.5">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-3 text-[15px] text-keeper-ink">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-muted text-[12px] font-bold text-brand-dark">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>

        <DialogDescription className="mt-5 text-[14px] leading-snug text-keeper-body">
          About {MAKE_TIME.photo}, start to finish. <span className="font-semibold text-keeper-ink">Design it free. Pay only when you post it.</span>
        </DialogDescription>

        <button
          type="button"
          onClick={() => close('popstart')}
          className="mt-5 w-full rounded-full bg-brand px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          data-testid="photo-arrival-start"
        >
          Start with a photo
        </button>

        <p className="mt-3 text-center text-[12px] text-keeper-meta">
          {christmasOrderLine()}
        </p>
      </DialogContent>
    </Dialog>
  );
}

/** "See an example" on the Christmas upload screen (Aidan 2026-12-05:
 *  people go "meh", and some think it's AI slop). Before asking for their
 *  photo, show what one photo becomes: the /photo Christmas hero, the
 *  "Merry Christmas, Dad" card with the selfie it was drawn from pinned to
 *  its corner. Not called "real": the shelf shot is a mock-up of the card,
 *  not a photograph of a print. The images are the hero's own files, so
 *  they're usually cached already. */
export function PhotoExample({ className = '' }: { className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => { makeStep('example', { route: 'photo', occasion: 'christmas' }); setOpen(true); }}
        className={`text-[14px] font-semibold text-brand-dark underline underline-offset-4 hover:text-brand ${className}`}
        data-testid="photo-example-open"
      >
        See an example ›
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-lg gap-0 p-5 sm:p-7" data-testid="photo-example">
          <DialogTitle className="pr-6 font-display text-[22px] font-bold leading-tight tracking-[-0.015em] text-keeper-ink [text-wrap:balance]">
            One selfie, one Christmas card
          </DialogTitle>
          <DialogDescription className="mt-1 text-[14px] leading-snug text-keeper-body">
            A daughter's selfie with her dad, and the card we drew from it.
          </DialogDescription>
          <div className="relative mb-8 mt-4">
            <div className="overflow-hidden rounded-xl bg-white shadow-[0_20px_50px_-20px_rgba(33,29,25,0.45)]">
              <img
                src="/hero-xmas-card.webp"
                alt="The Christmas card: a daughter and her dad on the sofa in matching Christmas jumpers, him fast asleep, reading Merry Christmas, Dad"
                className="block h-auto w-full"
                width={1100}
                height={734}
              />
            </div>
            <div className="absolute -bottom-7 -left-2 w-[32%] -rotate-6">
              <div className="rounded-md border-[5px] border-white bg-stone-100 shadow-[0_12px_28px_-10px_rgba(33,29,25,0.45)]">
                <img
                  src="/hero-xmas-source.webp"
                  alt="The everyday selfie it was made from: a daughter and her dad, heads together, outside a café"
                  className="block h-auto w-full rounded-sm object-cover"
                  style={{ aspectRatio: '1/1' }}
                />
              </div>
              <p className="mt-1 text-center text-[11px] font-medium leading-tight text-keeper-meta">started as this</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="mt-4 w-full rounded-full bg-brand px-5 py-3 text-[15px] font-semibold text-white transition-colors hover:bg-brand-dark focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            data-testid="photo-example-start"
          >
            Start with a photo
          </button>
        </DialogContent>
      </Dialog>
    </>
  );
}
