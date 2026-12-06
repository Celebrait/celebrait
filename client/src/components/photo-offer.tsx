// client/src/components/photo-offer.tsx — the Christmas price on photo
// cards, said where the photo ad lands (Aidan 2026-12-03: "put the price on
// this page clear as an offer, cross out old price, design before you pay").
//
// The struck £6.99 ALWAYS travels with "Back to £6.99 after ...": that line
// is what makes the strikethrough an honest comparison rather than a fake
// "was" price (see CHRISTMAS_PHOTO_PRICE in shared/pricing.ts). Renders
// nothing once the Christmas price has ended.

import { useState } from 'react';
import { christmasPhotoOffer, christmasCardOffer, shippingPrice, DRAW_TIME, MAKE_TIME, type CardSource } from '@shared/pricing';
import { CHRISTMAS_LAST_ORDER_LABEL, christmasOrderLine } from '@shared/christmas';
import { formatMoney } from '@shared/market';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { makeStep } from '@/lib/make-steps';

export function PhotoOffer({ className = '' }: { className?: string }) {
  const offer = christmasPhotoOffer();
  if (!offer) return null;
  return (
    <div className={`rounded-xl border border-brand-light bg-white px-4 py-3 ${className}`} data-testid="photo-offer">
      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <s className="text-[17px] text-keeper-meta" aria-label={`Was ${formatMoney(offer.was)}`}>{formatMoney(offer.was)}</s>
        <span className="font-display text-[30px] font-bold leading-none tracking-[-0.02em] text-keeper-ink">{formatMoney(offer.now)}</span>
        <span className="rounded-full bg-brand-muted px-2.5 py-0.5 text-[12px] font-semibold text-brand-dark">Christmas price</span>
      </div>
      <p className="mt-2 text-[14px] leading-snug text-keeper-ink">
        <span className="font-semibold">Design it free. Pay only when you post it.</span>{' '}
        <span className="text-keeper-body">Plus {formatMoney(shippingPrice())} postage.</span>
      </p>
      <p className="mt-1 text-[12px] text-keeper-meta">Back to {formatMoney(offer.was)} after {CHRISTMAS_LAST_ORDER_LABEL}.</p>
    </div>
  );
}

/** One line, for under the order-by note once the arrival pop-up has said
 *  the rest (Aidan 2026-12-03: the full box pushed the upload below the
 *  fold). Still carries its end date beside the struck price.
 *
 *  Named for the photo route it was built for, but door-agnostic since
 *  2026-12-06: the Christmas three-card page passes source="maker" and
 *  gets the same struck line against its own £6.99. */
export function PhotoOfferSlim({ className = '', source = 'photo' }: { className?: string; source?: CardSource }) {
  const offer = christmasCardOffer(source);
  if (!offer) return null;
  return (
    <p className={`text-[13px] leading-snug text-keeper-body ${className}`} data-testid="photo-offer-slim">
      <s className="text-keeper-meta" aria-label={`Was ${formatMoney(offer.was)}`}>{formatMoney(offer.was)}</s>{' '}
      <span className="font-bold text-keeper-ink">{formatMoney(offer.now)}</span>{' '}
      <span className="font-semibold text-brand-dark">Christmas price</span>, back to {formatMoney(offer.was)} after {CHRISTMAS_LAST_ORDER_LABEL}. Design it free, pay only when you post it.
    </p>
  );
}

const ARRIVAL_SEEN = 'celebrait:photo-arrival-seen';

/** THE ARRIVAL POP-UP for Christmas ad visitors (Aidan 2026-12-03, picked
 *  from three: "pop-up, then upload"). What it is, what it costs, the three
 *  steps and how long, then one button. Closing it any way (button, X,
 *  tapping outside, Esc) leaves them on the upload. Once per tab. */
export function PhotoArrival({ enabled }: { enabled: boolean }) {
  const [open, setOpen] = useState(() => {
    if (!enabled || !christmasPhotoOffer()) return false;
    try { return window.sessionStorage.getItem(ARRIVAL_SEEN) !== '1'; } catch { return true; }
  });
  const offer = christmasPhotoOffer();
  // /admin/maker counts which way they left it: the button, or the X /
  // outside / Esc.
  const close = (how: 'popstart' | 'popclose') => {
    makeStep(how, { route: 'photo', occasion: 'christmas' });
    setOpen(false);
    try { window.sessionStorage.setItem(ARRIVAL_SEEN, '1'); } catch { /* private mode */ }
  };
  if (!offer) return null;
  const steps = ['Add a photo of them', 'Describe the scene you want', `We draw it, ${DRAW_TIME.wholeCard}`];
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) close('popclose'); }}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-md gap-0 p-6 sm:p-7" data-testid="photo-arrival">
        <DialogTitle className="pr-6 font-display text-[24px] font-bold leading-tight tracking-[-0.015em] text-keeper-ink [text-wrap:balance]">
          {/* Aidan's words, 2026-12-03. Keep as written. */}
          Design them an Unbinnable Christmas Card
        </DialogTitle>
        <div className="mt-3 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
          <s className="text-[17px] text-keeper-meta" aria-label={`Was ${formatMoney(offer.was)}`}>{formatMoney(offer.was)}</s>
          <span className="font-display text-[34px] font-bold leading-none tracking-[-0.02em] text-keeper-ink">{formatMoney(offer.now)}</span>
          <span className="rounded-full bg-brand-muted px-2.5 py-0.5 text-[12px] font-semibold text-brand-dark">Christmas price</span>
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
          {christmasOrderLine()} The price goes back to {formatMoney(offer.was)} after that.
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
