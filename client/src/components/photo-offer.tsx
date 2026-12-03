// client/src/components/photo-offer.tsx — the Christmas price on photo
// cards, said where the photo ad lands (Aidan 2026-12-03: "put the price on
// this page clear as an offer, cross out old price, design before you pay").
//
// The struck £6.99 ALWAYS travels with "Back to £6.99 after ...": that line
// is what makes the strikethrough an honest comparison rather than a fake
// "was" price (see CHRISTMAS_PHOTO_PRICE in shared/pricing.ts). Renders
// nothing once the Christmas price has ended.

import { christmasPhotoOffer, shippingPrice } from '@shared/pricing';
import { CHRISTMAS_LAST_ORDER_LABEL } from '@shared/christmas';
import { formatMoney } from '@shared/market';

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
