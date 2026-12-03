// client/src/components/lead-time-notice.tsx — the lead-time notice
//
// One component, one sentence, everywhere a customer is about to invest
// time or money (Aidan 2026-09-09: "needs to be more prominent — Our
// cards are one-off prints. Please allow at least a week from order to
// arrival."). A violet-tinted strip, not meta text: it has to be read
// before twenty minutes of crafting, not discovered at checkout.

//
// CHRISTMAS (2026-11-18): pass the card's occasion. In the season a
// Christmas card's strip says the last order date instead (or that
// Christmas orders have closed), from shared/christmas.ts.

import { Truck, Gift } from 'lucide-react';
import { Link } from 'wouter';
import { HONEST_LEAD_LINE } from '@shared/pricing';
import { christmasOrderLine } from '@shared/christmas';
import { photoSaleLine } from '@shared/pricing';

export function LeadTimeNotice({ className = '', link = true, occasion, photoSale = false }: { className?: string; link?: boolean; occasion?: string; photoSale?: boolean }) {
  const xmasLine = occasion === 'christmas' ? christmasOrderLine() : '';
  // The photo flash sale (shared/pricing.ts PHOTO_SALE) is said here, on
  // the photo maker's first screen: the ad lands there and skips the
  // landing page that shows the price. '' once the sale has ended.
  const sale = photoSale ? photoSaleLine() : '';
  const saleEl = sale ? <span className="mt-1 block font-semibold text-brand-dark" data-testid="photo-sale-line">{sale}</span> : null;
  if (xmasLine) {
    return (
      <div
        className={`flex items-start gap-2.5 rounded-xl border border-brand-light bg-brand-muted px-3.5 py-2.5 text-[13px] leading-snug text-keeper-ink sm:items-center ${className}`}
        role="note"
        data-testid="christmas-order-notice"
      >
        <Gift className="mt-0.5 h-4 w-4 shrink-0 text-brand-dark sm:mt-0" strokeWidth={1.75} />
        <span>
          <span className="font-semibold">{xmasLine}</span>{' '}
          <span className="text-keeper-body">Printed to order, then posted Royal Mail 24.</span>
          {saleEl}
        </span>
      </div>
    );
  }
  return (
    <div
      className={`flex items-start gap-2.5 rounded-xl border border-brand-light bg-brand-muted px-3.5 py-2.5 text-[13px] leading-snug text-keeper-ink sm:items-center ${className}`}
      role="note"
      data-testid="lead-time-notice"
    >
      <Truck className="mt-0.5 h-4 w-4 shrink-0 text-brand-dark sm:mt-0" strokeWidth={1.75} />
      <span>
        <span className="font-semibold">{HONEST_LEAD_LINE}</span>
        {link && (
          <>
            {' '}
            <Link href="/pricing" className="whitespace-nowrap text-brand-dark underline underline-offset-2 hover:text-brand">How delivery works</Link>
          </>
        )}
        {saleEl}
      </span>
    </div>
  );
}
