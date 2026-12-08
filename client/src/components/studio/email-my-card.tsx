// client/src/components/studio/email-my-card.tsx — "Email me my card",
// for guests only (Aidan 2026-12-05). A guest on the photo route gave us
// no email, so a card made and left could never be followed up: one woman
// made the same card twice and we had no way to reach her. One box under
// the card: they type an address, we send the card and a link that opens
// it again on any device (server/routes/guest-card-link.ts). Signed-in
// customers already get their card by email, so they never see it.
//
// Violet, not green: it saves the card, it doesn't spend money.
import { useState } from 'react';
import { apiRequest } from '@/lib/queryClient';
import { friendlyError } from '@/lib/friendly-error';
import { useIsGuest } from '@/hooks/use-guest';
import { useBetaMode } from '@/hooks/use-beta';

const sentKey = (cardId: number) => `celebrait:card-emailed:${cardId}`;

export function EmailMyCard({ cardId, className = '' }: { cardId: number; className?: string }) {
  const guest = useIsGuest();
  const betaMode = useBetaMode();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Remembered for the tab so the front and the finished card don't both
  // ask again once it's done.
  const [sentTo, setSentTo] = useState<string | null>(() => {
    try { return window.sessionStorage.getItem(sentKey(cardId)); } catch { return null; }
  });
  if (!guest || betaMode) return null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const value = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value)) { setError('Enter a valid email address.'); return; }
    setBusy(true);
    setError(null);
    try {
      await apiRequest('POST', `/api/studio/cards/${cardId}/email-me`, { email: value });
      setSentTo(value);
      try { window.sessionStorage.setItem(sentKey(cardId), value); } catch { /* private mode */ }
    } catch (err) {
      setError(friendlyError(err, "We couldn't send that just now. Try again in a minute."));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <p className={`mx-auto max-w-[420px] text-center text-[13px] leading-snug text-keeper-body ${className}`} data-testid="email-my-card-sent">
        We've emailed this card to <span className="font-semibold text-keeper-ink">{sentTo}</span>. The link opens it again on any phone or computer.
      </p>
    );
  }

  return (
    <form
      onSubmit={submit}
      className={`mx-auto w-full max-w-[420px] rounded-xl border border-brand-light bg-white px-4 py-3.5 text-left ${className}`}
      data-testid="email-my-card"
    >
      <p className="text-[15px] font-semibold text-keeper-ink">Not ready to send it yet?</p>
      <p className="mt-0.5 text-[13px] leading-snug text-keeper-body">We'll email you the card and a link straight back to it.</p>
      <div className="mt-3 flex flex-col gap-2 sm:flex-row">
        <label htmlFor={`email-my-card-${cardId}`} className="sr-only">Your email</label>
        <input
          id={`email-my-card-${cardId}`}
          type="email"
          inputMode="email"
          autoComplete="email"
          placeholder="Your email"
          value={email}
          onChange={(e) => { setEmail(e.target.value); if (error) setError(null); }}
          className="h-11 w-full min-w-0 rounded-full sm:flex-1 border border-keeper-hair bg-white px-4 text-[15px] text-keeper-ink placeholder:text-keeper-meta focus:border-brand focus:outline-none focus:ring-2 focus:ring-brand/30"
          data-testid="input-email-my-card"
        />
        <button
          type="submit"
          disabled={busy}
          className="h-11 shrink-0 rounded-full bg-brand-dark px-5 text-[14px] font-semibold text-white transition-colors hover:bg-brand-dark/90 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
          data-testid="btn-email-my-card"
        >
          {busy ? 'Sending…' : 'Email it to me'}
        </button>
      </div>
      {error && <p className="mt-2 text-[13px] text-accent-red-dark" role="alert">{error}</p>}
      <p className="mt-2 text-[12px] text-keeper-meta">Just this one email. We won't add you to a list.</p>
    </form>
  );
}
