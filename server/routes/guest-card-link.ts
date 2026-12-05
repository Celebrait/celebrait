// server/routes/guest-card-link.ts — "Email me my card" for guests.
//
// Aidan 2026-12-05: a woman made the same Christmas card twice, never
// bought, and left nothing to reach her by, because the photo route needs
// no email (guest-session.ts). A guest's card lives in a throwaway account
// that only this browser's cookie can open, so "come back later" was
// impossible on another device and fragile on the same one.
//
//   POST /api/studio/cards/:id/email-me   { email }
//     Stores the address in marketing_leads (source 'email-my-card',
//     opt-in false: it is not a list) so /admin/maker can show it, and
//     sends ONE email with the card and a link back to it.
//
//   GET  /api/guest/resume/:cardId/:sig
//     The link. Signs this browser into the card's guest account and
//     opens the card. The signature is an HMAC over card + owner with the
//     session secret, so the link only ever opens that one guest account,
//     and only guest accounts: a real account is never signed in this way.
import type { Express, Request, Response } from 'express';
import { createHmac, timingSafeEqual } from 'crypto';
import { and, eq, gte } from 'drizzle-orm';
import { db } from '../db';
import { cards, marketingLeads } from '@shared/schema';
import { users } from '@shared/models/auth';
import { isGuestEmail } from '@shared/guest';
import { publicOrigin } from '@shared/market';
import { publicImageUrl } from '../image-storage';
import { sendGuestCardLinkEmail } from '../email-service';

const SOURCE = 'email-my-card';
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
// A typo'd address gets a second go; a script doesn't get a mail cannon.
const SENDS_PER_CARD_PER_DAY = 3;
const DAY = 24 * 60 * 60 * 1000;

function secret(): string {
  return process.env.SESSION_SECRET || 'celebrait-dev-session-secret';
}

function sign(cardId: number, userId: string): string {
  return createHmac('sha256', secret()).update(`resume:${cardId}:${userId}`).digest('base64url').slice(0, 32);
}

async function cardWithOwner(cardId: number) {
  const rows = await db
    .select({
      id: cards.id,
      userId: cards.userId,
      state: cards.conversationData,
      frontImagePath: cards.frontImagePath,
      frontImageUrl: cards.frontImageUrl,
      insideImagePath: cards.insideImagePath,
      insideImageUrl: cards.insideImageUrl,
      ownerEmail: users.email,
    })
    .from(cards)
    .leftJoin(users, eq(users.id, cards.userId))
    .where(eq(cards.id, cardId))
    .limit(1);
  return rows[0] ?? null;
}

export function registerGuestCardLinkRoutes(app: Express): void {
  app.post('/api/studio/cards/:id/email-me', async (req: Request, res: Response) => {
    try {
      const userId = (req as any).session?.otpUserId as string | undefined;
      if (!userId) return res.status(401).json({ message: 'Your session has ended. Make the card again to save it.' });
      const cardId = Number(req.params.id);
      if (!Number.isInteger(cardId)) return res.status(400).json({ message: 'Unknown card.' });
      const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
      if (!EMAIL_RE.test(email) || email.length > 254 || isGuestEmail(email)) {
        return res.status(400).json({ message: 'Enter a valid email address.' });
      }

      const card = await cardWithOwner(cardId);
      // Same answer for "not yours" and "doesn't exist": the id isn't a
      // way to learn which cards exist.
      if (!card || card.userId !== userId) return res.status(404).json({ message: 'Unknown card.' });
      if (!isGuestEmail(card.ownerEmail)) {
        // A real account already gets its card by email and finds it in
        // the studio; this box is only ever shown to guests.
        return res.status(400).json({ message: 'This card is already saved to your account.' });
      }

      const recent = await db
        .select({ id: marketingLeads.id })
        .from(marketingLeads)
        .where(and(eq(marketingLeads.cardId, cardId), eq(marketingLeads.source, SOURCE), gte(marketingLeads.createdAt, new Date(Date.now() - DAY))));
      if (recent.length >= SENDS_PER_CARD_PER_DAY) {
        return res.status(429).json({ message: "We've already emailed this card a few times today. Check your inbox (and spam)." });
      }

      await db.insert(marketingLeads).values({ email, source: SOURCE, cardId, marketingOptIn: false });

      const state = (card.state ?? {}) as { recipient?: { name?: string; occasion?: string } };
      const resumeUrl = `${publicOrigin()}/api/guest/resume/${cardId}/${sign(cardId, userId)}`;
      const sent = await sendGuestCardLinkEmail({
        email,
        recipientName: state.recipient?.name?.trim() || null,
        occasion: state.recipient?.occasion?.trim() || null,
        resumeUrl,
        cardImageUrl: card.frontImagePath ? publicImageUrl(card.frontImagePath) : card.frontImageUrl ?? null,
        insideImageUrl: card.insideImagePath ? publicImageUrl(card.insideImagePath) : card.insideImageUrl ?? null,
      });
      if (!sent) return res.status(502).json({ message: "We couldn't send that just now. Try again in a minute." });
      console.log(`[EMAIL_ME] card ${cardId} link sent`);
      res.json({ ok: true });
    } catch (err) {
      console.error('[EMAIL_ME] failed:', err);
      res.status(500).json({ message: "We couldn't send that just now. Try again in a minute." });
    }
  });

  app.get('/api/guest/resume/:cardId/:sig', async (req: Request, res: Response) => {
    const fallback = '/photo';
    try {
      const cardId = Number(req.params.cardId);
      const sig = String(req.params.sig ?? '');
      if (!Number.isInteger(cardId)) return res.redirect(302, fallback);
      const card = await cardWithOwner(cardId);
      if (!card?.userId || !isGuestEmail(card.ownerEmail)) return res.redirect(302, fallback);
      const want = Buffer.from(sign(cardId, card.userId));
      const got = Buffer.from(sig);
      if (want.length !== got.length || !timingSafeEqual(want, got)) return res.redirect(302, fallback);

      const target = `/studio/card/${cardId}/edit`;
      const session = (req as any).session;
      if (session?.otpUserId === card.userId) return res.redirect(302, target);
      // Someone signed into a REAL account in this browser: never swap
      // them out of it for a guest. Rare (the link went to the guest's own
      // inbox), and they can still open it in a private window.
      if (session?.otpUserId) {
        const [cur] = await db.select({ email: users.email }).from(users).where(eq(users.id, session.otpUserId)).limit(1);
        if (cur && !isGuestEmail(cur.email)) return res.redirect(302, fallback);
      }
      // Fresh session id before signing in (session fixation), as the
      // email sign-in does.
      session.regenerate((regenErr: unknown) => {
        if (regenErr) { console.error('[EMAIL_ME] resume regenerate failed:', regenErr); return res.redirect(302, fallback); }
        (req as any).session.otpUserId = card.userId;
        (req as any).session.save((saveErr: unknown) => {
          if (saveErr) { console.error('[EMAIL_ME] resume save failed:', saveErr); return res.redirect(302, fallback); }
          console.log(`[EMAIL_ME] card ${cardId} reopened from the email`);
          res.redirect(302, target);
        });
      });
    } catch (err) {
      console.error('[EMAIL_ME] resume failed:', err);
      res.redirect(302, fallback);
    }
  });
}
