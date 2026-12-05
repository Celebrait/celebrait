// server/email-service.ts
//
// Email transport + all Studio-era templates.
//
// Studio comms PR1 (2026-04-28) — full sweep of every email the
// Studio sends. See memory note `next_studio_comms_plan.md` for the
// product reasoning behind each template's tone and trigger.
//
// Templates currently wired:
//   • sendOtpEmail                    — auth (login code)
//   • sendCardReadyEmail              — sender, card finished generating
//   • sendGenerationFailedEmail       — sender, gen errored
//   • sendRecipientCardArrivedEmail   — recipient, paid digital order
//   • sendSenderOrderConfirmedEmail   — sender, payment confirmed
//   • sendSenderCardOpenedEmail       — sender, recipient opened the card
//   • sendSenderPrintShippedEmail     — sender, printer dispatched
//   • sendSenderPrintDeliveredEmail   — sender, courier delivered
//
// Conventions across all sender/recipient templates:
//   • Subject lines name the recipient where we have it. No emojis.
//   • The recipient email is "delivery, not marketing" — short body,
//     one CTA. From-name is personalised ("{Sender} via Celebrait").
//     Reply-To is the SENDER'S email so a reply lands with them, not us.
//   • Sender emails feel warm but practical.
//   • Single chassis (logo header · body · CTA · footer). Hand-written
//     HTML kept inline so we don't fight Brevo's template editor —
//     transport is plain SMTP via Brevo relay.

import * as brevo from '@getbrevo/brevo';
import nodemailer from 'nodemailer';
import { AsyncLocalStorage } from 'node:async_hooks';
import { promises as fsp } from 'node:fs';
import path from 'node:path';
import { CONTROLLER, SUPPORT_EMAIL, legalValue } from '@shared/legal';
import { market, publicOrigin, formatMoney as formatMarketMoney } from '@shared/market';
import { cardPrice, shippingPrice } from '@shared/pricing';
import { copyFor } from '@shared/market-copy';
import { christmasOrderLine } from '@shared/christmas';

/** "printed to order by a partner printer, then posted Royal Mail 24"
 *  in GB (today's words); ZA names no printer and no courier. */
const printedThenSent = (our = false) =>
  copyFor().za
    ? 'printed to order, then sent by courier'
    : `printed to order by ${our ? 'our' : 'a'} partner printer, then posted Royal Mail 24`;

// ── Preview capture (admin email tester) ──────────────────────────────
// Lets `/admin/emails` render any template's HTML without sending it
// to Brevo. AsyncLocalStorage gives us a request-scoped capture cell —
// when a preview request runs a template inside renderEmailForPreview(),
// the inner sendEmail() call drops its parts into the cell instead of
// firing SMTP. No template signature changes needed; the existing
// send*Email() functions work unmodified for both real sends and
// previews.
//
// Race-safe: each request gets its own AsyncLocalStorage context, so
// concurrent previews don't see each other's captures.

interface PreviewCapture {
  subject: string;
  html: string;
  text: string;
  to: string;
}

interface PreviewCell {
  captured: PreviewCapture | null;
}

const previewStorage = new AsyncLocalStorage<PreviewCell>();

/** Run a template inside a preview context — sendEmail() will skip
 *  SMTP and stash the rendered parts in the cell instead. Returns
 *  whatever the template captured (or null if the template never
 *  reached sendEmail). */
export async function renderEmailForPreview(
  fn: () => Promise<unknown>,
): Promise<PreviewCapture | null> {
  const cell: PreviewCell = { captured: null };
  await previewStorage.run(cell, fn);
  return cell.captured;
}

// Transport — SMTP preferred (bypasses Brevo API IP restrictions on
// some hosts), falls back to the Brevo API.
function createSmtpTransporter() {
  const smtpUser = process.env.BREVO_SMTP_USER;
  const smtpKey = process.env.BREVO_SMTP_KEY;
  if (!smtpUser || !smtpKey) return null;
  return nodemailer.createTransport({
    host: 'smtp-relay.brevo.com',
    port: 587,
    secure: false,
    auth: { user: smtpUser, pass: smtpKey },
  });
}

// Email is OPTIONAL at boot. If BREVO_API_KEY is absent the app still
// starts — outbound email is simply disabled (SMTP is used instead when
// its creds are present; otherwise sends become a logged no-op). This lets
// staging/preview servers run without email configured. Don't crash here.
const brevoApiKey = process.env.BREVO_API_KEY;
if (!brevoApiKey) {
  console.warn(
    '[EMAIL] BREVO_API_KEY not set — Brevo API email disabled. ' +
      'SMTP is used if BREVO_SMTP_USER/KEY are set; otherwise email sends are skipped.',
  );
} else {
  console.log('Brevo API Key configured: Present');
}

const apiInstance = new brevo.TransactionalEmailsApi();
if (brevoApiKey) {
  apiInstance.setApiKey(brevo.TransactionalEmailsApiApiKeys.apiKey, brevoApiKey);
}

// Domain defaults are UK — Celebrait launches UK-only (V1, founder
// direction 2026-05-27). Both can be overridden via env for staging
// or future SA support. See next_checkout_shipping_robust.md.
const FROM_EMAIL = process.env.MAIL_FROM_EMAIL ?? SUPPORT_EMAIL;
const FROM_NAME = process.env.MAIL_FROM_NAME ?? 'Celebrait';
const PUBLIC_ORIGIN = publicOrigin();

interface EmailParams {
  to: string;
  /** Override the From: address (rare — defaults to FROM_EMAIL). */
  from?: string;
  /** Override the From: display name. Used for the recipient email so
   *  the inbox shows "{Sender} via Celebrait" rather than just
   *  "Celebrait". Falls back to FROM_NAME. */
  fromName?: string;
  /** Override the Reply-To header. Used for the recipient email so
   *  Mum's reply lands in her son's inbox, not Celebrait support. */
  replyTo?: string;
  subject: string;
  text?: string;
  html?: string;
  attachments?: Array<{ name: string; content: string; type: string }>;
  /** Marketing-class email (drop-off nudges, occasion reminders — anything
   *  carrying optOutFooter). Sets the RFC 2369 List-Unsubscribe header so
   *  inbox providers surface their native "Unsubscribe" affordance (also a
   *  deliverability signal Gmail weighs). PECR audit 2026-07-27. */
  marketing?: boolean;
}

// ── Dev email sink ────────────────────────────────────────────────────
// In non-production, every ACTUALLY-FIRED email is also written to disk
// as rendered HTML (dev-emails/<ts>_<subject>.html) so the full lifecycle
// can be inspected even when the dev Brevo key is disabled/absent (it
// 401s — emails trigger correctly but never deliver). Best-effort; never
// blocks or fails the send path. Preview renders (admin tester) don't
// hit this — they short-circuit above.
const DEV_EMAIL_SINK_DIR = path.join(process.cwd(), 'dev-emails');

async function writeDevEmailSink(params: EmailParams): Promise<void> {
  try {
    await fsp.mkdir(DEV_EMAIL_SINK_DIR, { recursive: true });
    const slug =
      params.subject
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 60) || 'email';
    const file = path.join(DEV_EMAIL_SINK_DIR, `${Date.now()}_${slug}.html`);
    const header = `<!-- to: ${params.to} | subject: ${params.subject} -->\n`;
    const body =
      // pre-wrap: plain-text alerts shouldn't fake a phone overflow in the sink.
      params.html ?? `<pre style="white-space: pre-wrap;">${params.text ?? '(no HTML or text body)'}</pre>`;
    await fsp.writeFile(file, header + body);
    console.log(
      `[EMAIL] dev sink → ${path.relative(process.cwd(), file)} (to: ${params.to})`,
    );
  } catch {
    /* best-effort — a sink failure must never affect the send */
  }
}

/** Throwaway tester accounts (research + beta doors) — no mailbox
 *  exists, so never hand Brevo a bounce. */
const TESTER_DOMAIN = /@(testers|guests)\.celebrait\.co\.uk$/i;

export async function sendEmail(params: EmailParams): Promise<boolean> {
  if (TESTER_DOMAIN.test(params.to)) {
    console.log(`[EMAIL] skipped (tester account) → ${params.to}: "${params.subject}"`);
    return true;
  }
  // Preview short-circuit — when running inside renderEmailForPreview(),
  // capture the rendered parts into the request-scoped cell and skip
  // SMTP entirely. Returns true so the caller's existing happy-path
  // logic still runs (e.g. column stamps, log lines).
  const cell = previewStorage.getStore();
  if (cell) {
    cell.captured = {
      subject: params.subject,
      html: params.html ?? '',
      text: params.text ?? '',
      to: params.to,
    };
    return true;
  }

  // Dev sink — record what fired regardless of whether transport works.
  if (process.env.NODE_ENV !== 'production') {
    void writeDevEmailSink(params);
  }

  const from = params.from ?? FROM_EMAIL;
  const fromName = params.fromName ?? FROM_NAME;

  // Prefer Brevo's HTTPS API (port 443). Many hosts block outbound SMTP
  // ports (Render does) — there transporter.sendMail() hangs until timeout,
  // which is what made OTP login spin forever. SMTP is only a fallback for
  // when no API key is configured.
  if (brevoApiKey) {
    return sendEmailViaBrevoApi({ ...params, from, fromName });
  }

  try {
    const transporter = createSmtpTransporter();
    if (!transporter) {
      console.warn(`[EMAIL] no transport configured — skipping send to ${params.to}`);
      return false;
    }
    const mailOptions: any = {
      from: `"${fromName}" <${from}>`,
      to: params.to,
      subject: params.subject,
      text: params.text || 'Email content is available in HTML format.',
    };
    if (params.replyTo) mailOptions.replyTo = params.replyTo;
    if (params.marketing) {
      mailOptions.headers = {
        'List-Unsubscribe': `<mailto:${FROM_EMAIL}?subject=Unsubscribe>`,
      };
    }
    if (params.html) mailOptions.html = params.html;
    if (params.attachments?.length) {
      mailOptions.attachments = params.attachments.map((a) => ({
        filename: a.name,
        content: Buffer.from(a.content, 'base64'),
        contentType: a.type,
      }));
    }
    await transporter.sendMail(mailOptions);
    console.log(`[EMAIL] sent via SMTP to ${params.to}: "${params.subject}"`);
    return true;
  } catch (error: any) {
    console.error('[EMAIL] SMTP error:', error?.message || error);
    return false;
  }
}

async function sendEmailViaBrevoApi(params: EmailParams): Promise<boolean> {
  // No Brevo API key + no SMTP fallback → email is disabled. No-op so the
  // app's happy paths (which call sendEmail and tolerate a false) keep working.
  if (!brevoApiKey) {
    console.warn(`[EMAIL] skipped (no Brevo API key) — would have sent to ${params.to}: "${params.subject}"`);
    return false;
  }
  try {
    const msg = new brevo.SendSmtpEmail();
    msg.to = [{ email: params.to }];
    msg.sender = {
      email: params.from ?? FROM_EMAIL,
      name: params.fromName ?? FROM_NAME,
    };
    if (params.replyTo) {
      msg.replyTo = { email: params.replyTo };
    }
    if (params.marketing) {
      msg.headers = {
        'List-Unsubscribe': `<mailto:${FROM_EMAIL}?subject=Unsubscribe>`,
      };
    }
    msg.subject = params.subject;
    msg.textContent = params.text || 'Email content is available in HTML format.';
    if (params.html) msg.htmlContent = params.html;
    if (params.attachments?.length) {
      msg.attachment = params.attachments.map((a) => ({
        name: a.name,
        content: a.content,
        type: a.type,
      }));
    }
    const result = await apiInstance.sendTransacEmail(msg);
    console.log(`[EMAIL] sent via Brevo API to ${params.to}:`, result.response?.statusCode);
    return true;
  } catch (error: any) {
    console.error('[EMAIL] Brevo API error:', error?.message || error);
    return false;
  }
}

// ── Operator alerts ─────────────────────────────────────────────────
// Plain-text email to the operator (Kevin) for events that MUST NOT sit
// silently in Render logs — above all "customer paid but the print
// submission failed" (audit 2026-07-27, P0-4). No chassis, no marketing
// flag: this is internal ops mail. Fail-soft like everything else.
const ADMIN_ALERT_EMAIL = process.env.ADMIN_ALERT_EMAIL ?? FROM_EMAIL;

export async function sendAdminAlertEmail(
  subject: string,
  lines: string[],
): Promise<boolean> {
  return sendEmail({
    to: ADMIN_ALERT_EMAIL,
    subject: `[Celebrait ALERT] ${subject}`,
    text: lines.join('\n'),
  });
}

// ── Operator: a print job (manual print provider) ───────────────────
// Fired by server/studio/manual-print-provider.ts on the paid flip when
// STUDIO_PRINT_PROVIDER=manual: a human prints and couriers the order.
// Everything needed at the printer and the courier counter in one mail:
// the print-ready file per card, the envelope address as label lines,
// the need-by date, and one link to /admin/fulfilment to mark it done.
export interface AdminPrintJob {
  orderId: string;
  cards: { cardId: number; copies: number; printFileUrl: string; frontImageUrl: string | null }[];
  recipientName: string;
  addressLines: string[];
  shipTo: 'sender' | 'recipient';
  /** Already formatted for the market ("Sat 24 October 2026"), or null. */
  needBy: string | null;
  shippingLabel: string | null;
  giftMessage: string | null;
  envelopeSticker: boolean;
  customerName: string | null;
  customerEmail: string | null;
  adminUrl: string;
}

export async function sendAdminPrintJobEmail(job: AdminPrintJob): Promise<boolean> {
  const short = job.orderId.slice(0, 8);
  const totalCopies = job.cards.reduce((n, c) => n + c.copies, 0);
  const subject =
    `[Celebrait PRINT] ${totalCopies} card${totalCopies === 1 ? '' : 's'} for ${job.recipientName}` +
    (job.needBy ? `, needed by ${job.needBy}` : '') +
    ` (order ${short})`;
  const shipToLine =
    job.shipTo === 'recipient'
      ? 'Post straight to the recipient.'
      : 'Post to the buyer (they hand it over themselves).';

  const text = [
    `New print job: order ${job.orderId}`,
    '',
    `Cards: ${job.cards.length} (${totalCopies} cop${totalCopies === 1 ? 'y' : 'ies'})`,
    ...job.cards.map((c, i) => `  ${i + 1}. Card ${c.cardId} x${c.copies}: ${c.printFileUrl}`),
    '',
    `Need-by date: ${job.needBy ?? 'not given'}`,
    `Postage: ${job.shippingLabel ?? 'Standard'}. ${shipToLine}`,
    job.envelopeSticker ? 'Envelope seal sticker: YES (they paid for it)' : '',
    job.giftMessage ? `Gift note: ${job.giftMessage}` : '',
    '',
    'Ship to:',
    ...job.addressLines.map((l) => `  ${l}`),
    '',
    `Buyer: ${job.customerName ?? '?'} <${job.customerEmail ?? '?'}>`,
    '',
    `Mark it printed / shipped: ${job.adminUrl}`,
  ]
    .filter((l, i, arr) => !(l === '' && arr[i - 1] === ''))
    .join('\n');

  const cell = 'padding:8px 0;border-bottom:1px solid #EFEAE1;vertical-align:top;';
  const cardRows = job.cards
    .map(
      (c, i) => `
      <tr>
        <td style="${cell}width:88px;">${
          c.frontImageUrl
            ? `<img src="${escape(c.frontImageUrl)}" width="72" height="72" alt="Card ${c.cardId}" style="display:block;border:1px solid #E5DFD4;border-radius:4px;object-fit:cover;">`
            : ''
        }</td>
        <td style="${cell}">
          <div style="font-weight:600;">${i + 1}. Card ${c.cardId} &times; ${c.copies}</div>
          <a href="${escape(c.printFileUrl)}" style="color:#5c57d4;">Download print-ready file</a>
          <div style="color:#7A7267;font-size:12px;">6732 &times; 1713 px flat strip: back | front | inside left | inside right</div>
        </td>
      </tr>`,
    )
    .join('');

  const html = `<!doctype html><html><body style="margin:0;padding:24px;background:#FAF8F4;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#211D19;font-size:14px;line-height:1.5;">
  <div style="max-width:560px;margin:0 auto;background:#fff;border:1px solid #E5DFD4;border-radius:8px;padding:24px;">
    <div style="font-size:12px;color:#7A7267;text-transform:uppercase;letter-spacing:.06em;">Print job</div>
    <h1 style="margin:4px 0 4px;font-size:20px;">${totalCopies} card${totalCopies === 1 ? '' : 's'} for ${escape(job.recipientName)}</h1>
    <div style="color:#7A7267;font-size:13px;">Order <span style="font-family:monospace;">${escape(job.orderId)}</span></div>
    <p style="margin:16px 0;padding:10px 12px;background:${job.needBy ? '#EEEDFB' : '#FAF8F4'};border:1px solid ${job.needBy ? '#5c57d4' : '#E5DFD4'};border-radius:6px;">
      <strong>Need-by date:</strong> ${job.needBy ? escape(job.needBy) : 'not given'}<br>
      <strong>Postage:</strong> ${escape(job.shippingLabel ?? 'Standard')}. ${escape(shipToLine)}
      ${job.envelopeSticker ? '<br><strong>Envelope seal sticker:</strong> yes, they paid for it' : ''}
    </p>
    <table role="presentation" cellpadding="0" cellspacing="0" style="width:100%;border-collapse:collapse;">${cardRows}</table>
    <h2 style="margin:20px 0 6px;font-size:14px;">Ship to</h2>
    <div style="font-family:monospace;font-size:14px;background:#FAF8F4;border:1px solid #E5DFD4;border-radius:6px;padding:10px 12px;">${job.addressLines.map((l) => escape(l)).join('<br>')}</div>
    ${job.giftMessage ? `<h2 style="margin:20px 0 6px;font-size:14px;">Gift note</h2><div>${escape(job.giftMessage)}</div>` : ''}
    <p style="margin:20px 0 0;color:#7A7267;font-size:13px;">Buyer: ${escape(job.customerName ?? '?')} &lt;${escape(job.customerEmail ?? '?')}&gt;</p>
    <p style="margin:20px 0 0;"><a href="${escape(job.adminUrl)}" style="display:inline-block;background:#5c57d4;color:#fff;text-decoration:none;padding:10px 16px;border-radius:6px;font-weight:600;">Mark printed / shipped</a></p>
  </div></body></html>`;

  return sendEmail({ to: ADMIN_ALERT_EMAIL, subject, html, text });
}

// ── Shared chassis ──────────────────────────────────────────────────
// All sender/recipient templates use the same outer table layout so
// they read as one product. Pass the inner block via `bodyHtml`.
// Footer opt-out line for non-transactional email (recurring occasion
// reminders + drop-off nudges) — gives a clear way to stop receiving them
// (PECR; audit 2026-07-02). A full token-based one-click unsubscribe is a
// follow-up; this at least provides a manage link + an email opt-out.
function optOutFooter(): string {
  const manageUrl = `${PUBLIC_ORIGIN}/studio/people/reminders`;
  return (
    `You're receiving this because you use Celebrait. ` +
    `<a href="${manageUrl}" style="color:${EMAIL_BRAND};">Manage reminders</a> · ` +
    `<a href="mailto:${FROM_EMAIL}?subject=Unsubscribe" style="color:${EMAIL_BRAND};">Unsubscribe</a>`
  );
}

// Keeper palette (matches the studio + landing — warm paper/ink, hairline
// borders, brand violet). Hex only; email clients don't read CSS vars.
const EMAIL_PAPER = '#FAF8F4'; // warm paper ground
const EMAIL_INK = '#211D19'; // warm near-black — headings
const EMAIL_BODY = '#3a352f'; // warm ink, softened for running text
const EMAIL_STONE = '#7A7267'; // muted warm grey — footer / captions
const EMAIL_HAIR = '#E5DFD4'; // hairline border
const EMAIL_HAIR_SOFT = '#EFEAE1'; // faint inner divider
const EMAIL_BRAND = '#5c57d4'; // brand violet — CTA + links
// Serif stack — Fraunces where a client honours web fonts (rare in mail),
// otherwise a warm serif (Georgia) so headings still read editorial.
const EMAIL_SERIF = "'Fraunces', Georgia, 'Times New Roman', serif";
// Logo lives in client/public → served at the app origin. Absolute URL so
// mail clients can load it; falls back to the "Celebrait" alt when images
// are blocked. NB: relies on PUBLIC_APP_ORIGIN pointing at a live origin.
const EMAIL_LOGO_URL = `${PUBLIC_ORIGIN}/email-logo.png`;

/** Trader line for the footer — entity + postal address (UK distance-
 *  selling rules want the trader identifiable on every receipt). Reads
 *  the shared legal constants with an env override (LEGAL_ENTITY_NAME /
 *  MAIL_POSTAL_ADDRESS) so Phase 0 can flip it on Render. Renders
 *  NOTHING while the values are still placeholders — never "[TBC]" at a
 *  customer. Read per call so an env change doesn't need a restart. */
function traderLine(): string {
  const entity = legalValue(process.env.LEGAL_ENTITY_NAME, CONTROLLER.legalName);
  const address = legalValue(process.env.MAIL_POSTAL_ADDRESS, CONTROLLER.address);
  if (!entity && !address) return '';
  const parts = [entity, address].filter((s): s is string => !!s).map(escape);
  if (entity && CONTROLLER.companyNumber) parts.push(`Company No. ${escape(CONTROLLER.companyNumber)}`);
  return `<div style="margin-top: 10px; line-height: 1.6;">${parts.join(' &middot; ')}</div>`;
}

function chassis(opts: {
  preheader: string;
  bodyHtml: string;
  /** Optional serif headline rendered above the body (a Keeper moment). */
  heading?: string;
  /** Optional hero image(s) — the card art — rendered above the body,
   *  stacked with an optional caption over each ("Front" / "Inside").
   *  Callers must pass ABSOLUTE urls; mail clients can't resolve paths. */
  heroImages?: Array<{ src: string; alt: string; caption?: string }>;
  /** Optional raw HTML hero block above the body — used for the small
   *  print-ready spread (see printSpreadHero). Takes precedence over
   *  heroImages. */
  heroHtml?: string;
  /** Optional CTA button rendered after bodyHtml. */
  cta?: { label: string; href: string };
  /** Optional secondary line under the CTA (e.g. tracking ref). */
  postCtaHtml?: string;
  /** Optional opt-out line above the sign-off — for non-transactional
   *  email only (reminders / drop-off nudges). */
  footerNote?: string;
}): string {
  const headingHtml = opts.heading
    ? `
        <tr>
          <td class="em-pad" style="padding: 30px 40px 0 40px;">
            <h1 style="margin: 0; font-family: ${EMAIL_SERIF}; font-size: 22px; font-weight: 700; color: ${EMAIL_INK}; letter-spacing: -0.015em; line-height: 1.3;">
              ${escape(opts.heading)}
            </h1>
          </td>
        </tr>`
    : '';
  const heroImages = opts.heroImages ?? [];
  const heroRow = opts.heroHtml
    ? `
        <tr>
          <td class="em-pad" style="padding: 24px 40px 0 40px;" align="center">
            ${opts.heroHtml}
          </td>
        </tr>`
    : heroImages.length
    ? `
        <tr>
          <td class="em-pad" style="padding: 24px 40px 0 40px;" align="center">
            ${heroImages
              .map(
                (img, i) => `
              ${
                img.caption
                  ? `<div style="margin: ${i === 0 ? '0' : '20'}px 0 8px; font-size: 11px; text-transform: uppercase; letter-spacing: 0.14em; color: ${EMAIL_STONE};">${escape(img.caption)}</div>`
                  : i > 0
                    ? '<div style="height: 18px; line-height: 18px; font-size: 0;">&nbsp;</div>'
                    : ''
              }
              <img src="${escape(img.src)}" alt="${escape(img.alt)}" width="360" style="display: block; margin: 0 auto; width: 100%; max-width: 360px; height: auto; border-radius: 14px; border: 1px solid ${EMAIL_HAIR};">`,
              )
              .join('')}
          </td>
        </tr>`
    : '';
  const ctaHtml = opts.cta
    ? `
        <tr>
          <td class="em-pad" style="padding: 24px 40px 8px 40px;" align="center">
            <a href="${escape(opts.cta.href)}" class="em-cta" style="display: inline-block; background: ${EMAIL_BRAND}; color: #ffffff; font-weight: 600; font-size: 15px; text-decoration: none; padding: 14px 36px; border-radius: 10px;">
              ${escape(opts.cta.label)} &rarr;
            </a>
          </td>
        </tr>`
    : '';
  const postCtaBlock = opts.postCtaHtml
    ? `
        <tr>
          <td class="em-pad" style="padding: 16px 40px 0 40px; color: ${EMAIL_STONE}; font-size: 14px; line-height: 1.6;">
            ${opts.postCtaHtml}
          </td>
        </tr>`
    : '';
  return `
    <!DOCTYPE html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>
          /* Phone pass (launch audit 2026-10-06): the card was a fixed 520px
             table → 568px scroll width at 375px. Fluid outer table +
             tighter gutters + full-width CTA under 480px; desktop unchanged. */
          @media only screen and (max-width: 480px) {
            .em-outer { padding: 20px 12px !important; }
            .em-pad { padding-left: 20px !important; padding-right: 20px !important; }
            .em-cta { display: block !important; width: 100% !important; box-sizing: border-box !important; padding-left: 0 !important; padding-right: 0 !important; text-align: center !important; }
          }
        </style>
      </head>
      <body style="margin: 0; padding: 0; background: ${EMAIL_PAPER}; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif;">
        <span style="display: none !important; visibility: hidden; opacity: 0; color: transparent; font-size: 1px; line-height: 1px; max-height: 0; max-width: 0; overflow: hidden;">${escape(opts.preheader)}</span>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background: ${EMAIL_PAPER};">
          <tr>
            <td align="center" class="em-outer" style="padding: 48px 24px;">
              <!--[if mso]><table role="presentation" width="520" cellspacing="0" cellpadding="0" border="0"><tr><td><![endif]-->
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="width: 100%; max-width: 520px; background: #ffffff; border-radius: 16px; border: 1px solid ${EMAIL_HAIR};">
                <tr>
                  <td class="em-pad" style="padding: 26px 40px 22px 40px; text-align: center; border-bottom: 1px solid ${EMAIL_HAIR_SOFT};">
                    <img src="${EMAIL_LOGO_URL}" alt="Celebrait" width="150" style="display: inline-block; width: 150px; max-width: 60%; height: auto;">
                  </td>
                </tr>
                ${headingHtml}
                ${heroRow}
                <tr>
                  <td class="em-pad" style="padding: ${opts.heading || heroImages.length || opts.heroHtml ? '18' : '30'}px 40px 8px 40px; color: ${EMAIL_BODY}; font-size: 16px; line-height: 1.7;">
                    ${opts.bodyHtml}
                  </td>
                </tr>
                ${ctaHtml}
                ${postCtaBlock}
                <tr>
                  <td class="em-pad" style="padding: 30px 40px 34px 40px; margin-top: 8px; color: ${EMAIL_STONE}; font-size: 13px; border-top: 1px solid ${EMAIL_HAIR_SOFT};">
                    ${opts.footerNote ? `<div style="margin-bottom: 14px; line-height: 1.6;">${opts.footerNote}</div>` : ''}Celebrait${traderLine()}
                  </td>
                </tr>
              </table>
              <!--[if mso]></td></tr></table><![endif]-->
            </td>
          </tr>
        </table>
      </body>
    </html>
  `;
}

/** Absolutise an image url for email — mail clients can't resolve
 *  app-relative paths. R2 urls are already absolute and pass through. */
function absoluteEmailImage(u?: string | null): string | null {
  if (!u) return null;
  return u.startsWith('http') ? u : `${PUBLIC_ORIGIN}${u}`;
}

/** Build a SMALL print-ready hero: the folded-card spreads stacked —
 *  front (rear · front) on top, inside (blank · inside) below, split by a
 *  dashed fold. A compact reminder of the printed product, not a big
 *  image (Kevin 2026-07-11). Returns '' when there's no art. Email-safe
 *  tables + inline styles only. NOTE: not used on recipient email — the
 *  receiver shouldn't see the card before they open it. */
function printSpreadHero(frontUrl?: string | null, insideUrl?: string | null): string {
  const front = absoluteEmailImage(frontUrl);
  const inside = absoluteEmailImage(insideUrl);
  if (!front && !inside) return '';
  const P = 120; // panel size (px) — small on purpose
  const cap = (t: string) =>
    `<div style="margin: 0 0 6px; font-size: 10px; letter-spacing: 0.14em; text-transform: uppercase; color: ${EMAIL_STONE};">${t}</div>`;
  const art = (src: string, alt: string) =>
    `<img src="${escape(src)}" alt="${escape(alt)}" width="${P}" style="display: block; width: ${P}px; max-width: 100%; height: auto;">`;
  // Blank panel — white, a faint panel label + the celebrait logo, mirroring
  // the studio print files. (Mail clients can't reliably overlay a watermark
  // ON an image — Gmail strips positioning, Outlook has none — so the art
  // panels stay clean; the logo-on-white branding carries the print look.)
  //
  // On the REAR (showLogo) side the label sits at the panel's vertical centre
  // and the logo drops to the foot — a real card-back look — via a full-height
  // two-row table (email-safe; the outer valign is overridden by this table
  // filling the P×P cell). The plain INSIDE side stays a simple centred label.
  const labelStyle = `font-family: ${EMAIL_SERIF}; font-size: 9px; letter-spacing: 0.12em; color: #c9c2b6;`;
  const blank = (label: string, showLogo: boolean) =>
    showLogo
      ? `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" style="height: ${P}px;">
      <tr><td height="${Math.round(P * 0.6)}" valign="bottom" align="center" style="${labelStyle}">${label}</td></tr>
      <tr><td valign="bottom" align="center" style="padding-bottom: 12px;"><img src="${EMAIL_LOGO_URL}" alt="Celebrait" width="54" style="display: inline-block; width: 54px; max-width: 70%; height: auto;"></td></tr>
    </table>`
      : `<div style="text-align: center; ${labelStyle}">${label}</div>`;
  const spread = (leftInner: string, right: string) => `
    <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center" style="border-collapse: separate; border: 1px solid ${EMAIL_HAIR}; border-radius: 8px; overflow: hidden;">
      <tr>
        <td valign="middle" align="center" width="${P}" height="${P}" style="width: ${P}px; height: ${P}px; background: #ffffff; border-right: 1px dashed ${EMAIL_HAIR};">${leftInner}</td>
        <td valign="middle" align="center" width="${P}" style="width: ${P}px;">${right}</td>
      </tr>
    </table>`;
  // Logo on the REAR panel only (the card's back cover); the inside-left
  // stays blank (Kevin 2026-07-11).
  const frontBlock = front ? `${cap('Front')}${spread(blank('REAR', true), art(front, 'Your card front'))}` : '';
  const insideBlock = inside ? `${cap('Inside')}${spread(blank('INSIDE', false), art(inside, 'Your card inside'))}` : '';
  const gap = front && inside ? '<div style="height: 16px; line-height: 16px; font-size: 0;">&nbsp;</div>' : '';
  return `${frontBlock}${gap}${insideBlock}`;
}

// ── Make-your-own link (lead capture from the digital card viewer) ──
// The recipient of a card said "not right now — email me the link".
// One warm email, sent immediately, so the intent survives the moment.
export async function sendMakeYourOwnLinkEmail(
  email: string,
  opts?: { recipientName?: string | null; occasionDate?: string | null },
): Promise<boolean> {
  // The copy below is the photo route ("upload a photo, describe the scene"),
  // so the link is the photo maker. It pointed at /make, the three-card
  // builder, which asks none of that (launch audit 2026-11-26).
  const startUrl = `${PUBLIC_ORIGIN}/photo/make`;
  // Occasion-capture variant: acknowledge the nudge they set up. The
  // nudge email itself is a post-launch scheduled job — this line is
  // the promise, the stored occasion_date is the mechanism.
  const nudgeLine =
    opts?.occasionDate
      ? `<p style="margin: 0 0 16px;">We've saved ${
          opts.recipientName ? `${escape(opts.recipientName)}'s` : 'the'
        } date. We'll remind you in good time, with a card idea ready to go.</p>`
      : '';
  const body = `
    <p style="margin: 0 0 16px;">Hi,</p>
    <p style="margin: 0 0 16px;">
      You asked us to save the link. Here it is. When you're ready, make
      someone a card: upload a photo, describe the scene, and we'll put
      them in it. Then we print it and post it for you.
    </p>
    ${nudgeLine}
    <p style="margin: 0 0 8px;">
      It's free to make. You only pay when you send one.
    </p>
  `;
  const html = chassis({
    preheader: "Your link to make a card, whenever you're ready.",
    bodyHtml: body,
    cta: { label: 'Make a card', href: startUrl },
  });
  const text =
    `Hi,\n\nYou asked us to save the link. Here it is. When you're ready, make someone a card: upload a photo, describe the scene, and we'll put them in it. Then we print it and post it for you.\n\nMake a card: ${startUrl}\n\nIt's free to make. You only pay when you send one.\n\nCelebrait`;
  return sendEmail({
    to: email,
    subject: 'Your link to make a card, whenever you\'re ready',
    html,
    text,
  });
}

// ── Early access (pre-launch list) ───────────────────────────────────
// Fired when someone joins the launching-soon list (marketing_leads,
// source 'early-access'). Deliberately has NO call to action: the site
// is locked, so every link would land them back on the same page. The
// job here is simply to prove the signup worked and say what happens
// next — a social push sends people who don't know us yet, and silence
// after handing over an email address reads as a dead form.
//
// Marketing-class: sets List-Unsubscribe and carries a visible opt-out,
// because this is a list they joined rather than an order they placed.
export async function sendEarlyAccessConfirmEmail(params: {
  email: string;
  firstName?: string | null;
  marketingOptIn?: boolean;
}): Promise<boolean> {
  const { email, firstName, marketingOptIn } = params;
  const greeting = firstName ? `Hi ${escape(firstName)},` : 'Hi,';
  // Only promise the extra emails to people who actually ticked the box.
  const optInLine = marketingOptIn
    ? `<p style="margin: 0 0 16px;">You also said yes to the odd card idea once we're up and running. We'll keep those rare, and worth opening.</p>`
    : '';
  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      Thanks for putting your name down. You're on the early-access list,
      which means you'll hear from us before we tell anybody else.
    </p>
    <p style="margin: 0 0 16px;">
      Here's the idea: tell us about someone, or hand us a photo of them,
      and we'll make a card that is genuinely <strong>about them</strong>
      rather than about a generic birthday. Printed properly on heavy
      card, and posted ${copyFor().anywhere}.
    </p>
    ${optInLine}
    <p style="margin: 0 0 8px;">
      We're not open yet. When we are, you'll get one email from us with
      the doors unlocked. Nothing else in between.
    </p>
  `;
  const html = chassis({
    preheader: "You're on the list. We'll email you the moment we open.",
    heading: "You're on the list.",
    heroImages: [
      {
        src: `${PUBLIC_ORIGIN}/og-image.jpg`,
        alt: 'A real photo of a couple, turned into a personalised illustrated card',
      },
    ],
    bodyHtml: body,
    footerNote:
      `You're getting this because you joined the Celebrait early-access list. ` +
      `<a href="mailto:${FROM_EMAIL}?subject=Unsubscribe" style="color:${EMAIL_BRAND};">Unsubscribe</a>`,
  });
  const text =
    `${firstName ? `Hi ${firstName},` : 'Hi,'}\n\n` +
    `Thanks for putting your name down. You're on the early-access list, which means you'll hear from us before we tell anybody else.\n\n` +
    `Here's the idea: tell us about someone, or hand us a photo of them, and we'll make a card that is genuinely about them rather than about a generic birthday. Printed properly on heavy card, and posted ${copyFor().anywhere}.\n\n` +
    (marketingOptIn
      ? `You also said yes to the odd card idea once we're up and running. We'll keep those rare, and worth opening.\n\n`
      : '') +
    `We're not open yet. When we are, you'll get one email from us with the doors unlocked. Nothing else in between.\n\n` +
    `Aidan at Celebrait\n\n` +
    `You're getting this because you joined the Celebrait early-access list. To stop, reply with "Unsubscribe".`;
  return sendEmail({
    to: email,
    subject: "You're on the list",
    html,
    text,
    marketing: true,
  });
}

// ── Welcome, no offer (the Christmas ad's signups, 2026-11-18) ───────
// Same hello as the welcome below with the offer box, the offer subject
// and the claim button taken out: the one thing to do next is make the
// card they came for.
async function sendPlainWelcomeEmail(params: { email: string; firstName?: string | null; christmas?: boolean }): Promise<boolean> {
  const { email, firstName } = params;
  const greeting = firstName ? `Hi ${escape(firstName)},` : 'Hi,';
  // Two readers (2026-11-27). The Christmas ad's signups came for three
  // Christmas cards, so they get that and a link straight back to it.
  // Everyone else gets this whenever the launch offer is switched off:
  // they may have come for a photo card, so it names what is open and
  // sends them to the front door rather than to Christmas questions.
  const threeCards = params.christmas === true
    || await (await import('./routes/site-lock')).makerOpen().catch(() => false);
  const makeUrl = params.christmas ? `${PUBLIC_ORIGIN}/make?occasion=christmas` : `${PUBLIC_ORIGIN}/`;
  const what = params.christmas
    ? "Tell us who it's for and one thing about them, and we write and illustrate three to choose from,"
    : threeCards
      ? "Give us a photo of them and the scene you can picture and we draw them into it, or tell us a little about them and we write and illustrate three to choose from,"
      : "Give us a photo of them and the scene you can picture, and we draw them into it,";
  const preheader = params.christmas
    ? 'Three cards to choose from, written and drawn for one person.'
    : 'A card made for one person, printed properly and posted.';
  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      Lovely to have you. Celebrait makes cards <strong>for one person</strong>.
      ${what} printed properly and posted
      ${copyFor().anywhere}.
    </p>
    <p style="margin: 0 0 8px;">
      It's free to make and there's no rush to buy a thing. Your cards are
      saved in your studio whenever you come back.
    </p>
  `;
  const html = chassis({
    preheader,
    heading: "You're in. Let's make someone's day.",
    heroImages: [
      {
        src: `${PUBLIC_ORIGIN}/og-image.jpg`,
        alt: 'A real photo of a couple, turned into a personalised illustrated anniversary card',
      },
    ],
    bodyHtml: body,
    cta: { label: 'Make a card', href: makeUrl },
  });
  const text =
    `${firstName ? `Hi ${firstName},` : 'Hi,'}\n\nLovely to have you. Celebrait makes cards for one person. ${what} printed properly and posted ${copyFor().anywhere}.\n\nIt's free to make and there's no rush to buy a thing. Your cards are saved in your studio whenever you come back.\n\nMake a card: ${makeUrl}\n\nAidan at Celebrait`;
  return sendEmail({ to: email, subject: 'Welcome to Celebrait', html, text });
}

// ── Welcome (fired once on signup) ───────────────────────────────────
// Warm hello + a nudge to make the first card. Fired from the OTP-verify
// and Google new-user branches (fire-and-forget). No card hero — they
// haven't made one yet. firstName may be absent (name is captured on the
// welcome step, just after account creation).
export async function sendWelcomeEmail(params: {
  email: string;
  firstName?: string | null;
  /** false = the plain welcome, no first-card offer: for someone who came
   *  in through the Christmas ad, whose card is sold at full price
   *  (shared/christmas.ts). Promising them an offer the checkout won't
   *  give would be a lie. Default true. */
  offer?: boolean;
}): Promise<boolean> {
  const { email, firstName } = params;
  if (params.offer === false) return sendPlainWelcomeEmail({ email, firstName, christmas: true });
  // Land on the studio home — the free-card band + Year Ahead pick the
  // story up exactly where this email leaves it.
  const studioUrl = `${PUBLIC_ORIGIN}/studio`;
  // The launch offer (2026-11-06): first photo card on us while it's open.
  const onUs = (await import('./routes/site-lock')).freeFirstCardOpen().then((o) => o.open).catch(() => false);
  // ONE OFFER, ONE SWITCH (2026-11-27): with the offer off (or capped)
  // there is nothing to promise, so the plain welcome goes instead. There
  // is no half-price version any more.
  if (!(await onUs)) return sendPlainWelcomeEmail({ email, firstName });
  const offerTitle = 'Your first photo card’s on us. Seriously.';
  const offerPrice = `<strong>on us</strong>: just ${moneyHtml(shippingPrice())} postage`;
  const offerPriceText = `on us (just ${formatMarketMoney(shippingPrice())} postage)`;
  const greeting = firstName ? `Hi ${escape(firstName)},` : 'Hi,';
  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      Lovely to have you. Celebrait makes cards <strong>for one person</strong>.
      Give us a photo of them and the scene you can picture, and we draw them into it,
      printed properly and posted ${copyFor().anywhere}.
    </p>
    <div style="background: #f2f1fb; border: 1px solid #e5e4f9; border-radius: 14px; padding: 18px 20px; margin: 0 0 18px;">
      <p style="margin: 0 0 6px; font-weight: 700; color: #211D19;">
        &#127873;&nbsp; ${offerTitle}
      </p>
      <p style="margin: 0; font-size: 14px;">
        Tell us <strong>three dates that matter</strong>: birthdays,
        anniversaries, any day worth a card. Do that and your first photo card is
        ${offerPrice}. One per account and per address, UK only, while the launch offer lasts; if it has closed when you order, the card is its usual ${moneyHtml(cardPrice('photo'))}. We'll watch every date
        you add and nudge you in good time, so nobody's day slips past
        again.
      </p>
    </div>
    <p style="margin: 0 0 8px;">
      It takes about a minute to add a date, and there's no rush to buy a
      thing, though the launch offer won’t run for ever.
    </p>
  `;
  const html = chassis({
    preheader: 'Your first photo card’s on us. Three dates that matter, and it’s yours.',
    heading: "You're in. Let's make someone's day.",
    heroImages: [
      {
        src: `${PUBLIC_ORIGIN}/og-image.jpg`,
        alt: 'A real photo of a couple, turned into a personalised illustrated anniversary card',
      },
    ],
    bodyHtml: body,
    cta: { label: 'Claim my free card', href: studioUrl },
    postCtaHtml: `<p style="margin: 14px 0 0; text-align: center; font-size: 13px; color: ${EMAIL_STONE};">Rather dive straight in? <a href="${PUBLIC_ORIGIN}/photo/make" style="color: ${EMAIL_BRAND}; font-weight: 600;">Start a card</a>. It's free to make.</p>`,
  });
  const text =
    `${firstName ? `Hi ${firstName},` : 'Hi,'}\n\nLovely to have you. Celebrait makes cards for one person. Give us a photo of them and the scene you can picture, and we draw them into it, printed properly and posted ${copyFor().anywhere}.\n\nYOUR FIRST PHOTO CARD'S ON US. SERIOUSLY.\nTell us three dates that matter: birthdays, anniversaries, any day worth a card. Do that and your first photo card is ${offerPriceText}. One per account and per address, UK only, while the launch offer lasts; if it has closed when you order, the card is its usual ${formatMarketMoney(cardPrice('photo'))}. We'll watch every date you add and nudge you in good time.\n\nClaim my free card: ${studioUrl}\nOr start a card straight away (free to make): ${PUBLIC_ORIGIN}/photo/make\n\nAidan at Celebrait`;
  return sendEmail({ to: email, subject: 'Welcome: your first photo card’s on us', html, text });
}

// ── Dates-nudge flow (marketing — opted-in accounts only) ───────────
// Two sends max per account, dispatched by server/recovery/dates-nudge.ts.
// D2: ring-state urgency. D7: softer, date-aware Christmas angle.
export async function sendDatesNudgeEmail(params: {
  email: string;
  firstName?: string | null;
  keyDates: number;
  variant: 'd2' | 'd7';
}): Promise<boolean> {
  const { email, firstName, keyDates, variant } = params;
  const remaining = Math.max(1, 3 - keyDates);
  const studioUrl = `${PUBLIC_ORIGIN}/studio`;
  const greeting = firstName ? `Hi ${escape(firstName)},` : 'Hi,';
  // ⚠️ TWO THINGS, NOT ONE (Aidan 2026-11-27). This email was written to
  // chase THE OFFER, so when the offer went behind a switch I stopped it
  // sending at all — which threw away the only thing chasing someone who
  // signed up and drifted. The DATES are worth an email on their own:
  // nobody wants to be the person who remembers on the day. So it always
  // sends, and the offer only decides what it argues.
  //
  // The three-dot ring counts to three because three dates unlock the
  // card. With no card to unlock there is no threshold, so it goes and
  // the email simply says what we are watching.
  const offerOn = await (await import('./routes/site-lock')).freeFirstCardOpen().then((o) => o.open).catch(() => false);
  const prizeHtml = `<strong>on us</strong> (just ${moneyHtml(shippingPrice())} postage)`;
  // Inline ring state — three dots, filled per key date. Email-safe spans.
  const dots = [0, 1, 2]
    .map((i) =>
      i < keyDates
        ? `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${EMAIL_BRAND};margin:0 3px;"></span>`
        : `<span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:#ffffff;border:2px solid #D9D5F0;margin:0 3px;box-sizing:border-box;"></span>`,
    )
    .join('');
  const watchingLine = keyDates === 0
    ? 'Nothing in your calendar yet.'
    : `We're watching ${keyDates === 1 ? 'one day' : `${keyDates} days`} for you.`;
  const block = offerOn
    ? `
    <div style="text-align:center;background:#f2f1fb;border:1px solid #e5e4f9;border-radius:14px;padding:18px;margin:0 0 18px;">
      <div style="margin-bottom:8px;">${dots}</div>
      <p style="margin:0;font-weight:700;color:#211D19;">${keyDates} of 3 dates added</p>
      <p style="margin:4px 0 0;font-size:13px;color:${EMAIL_STONE};">${remaining} more and your first photo card is ${prizeHtml}.</p>
    </div>`
    : `
    <div style="text-align:center;background:#f2f1fb;border:1px solid #e5e4f9;border-radius:14px;padding:18px;margin:0 0 18px;">
      <p style="margin:0;font-weight:700;color:#211D19;">${watchingLine}</p>
      <p style="margin:4px 0 0;font-size:13px;color:${EMAIL_STONE};">Add a birthday, an anniversary, any day worth a card. About a minute each.</p>
    </div>`;

  let subject: string;
  let heading: string;
  let body: string;
  if (variant === 'd2') {
    subject = offerOn
      ? (remaining === 1 ? 'One date from your free photo card' : 'Your free photo card is still waiting')
      : (keyDates === 0 ? 'Whose days should we be watching?' : 'One more day worth watching?');
    heading = offerOn
      ? `You're ${remaining} ${remaining === 1 ? 'date' : 'dates'} from a card on us.`
      : (keyDates === 0 ? 'We don\u2019t know whose days to watch yet.' : 'Who else is worth remembering?');
    body = offerOn
      ? `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;">
        Quick one: the first photo card on us we mentioned is still yours to
        claim. Add ${remaining === 1 ? 'one more date that matters' : `${remaining} more dates that matter`}
        and it unlocks: a birthday, an anniversary, any day
        worth a card. About a minute's work.
      </p>
      ${block}
      <p style="margin:0 0 8px;">
        We watch every date you add and nudge you in good time. That's the
        whole point of us.
      </p>`
      : `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;">
        You're in, but ${keyDates === 0 ? 'we still don\u2019t know whose days matter to you' : 'there are probably a few more we should know about'}.
        Tell us the birthdays and anniversaries worth a card and we'll nudge
        you in good time before each one \u2014 far enough ahead that it gets
        made in slippers rather than in a panic at the petrol station.
      </p>
      ${block}
      <p style="margin:0 0 8px;">
        Nothing to buy. We watch the dates whether you make a card or not.
      </p>`;
  } else {
    const days = daysUntilChristmas();
    subject = `Christmas is in ${days} days. Whose card will it be?`;
    heading = 'The best cards are made early.';
    body = `
      <p style="margin:0 0 16px;">${greeting}</p>
      <p style="margin:0 0 16px;">
        Christmas is in <strong>${days} days</strong>. Somebody's birthday
        is closer than you think. The dates you add now are the panics you
        skip later. We'll watch them all and nudge you in good time.
      </p>
      ${block}
      <p style="margin:0 0 8px;">
        ${offerOn
          ? 'No rush to buy a thing. The free photo card waits for the right moment.'
          : 'No rush to buy a thing. The reminders are the point; the card is up to you.'}
      </p>`;
  }

  const html = chassis({
    preheader: offerOn
      ? 'Three dates that matter, and your first photo card is on us.'
      : 'Tell us the days that matter and we\u2019ll nudge you in good time.',
    heading,
    bodyHtml: body,
    cta: { label: 'Add a date', href: studioUrl },
    footerNote: optOutFooter(),
  });
  const textBody = variant === 'd2'
    ? (offerOn
        ? `Your free photo card is still waiting. You're ${remaining} ${remaining === 1 ? 'date' : 'dates'} away. Add the days that matter and it unlocks: your first photo card on us, just ${formatMarketMoney(shippingPrice())} postage.`
        : `${watchingLine} Tell us the birthdays and anniversaries worth a card and we'll nudge you in good time before each one. Nothing to buy.`)
    : (offerOn
        ? `Christmas is in ${daysUntilChristmas()} days. Add the dates that matter now and skip the panics later. Just ${remaining} more and your first photo card is on us.`
        : `Christmas is in ${daysUntilChristmas()} days. Add the dates that matter now and skip the panics later. ${watchingLine}`);
  const text = `${firstName ? `Hi ${firstName},` : 'Hi,'}\n\n${textBody}\n\nAdd a date: ${studioUrl}\n\nAidan at Celebrait`;
  return sendEmail({ to: email, subject, html, text, marketing: true });
}

function daysUntilChristmas(): number {
  const now = new Date();
  let xmas = new Date(now.getFullYear(), 11, 25);
  if (xmas < now) xmas = new Date(now.getFullYear() + 1, 11, 25);
  return Math.ceil((xmas.getTime() - now.getTime()) / 86_400_000);
}

// ── OTP (auth) ───────────────────────────────────────────────────────
export async function sendOtpEmail(email: string, code: string): Promise<boolean> {
  // Route through sendEmail so it uses the same transport policy (HTTPS API
  // preferred). Previously this was SMTP-only with no fallback, so on hosts
  // that block SMTP the login code never sent and the UI hung.
  return sendEmail({
    to: email,
    subject: `${code} is your Celebrait verification code`,
    text: `Your verification code is ${code}. It expires in 30 minutes.`,
    html: otpHtml(code),
  });
}

function otpHtml(code: string): string {
  // Routed through the same chassis as everything else so auth email
  // carries the Keeper frame (logo, paper, hairlines). The code block is
  // the body; violet numerals echo the brand.
  const body = `
    <p style="margin: 0 0 24px;">Enter this code to sign in. It expires in 30 minutes.</p>
    <div style="background: #f2f1fb; border: 1px solid #e5e4f9; border-radius: 14px; padding: 22px; text-align: center; margin: 0 0 8px;">
      <span style="font-size: 40px; font-weight: 800; letter-spacing: 10px; color: ${EMAIL_BRAND};">${escape(code)}</span>
    </div>
    <p style="margin: 20px 0 0; color: ${EMAIL_STONE}; font-size: 13px;">If you didn't request this, you can safely ignore this email.</p>
  `;
  return chassis({
    preheader: 'Your Celebrait verification code (expires in 30 minutes).',
    heading: 'Your verification code',
    bodyHtml: body,
  });
}

// ── Card ready (sender) ─────────────────────────────────────────────
// Fired when generation completes successfully. Plugs the "user
// navigated away during the ~45s wait" gap — without this email, the
// success path was silent. Biggest single conversion lever in the
// Studio funnel.
export async function sendCardReadyEmail(params: {
  senderEmail: string;
  senderName: string | null;
  recipientName: string | null;
  occasion: string | null;
  cardId: number;
  /** Front image of the finished card — shown as the email hero so the
   *  sender SEES what they made (biggest conversion lever). Absolute or
   *  app-relative; absolutised here. Null → no hero (copy-only email). */
  cardImageUrl?: string | null;
  /** Inside image — shown beneath the front (labelled Front / Inside) so
   *  the email previews both sides of the card. */
  insideImageUrl?: string | null;
}): Promise<boolean> {
  const { senderEmail, senderName, recipientName, occasion, cardId, cardImageUrl, insideImageUrl } =
    params;

  const subjectSubject = recipientName
    ? `${recipientName}'s ${occasion ?? ''} card is ready`.replace(/\s+/g, ' ').trim()
    : 'Your card is ready';

  const greeting = senderName ? `Hi ${escape(senderName)},` : 'Hi there,';
  const recipientClause = recipientName
    ? `${escape(recipientName)}'s ${escape(occasion ?? '')} card`.replace(/\s+/g, ' ').trim()
    : 'Your card';
  // Raw (unescaped) variant for the heading + image alt — chassis escapes
  // those itself, so passing the pre-escaped `recipientClause` would
  // double-escape ("Father&#39;s"). Body HTML keeps the escaped one.
  const recipientClauseRaw = recipientName
    ? `${recipientName}'s ${occasion ?? ''} card`.replace(/\s+/g, ' ').trim()
    : 'Your card';

  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      Here's the card you made. Have a look. If it looks right, it's ready to send. If it's not quite right, start again with the same details: we keep your photo, scene and message, so you're never starting from scratch.
    </p>
    <p style="margin: 0 0 8px;">
      No rush. Every version stays in your gallery.
    </p>
  `;

  const cardUrl = `${PUBLIC_ORIGIN}/studio/card/${cardId}`;
  const html = chassis({
    preheader: 'Have a look. Send it, or start again with the same details.',
    heading: `${recipientClauseRaw} is ready`,
    heroHtml: printSpreadHero(cardImageUrl, insideImageUrl) || undefined,
    bodyHtml: body,
    cta: { label: 'View your card', href: cardUrl },
  });

  const text =
    `${senderName ? `Hi ${senderName},\n\n` : ''}` +
    `${recipientClause} is ready. Have a look. If it looks right, it's ready to send. If it's not quite right, start again with the same details: we keep your photo, scene and message, so you're never starting from scratch.\n\n` +
    `View your card: ${cardUrl}\n\n` +
    `No rush. Every version stays in your gallery.\n\nCelebrait`;

  return sendEmail({ to: senderEmail, subject: subjectSubject, html, text });
}

// ── Email me my card (guest, photo route) ──────────────────────────
// A guest has no account to come back to, so a card they make and leave
// is lost (Aidan 2026-12-05: a woman made the same card twice and we had
// no way to reach her). "Email me my card" sends ONE email they asked
// for: the card, and a signed link that opens it again on any device.
// Not a list, so no unsubscribe: nothing else is ever sent from it.
export async function sendGuestCardLinkEmail(params: {
  email: string;
  recipientName: string | null;
  occasion: string | null;
  resumeUrl: string;
  cardImageUrl?: string | null;
  insideImageUrl?: string | null;
}): Promise<boolean> {
  const { email, recipientName, occasion, resumeUrl, cardImageUrl, insideImageUrl } = params;
  const forWhom = recipientName ? `your card for ${recipientName}` : 'your card';
  const christmas = (occasion ?? '').trim().toLowerCase() === 'christmas';
  const orderLine = christmas ? christmasOrderLine() : '';
  const body = `
    <p style="margin: 0 0 16px;">Hi,</p>
    <p style="margin: 0 0 16px;">
      Here's ${escape(forWhom)}, saved just as you left it. Tap below to
      come back to it, change anything, or send it. We print it and post it for you.
    </p>
    <p style="margin: 0 0 8px;">
      You only pay when you send it.${orderLine ? ` ${escape(orderLine)}` : ''}
    </p>
  `;
  const heading = recipientName ? `Your card for ${recipientName}` : 'Your card';
  const html = chassis({
    preheader: 'Saved just as you left it. Come back whenever you like.',
    heading,
    heroHtml: printSpreadHero(cardImageUrl, insideImageUrl) || undefined,
    bodyHtml: body,
    cta: { label: 'Back to your card', href: resumeUrl },
  });
  const text =
    `Hi,\n\nHere's ${forWhom}, saved just as you left it. Come back to it, change anything, or send it. We print it and post it for you.\n\n` +
    `Back to your card: ${resumeUrl}\n\n` +
    `You only pay when you send it.${orderLine ? ` ${orderLine}` : ''}\n\nCelebrait`;
  return sendEmail({ to: email, subject: heading, html, text });
}

// ── Generation failure (error notification to sender) ────────────────
// Polished 2026-04-28 — was overly transparent ("AI provider's safety
// system"); reframed as a warmer, less technical "it happens".
export async function sendGenerationFailedEmail(
  userEmail: string,
  userName: string,
  cardId: number,
): Promise<void> {
  try {
    const greeting = userName ? `Hi ${escape(userName)},` : 'Hi there,';
    const body = `
      <p style="margin: 0 0 16px;">${greeting}</p>
      <p style="margin: 0 0 16px;">
        Something went wrong while we were making your card. It happens now and then, usually a photo we couldn't quite read.
      </p>
      <p style="margin: 0 0 16px;">
        Try again with the same photo, or a different one. That almost always fixes it. You haven't been charged.
      </p>
    `;
    const retryUrl = `${PUBLIC_ORIGIN}/studio/card/${cardId}/edit`;
    const html = chassis({
      preheader: "It happens now and then. A different photo usually fixes it.",
      bodyHtml: body,
      cta: { label: 'Try again', href: retryUrl },
    });
    const text = `${userName ? `Hi ${userName},` : 'Hi there,'}

Something went wrong while we were making your card. It happens now and then, usually a photo we couldn't quite read.

Try again with the same photo, or a different one. That almost always fixes it. You haven't been charged.

Try again: ${retryUrl}

Celebrait`;
    await sendEmail({
      to: userEmail,
      subject: "Your card didn't finish. You haven't been charged",
      html,
      text,
    });
  } catch (err) {
    console.error('[EMAIL] generation-failed notification failed:', err);
  }
}

// ── Sender: "There's a problem with your order" ──────────────────────
// Sent when the print provider reports the order failed or cancelled
// AFTER payment. Until 2026-10-06 that state was recorded silently —
// the customer had paid and would simply never receive anything
// (audit, P0). Honest, specific, and it says what happens next: we
// sort it, they don't have to chase.
export async function sendSenderOrderProblemEmail(params: {
  customerEmail: string;
  customerName: string | null;
  orderId: string;
}): Promise<boolean> {
  const { customerEmail, customerName, orderId } = params;
  const greeting = customerName ? `Hi ${escape(customerName.split(' ')[0])},` : 'Hi there,';
  const orderUrl = `${PUBLIC_ORIGIN}/order/${encodeURIComponent(orderId)}`;
  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      Our printer has told us there's a problem with your card order, so it
      hasn't gone out. We're sorry. This is rare, and it's ours to fix.
    </p>
    <p style="margin: 0 0 16px;">
      We're looking into it now. Within one working day we'll either have it
      reprinted and on its way, or refund you in full, and we'll email you
      either way. You don't need to do anything.
    </p>
    <p style="margin: 0; color: ${EMAIL_STONE}; font-size: 14px;">
      Order: <span style="font-family: monospace;">${escape(orderId)}</span>
    </p>
  `;
  const html = chassis({
    preheader: "Our printer flagged a problem. We're on it: reprint or full refund within a working day.",
    heading: "There's a problem with your order",
    bodyHtml: body,
    cta: { label: 'View your order', href: orderUrl },
  });
  const text = `${greeting}

Our printer has told us there's a problem with your card order, so it hasn't gone out. We're sorry. This is rare, and it's ours to fix.

We're looking into it now. Within one working day we'll either have it reprinted and on its way, or refund you in full, and we'll email you either way. You don't need to do anything.

Your order: ${orderUrl}
Order: ${orderId}

Celebrait`;
  return sendEmail({
    to: customerEmail,
    subject: "There's a problem with your card order. We're on it",
    html,
    text,
  });
}

// ── Recipient: "A card has arrived for you" ──────────────────────────
// Sent the moment a sender's digital order is marked paid. This is
// the recipient's FIRST contact with the Celebrait brand — warm but
// plain, not a SaaS notification. The warmest email in the set, but the
// clarity pass (2026-07-19) still trimmed the doubled-up florals.
//
// 2026-04-28 polish:
//   • From-name: "{Sender} via Celebrait" (was just "Celebrait")
//   • Reply-To: SENDER'S email (was greetings@celebrait.co.za) so a
//     reply lands with the sender, not us
export async function sendRecipientCardArrivedEmail(params: {
  recipientEmail: string;
  recipientName: string | null;
  senderName: string;
  /** Sender's own email — used as Reply-To so a reply lands with them. */
  senderEmail: string;
  occasion: string | null;
  shareUrl: string;
}): Promise<boolean> {
  const {
    recipientEmail,
    recipientName,
    senderName,
    senderEmail,
    occasion,
    shareUrl,
  } = params;

  const subject = `${escape(senderName)} sent you a card`;
  const preheader = `${senderName} made you a card. It's waiting inside.`;

  const greeting = recipientName ? `Hi ${escape(recipientName)},` : 'Hello,';
  const occasionClause = occasion ? ` for your ${escape(occasion)}` : '';

  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      <strong>${escape(senderName)}</strong> made you a card${occasionClause}. It's ready whenever you are.
    </p>
    <p style="margin: 0 0 8px; color: ${EMAIL_BODY}; font-size: 15px;">
      Take your time with it.
    </p>
  `;

  // No card shown here — this is the RECEIVER's email; the surprise is
  // theirs to open (Kevin 2026-07-11).
  const html = chassis({
    preheader,
    heading: `${senderName} sent you a card`,
    bodyHtml: body,
    cta: { label: 'Open your card', href: shareUrl },
    postCtaHtml: `
      <p style="margin: 0; color: ${EMAIL_STONE}; font-size: 12px;">
        If the button doesn't work, paste this into your browser:<br>
        <span style="word-break: break-all;">${escape(shareUrl)}</span>
      </p>
    `,
  });

  const text =
    `${recipientName ? `Hi ${recipientName},\n\n` : ''}` +
    `${senderName} made you a card${occasion ? ` for your ${occasion}` : ''}. It's ready whenever you are.\n\n` +
    `Open it here: ${shareUrl}\n\n` +
    `Take your time with it.\n\nCelebrait`;

  return sendEmail({
    to: recipientEmail,
    fromName: `${senderName} via Celebrait`,
    replyTo: senderEmail,
    subject,
    html,
    text,
  });
}

// ── Sender: "Your card is on its way" (order confirmation) ───────────
// 2026-04-28 polish: schedule-aware copy ready (the function takes
// `scheduledSendAt` even though PR3's actual scheduling UI ships later;
// today this is always null = immediate send). Adds expected-delivery
// window for the print bullet so we keep the promise the previous
// version made ("we'll email again when it ships").
export async function sendSenderOrderConfirmedEmail(params: {
  senderEmail: string;
  senderName: string;
  recipientName: string | null;
  occasion: string | null;
  includesPrint: boolean;
  includesDigital: boolean;
  /** Whether the recipient's "your card has arrived" email actually went
   *  out (true only when the sender supplied the recipient's email). When
   *  false, we must NOT tell the sender "sent to their inbox" — the link
   *  is theirs to share via the CTA below. (audit 2026-07-02) */
  digitalSentToRecipient?: boolean;
  totalAmount: number;
  currency: string;
  orderId: string;
  /** The card the order is for — the CTA links here so the sender can
   *  view the card + grab the share link. (Previously the CTA used
   *  orderId as if it were a card id → /studio/card/<uuid> → NaN →
   *  redirect home; audit 2026-07-02.) */
  cardId: number;
  /** Delivery destination — drives "on its way to YOU" (self-send) vs "to
   *  {recipient}" (direct) copy so the receipt matches what was chosen. */
  shipTo?: 'sender' | 'recipient' | null;
  /** Front + inside images — shown as the small print spread (like the other
   *  sender emails) so the receipt previews the card that's coming. */
  cardImageUrl?: string | null;
  insideImageUrl?: string | null;
  /** Null = immediate send (V1 default). Date = scheduled-delivery
   *  case (PR3). When non-null, the digital line says "will be sent
   *  on {date} at 8am" instead of "sent just now". */
  scheduledSendAt?: Date | null;
  /** Guest (rack) buyer — no account, so /studio/* is a login wall for
   *  them. The CTA goes to the public /order/:id page instead (launch
   *  audit 2026-10-06, commerce P1). */
  isGuest?: boolean;
  /** The card's private share link — printed inline for a guest digital
   *  order, since they can't reach it on the studio card page. */
  shareUrl?: string | null;
}): Promise<boolean> {
  const {
    senderEmail,
    senderName,
    recipientName,
    occasion,
    includesPrint,
    includesDigital,
    digitalSentToRecipient = false,
    totalAmount,
    currency,
    orderId,
    cardId,
    shipTo,
    cardImageUrl,
    insideImageUrl,
    scheduledSendAt,
    isGuest = false,
    shareUrl,
  } = params;

  const forWhom = recipientName ? ` to ${escape(recipientName)}` : '';
  const occasionPart = occasion ? ` (${escape(occasion)})` : '';
  // Self-send (shipTo='sender') = it's coming to YOU to hand over; otherwise
  // it's posted straight to the recipient.
  const toYou = includesPrint && shipTo === 'sender';
  // Sent the moment they PAY, before anything is printed, so a printed
  // order does not say "on its way" (launch audit 2026-11-26): that is what
  // the shipped email is for, and a customer told it's on its way on day
  // one starts chasing on day three.
  const subject = includesPrint
    ? (toYou || !recipientName
        ? `Order confirmed: your card is off to the printer`
        : `Order confirmed: ${recipientName}'s card is off to the printer`)
    : toYou
      ? `Your card's on its way to you`
      : recipientName
        ? `Your card's on its way to ${recipientName}`
        : `Your card's on its way`;

  const items: string[] = [];
  if (includesDigital) {
    if (scheduledSendAt) {
      const dateLabel = formatScheduledDate(scheduledSendAt);
      items.push(
        `<li style="margin: 0 0 6px;">Digital: we'll send it to ${escape(recipientName ?? 'them')} on <strong>${dateLabel}</strong> at 8am, and email you as soon as they open it.</li>`,
      );
    } else if (digitalSentToRecipient) {
      items.push(
        `<li style="margin: 0 0 6px;">Digital: sent to ${escape(recipientName ?? 'them')}'s inbox just now. We'll email you as soon as they open it.</li>`,
      );
    } else {
      items.push(
        `<li style="margin: 0 0 6px;">Digital: your private share link is ready on the card. Tap below to view it and share the link however you like.</li>`,
      );
    }
  }
  if (includesPrint) {
    // Market words: GB "posted …, tracked"; ZA "sent by courier", no tracking promised.
    const sent = copyFor().za ? 'sent by courier' : 'posted';
    const trk = market().tracked ? ', tracked' : '';
    const deliveryLine = toYou
      ? `${sent} <strong>to you</strong> to hand over yourself${trk}`
      : `${sent} <strong>straight to ${escape(recipientName ?? 'them')}</strong>${trk}`;
    items.push(
      `<li style="margin: 0 0 6px;">Printed: a one-off print, made to order (<strong>up to three working days</strong>), then ${deliveryLine}. Please allow at least a week from order to arrival. ${market().tracked ? "We'll email your tracking as soon as it ships." : "We'll email you as soon as it ships."}</li>`,
    );
  }

  const amount = formatMoney(totalAmount, currency);

  const preheader = digitalSentToRecipient && !scheduledSendAt
    ? "We've just emailed it to them. We'll let you know when they open it."
    : `Order #${orderId}.`;
  const guestShare = isGuest && includesDigital && shareUrl ? shareUrl : null;

  const body = `
    <p style="margin: 0 0 16px;">Hi ${escape(senderName)},</p>
    <p style="margin: 0 0 16px;">
      Your order${forWhom ? ` for the card${forWhom}` : ''}${occasionPart} is confirmed.
    </p>
    <p style="margin: 0 0 8px; font-weight: 600;">What's included:</p>
    <ul style="padding-left: 20px; color: ${EMAIL_BODY}; margin: 0 0 24px;">
      ${items.join('\n')}
    </ul>
    <p style="margin: 0 0 4px;">
      Total: <strong>${amount}</strong>
    </p>
    <p style="margin: 0; color: ${EMAIL_STONE}; font-size: 14px;">
      Order: <span style="font-family: monospace;">${escape(orderId)}</span>
    </p>
    ${guestShare ? `<p style="margin: 12px 0 0; color: ${EMAIL_STONE}; font-size: 14px; word-break: break-all;">Share link: <a href="${escape(guestShare)}" style="color: ${EMAIL_BRAND};">${escape(guestShare)}</a></p>` : ''}
  `;

  const ctaHref = isGuest
    ? `${PUBLIC_ORIGIN}/order/${encodeURIComponent(orderId)}`
    : includesDigital
      ? `${PUBLIC_ORIGIN}/studio/card/${cardId}`
      : `${PUBLIC_ORIGIN}/studio/orders`;
  const ctaLabel = includesDigital && !isGuest ? 'View your card & share link' : 'View your order';
  const html = chassis({
    preheader,
    heroHtml: printSpreadHero(cardImageUrl, insideImageUrl) || undefined,
    bodyHtml: body,
    cta: { label: ctaLabel, href: ctaHref },
  });

  const textItems: string[] = [];
  if (includesDigital) {
    if (scheduledSendAt) {
      textItems.push(`- Digital: we'll send it to ${recipientName ?? 'them'} on ${formatScheduledDate(scheduledSendAt)} at 8am, and email you as soon as they open it.`);
    } else if (digitalSentToRecipient) {
      textItems.push(`- Digital: sent to ${recipientName ?? 'them'}'s inbox just now. We'll email you as soon as they open it.`);
    } else {
      textItems.push(`- Digital: your private share link is ready on the card. Open it below to view and share.`);
    }
  }
  if (includesPrint) {
    const sent = copyFor().za ? 'sent by courier' : 'posted';
    const trk = market().tracked ? ', tracked' : '';
    const dl = toYou
      ? `${sent} to you to hand over yourself${trk}`
      : `${sent} straight to ${recipientName ?? 'them'}${trk}`;
    textItems.push(`- Printed: a one-off print, made to order (up to three working days), then ${dl}. Please allow at least a week from order to arrival. ${market().tracked ? "We'll email your tracking as soon as it ships." : "We'll email you as soon as it ships."}`);
  }
  const text = `Hi ${senderName},

Your order${recipientName ? ` for the card to ${recipientName}` : ''}${occasion ? ` (${occasion})` : ''} is confirmed.

What's included:
${textItems.join('\n')}

Total: ${amount}
Order: ${orderId}
${guestShare ? `Share link: ${guestShare}\n` : ''}
${ctaLabel}: ${ctaHref}

Celebrait`;

  return sendEmail({ to: senderEmail, subject, html, text });
}

// ── Refund confirmation (sender) ─────────────────────────────────────
// Fired from the Stripe `charge.refunded` webhook once the refund is
// matched to an order. Reassurance + timing; no CTA.
export async function sendRefundEmail(params: {
  customerEmail: string;
  customerName: string | null;
  amount: number; // minor units (pence) — the amount refunded
  currency: string;
  orderId: string;
}): Promise<boolean> {
  const { customerEmail, customerName, amount, currency, orderId } = params;
  const money = formatMoney(amount, currency);
  const greeting = customerName ? `Hi ${escape(customerName.split(' ')[0])},` : 'Hi there,';
  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      We've refunded <strong>${money}</strong> to your original payment
      method. Refunds usually land within <strong>5–10 working days</strong>,
      depending on your bank.
    </p>
    <p style="margin: 0; color: ${EMAIL_STONE}; font-size: 14px;">
      Order: <span style="font-family: monospace;">${escape(orderId)}</span>
    </p>
  `;
  const html = chassis({
    preheader: `Your ${money} refund is on its way.`,
    heading: 'Your refund is on its way',
    bodyHtml: body,
  });
  const text = `${greeting}

We've refunded ${money} to your original payment method. Refunds usually land within 5–10 working days, depending on your bank.

Order: ${orderId}

Celebrait`;
  return sendEmail({
    to: customerEmail,
    subject: `Your ${money} refund is on its way`,
    html,
    text,
  });
}

// ── Sender: "They've opened it" (first-view notification) ────────────
// 2026-04-28 polish: added a soft cross-sell line + secondary CTA.
// Not pushy — just acknowledges the moment and offers a re-entry path
// for the highest-LTV user (the one who just sent a card someone opened).
export async function sendSenderCardOpenedEmail(params: {
  senderEmail: string;
  senderName: string;
  recipientName: string | null;
  cardImageUrl?: string | null;
  insideImageUrl?: string | null;
}): Promise<boolean> {
  const { senderEmail, senderName, recipientName, cardImageUrl, insideImageUrl } = params;

  const who = recipientName ? escape(recipientName) : 'They';
  const subject = recipientName
    ? `${recipientName} just opened your card`
    : `They just opened your card`;
  const heading = recipientName ? `${recipientName} opened your card` : 'They opened your card';

  const body = `
    <p style="margin: 0 0 16px;">Hi ${escape(senderName)},</p>
    <p style="margin: 0 0 16px;">
      ${who} just opened the card you made${recipientName ? ' for them' : ''}.
    </p>
    <p style="margin: 0 0 24px; color: ${EMAIL_BODY}; font-size: 15px;">
      Hope they loved it.
    </p>
    <p style="margin: 0 0 8px; color: ${EMAIL_STONE}; font-size: 14px;">
      Someone else coming up? Your cards stay in your gallery. Copy one to get a head start.
    </p>
  `;

  const html = chassis({
    preheader: 'Hope they loved it.',
    heading,
    heroHtml: printSpreadHero(cardImageUrl, insideImageUrl) || undefined,
    bodyHtml: body,
    cta: { label: 'Make another', href: `${PUBLIC_ORIGIN}/studio` },
  });

  const text = `Hi ${senderName},

${recipientName ?? 'They'} just opened the card you made${recipientName ? ' for them' : ''}.

Hope they loved it.

Someone else coming up? Your cards stay in your gallery. Copy one to get a head start.

Make another: ${PUBLIC_ORIGIN}/studio

Celebrait`;

  return sendEmail({ to: senderEmail, subject, html, text });
}

// ── Sender: "Your printed card just shipped" ─────────────────────────
// NEW 2026-04-28. Fired from the printer/courier webhook (Prodigi) —
// or the manual admin endpoint until that webhook is wired. Closes
// the loop the order-confirmed email opens ("tracking lands in your
// inbox the moment it ships").
export async function sendSenderPrintShippedEmail(params: {
  senderEmail: string;
  senderName: string;
  recipientName: string | null;
  trackingNumber: string;
  trackingUrl: string;
  courier: string;
  /** Free-form ETA window, e.g. "Tue–Thu" or "by Friday". */
  etaWindow: string;
  cardImageUrl?: string | null;
  insideImageUrl?: string | null;
}): Promise<boolean> {
  const {
    senderEmail,
    senderName,
    recipientName,
    trackingNumber,
    trackingUrl,
    courier,
    etaWindow,
    cardImageUrl,
    insideImageUrl,
  } = params;

  const who = recipientName ? `${escape(recipientName)}'s` : 'Your';
  const subject = recipientName
    ? `${recipientName}'s card is in the post`
    : `Your printed card is in the post`;
  const heading = recipientName
    ? `${recipientName}'s card is in the post`
    : 'Your card is in the post';

  // A real tracking number, or nothing: this used to print "Tracking ref:
  // Pending" under a "Track delivery" button (launch audit 2026-11-26).
  const hasTracking = Boolean(trackingNumber) && !/^pending$/i.test(String(trackingNumber).trim());
  const body = `
    <p style="margin: 0 0 16px;">Hi ${escape(senderName)},</p>
    <p style="margin: 0 0 16px;">
      ${who} card has been printed and posted. It's with <strong>${escape(courier)}</strong> now and usually takes <strong>${escape(etaWindow)}</strong>.
    </p>
  `;

  const html = chassis({
    preheader: `${courier} · usually ${etaWindow}`,
    heading,
    heroHtml: printSpreadHero(cardImageUrl, insideImageUrl) || undefined,
    bodyHtml: body,
    cta: { label: hasTracking ? 'Track delivery' : 'See your order', href: trackingUrl },
    postCtaHtml: hasTracking ? `
      <p style="margin: 0; color: ${EMAIL_STONE}; font-size: 13px;">
        Tracking ref: <span style="font-family: monospace;">${escape(trackingNumber)}</span>
      </p>
    ` : undefined,
  });

  const text = `Hi ${senderName},

${recipientName ? `${recipientName}'s` : 'Your'} card has been printed and posted. It's with ${courier} now and usually takes ${etaWindow}.

${hasTracking ? 'Track delivery' : 'See your order'}: ${trackingUrl}${hasTracking ? `\nTracking ref: ${trackingNumber}` : ''}

Celebrait`;

  return sendEmail({ to: senderEmail, subject, html, text });
}

// ── Sender: "Your printed card was delivered" ────────────────────────
// NEW 2026-04-28. The emotional beat email — courier usually emails
// delivery confirmation themselves, but we send our own to own the
// brand moment. Intentionally short. No CTA by default; soft cross-sell
// optional via secondary link, mirroring sendSenderCardOpenedEmail.
export async function sendSenderPrintDeliveredEmail(params: {
  senderEmail: string;
  senderName: string;
  recipientName: string | null;
  cardImageUrl?: string | null;
  insideImageUrl?: string | null;
  /** Guest buyer — /studio is a login wall, so "Make another" goes to
   *  the front door instead. */
  isGuest?: boolean;
}): Promise<boolean> {
  const { senderEmail, senderName, recipientName, cardImageUrl, insideImageUrl, isGuest = false } = params;
  const makeAnotherHref = isGuest ? `${PUBLIC_ORIGIN}/` : `${PUBLIC_ORIGIN}/studio`;

  const who = recipientName ? escape(recipientName) : 'Your recipient';
  const subject = recipientName
    ? `${recipientName}'s card just arrived`
    : `Your printed card just arrived`;
  const heading = recipientName ? `${recipientName}'s card arrived` : 'Your card arrived';

  const body = `
    <p style="margin: 0 0 16px;">Hi ${escape(senderName)},</p>
    <p style="margin: 0 0 16px;">
      ${who}${recipientName ? "'s" : ''} card was delivered today.
    </p>
    <p style="margin: 0 0 24px; color: ${EMAIL_BODY}; font-size: 15px;">
      The best part is when they open it.
    </p>
    <p style="margin: 0; color: ${EMAIL_STONE}; font-size: 14px;">
      Someone else coming up? Your cards stay in your gallery. Copy one to get a head start.
    </p>
  `;

  const html = chassis({
    preheader: 'The best part is when they open it.',
    heading,
    heroHtml: printSpreadHero(cardImageUrl, insideImageUrl) || undefined,
    bodyHtml: body,
    cta: { label: 'Make another', href: makeAnotherHref },
  });

  const text = `Hi ${senderName},

${recipientName ? `${recipientName}'s` : 'Your recipient'} card was delivered today.

The best part is when they open it.

Someone else coming up? Your cards stay in your gallery. Copy one to get a head start.

Make another: ${makeAnotherHref}

Celebrait`;

  return sendEmail({ to: senderEmail, subject, html, text });
}

// ── Drop-off recovery (sender) — card finished, never bought ─────────
// Comms PR2 (2026-04-30). Fires once per card, ~24h after generation
// completes if the sender hasn't placed a paid order. Industry recovery
// rate for "you forgot something" emails is 5-10% — small but real
// revenue lever, especially in a category where the moment can pass
// (you generated for Mum's birthday, then it slipped your mind).
//
// Tone: gentle. Never "you abandoned your cart" e-commerce-y. The card
// IS theirs already — we're just nudging them back to it.

export async function sendDropOffRecoveryEmail(params: {
  senderEmail: string;
  senderName: string | null;
  recipientName: string | null;
  occasion: string | null;
  cardId: number;
}): Promise<boolean> {
  const { senderEmail, senderName, recipientName, occasion, cardId } = params;

  const subject = recipientName
    ? `${recipientName}'s card is still waiting`
    : `Your card is still waiting`;

  const greeting = senderName ? `Hi ${escape(senderName)},` : 'Hi there,';
  const recipientClause = recipientName
    ? `${escape(recipientName)}'s ${escape(occasion ?? '')} card`.replace(/\s+/g, ' ').trim()
    : 'Your card';

  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      ${recipientClause} is still in your gallery. We didn't want you to forget about it.
    </p>
    <p style="margin: 0 0 16px;">
      Have another look. Send it as it is, or change something first.
    </p>
    <p style="margin: 0; color: ${EMAIL_BODY}; font-size: 15px;">
      No rush. It stays in your gallery.
    </p>
  `;

  const cardUrl = `${PUBLIC_ORIGIN}/studio/card/${cardId}`;
  const html = chassis({
    preheader: 'Ready when you are. No rush.',
    bodyHtml: body,
    cta: { label: 'View your card', href: cardUrl },
    footerNote: optOutFooter(),
  });

  const text =
    `${senderName ? `Hi ${senderName},\n\n` : ''}` +
    `${recipientClause} is still in your gallery. We didn't want you to forget about it.\n\n` +
    `Have another look: ${cardUrl}\n\n` +
    `No rush. It stays in your gallery.\n\nCelebrait`;

  return sendEmail({ to: senderEmail, subject, html, text, marketing: true });
}

// ── Drop-off tweak (sender) — Day 4, iteration framing ──────────────
// Second touch in the 3-email drop-off cadence (added 2026-05-10).
// Different audience than the Day 1 dropoff: people who DID see the
// card and weren't quite sure about it — wrong vibe, slightly off
// likeness, want a different style. The Day 1 email assumes "you
// forgot" — this one assumes "you weren't sure." Different framing,
// different copy, different CTA.
//
// Tone: invites engagement, doesn't push the buy. The whole point is
// to lower the threshold for users who'd iterate but feel locked in.
// Explicitly mentions photo / scene / style swaps as concrete options.

export async function sendDropOffTweakEmail(params: {
  senderEmail: string;
  senderName: string | null;
  recipientName: string | null;
  occasion: string | null;
  cardId: number;
}): Promise<boolean> {
  const { senderEmail, senderName, recipientName, occasion, cardId } = params;

  const subject = recipientName
    ? `Want to change ${recipientName}'s card?`
    : `Want to change your card?`;

  const greeting = senderName ? `Hi ${escape(senderName)},` : 'Hi there,';
  const recipientClause = recipientName
    ? `${escape(recipientName)}'s ${escape(occasion ?? '')} card`.replace(/\s+/g, ' ').trim()
    : 'Your card';

  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      Just checking in. If ${recipientClause} isn't quite right, you can
      change it without losing the version we made.
    </p>
    <p style="margin: 0 0 16px;">
      Try a different scene, swap the photo, or pick a new style. Each
      change makes a new version, and your originals stay in your gallery.
    </p>
    <p style="margin: 0; color: ${EMAIL_BODY}; font-size: 15px;">
      Or if it's already right, it's ready to send.
    </p>
  `;

  const cardUrl = `${PUBLIC_ORIGIN}/studio/card/${cardId}`;
  const html = chassis({
    preheader: "Change the scene, swap the photo, or try a new style.",
    bodyHtml: body,
    cta: { label: 'Change your card', href: cardUrl },
    footerNote: optOutFooter(),
  });

  const text =
    `${senderName ? `Hi ${senderName},\n\n` : ''}` +
    `Just checking in. If ${recipientClause} isn't quite right, you can change it without losing the version we made.\n\n` +
    `Try a different scene, swap the photo, or pick a new style. Each change makes a new version, and your originals stay in your gallery.\n\n` +
    `Change it: ${cardUrl}\n\n` +
    `Or if it's already right, it's ready to send.\n\nCelebrait`;

  return sendEmail({ to: senderEmail, subject, html, text, marketing: true });
}

// ── Drop-off last call (sender) — Day 10, soft urgency ──────────────
// Third and final touch in the drop-off cadence (added 2026-05-10).
// Polite stop signal — for both the user (we'll stop emailing about
// this card) AND for our own ToS/sender-rep hygiene. The card stays
// in their gallery; we just stop pushing.
//
// Tone: low-pressure, terminal. "After this we'll stop emailing about
// it" is the explicit promise — both a signal and a self-imposed
// constraint. Better the user knows we're not going to chase forever.

export async function sendDropOffLastCallEmail(params: {
  senderEmail: string;
  senderName: string | null;
  recipientName: string | null;
  occasion: string | null;
  cardId: number;
}): Promise<boolean> {
  const { senderEmail, senderName, recipientName, occasion, cardId } = params;

  const subject = recipientName
    ? `Last note about ${recipientName}'s card`
    : `Last note about your card`;

  const greeting = senderName ? `Hi ${escape(senderName)},` : 'Hi there,';
  const recipientClause = recipientName
    ? `${escape(recipientName)}'s ${escape(occasion ?? '')} card`.replace(/\s+/g, ' ').trim()
    : 'Your card';

  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      ${recipientClause} is still in your gallery, ready when you are.
    </p>
    <p style="margin: 0 0 16px;">
      This is the last we'll email you about this one. We don't want to
      keep nudging if it's not the right time. You can always come back
      to it from your gallery, no email needed.
    </p>
    <p style="margin: 0; color: ${EMAIL_BODY}; font-size: 15px;">
      Send it, change it, or leave it for later. Up to you.
    </p>
  `;

  const cardUrl = `${PUBLIC_ORIGIN}/studio/card/${cardId}`;
  const html = chassis({
    preheader: "We'll stop emailing about this card after today.",
    bodyHtml: body,
    cta: { label: 'View your card', href: cardUrl },
    footerNote: optOutFooter(),
  });

  const text =
    `${senderName ? `Hi ${senderName},\n\n` : ''}` +
    `${recipientClause} is still in your gallery, ready when you are.\n\n` +
    `This is the last we'll email you about this one. We don't want to keep nudging if it's not the right time. You can always come back to it from your gallery, no email needed.\n\n` +
    `View your card: ${cardUrl}\n\n` +
    `Send it, change it, or leave it for later. Up to you.\n\nCelebrait`;

  return sendEmail({ to: senderEmail, subject, html, text, marketing: true });
}

// ── Reminder (sender) — occasion is approaching ──────────────────────
// Three-tier cadence (Reminders V1, 2026-04-29):
//   T-21 (warm prompt) — "in 3 weeks. Want to get started?"
//   T-7  (nudge)       — "one week to go. Time to start."
//   T-3  (digital pivot) — "cutting it fine for print. Send digital
//                          today and they'll have it on the day."
//
// Smart-skip happens upstream in the cron — this function just renders
// the right copy for the requested tier. Subject lines name the
// recipient + occasion; pre-headers give the time horizon.
//
// CTA deep-links to the new-card maker with recipient + occasion
// pre-filled where possible (server passes these as query params on
// the URL). If the user has the recipient saved with a portrait /
// other context, that all loads in via the address-book typeahead.

/** The ladder (Aidan 2026-09-09: one postage option, "order a week
 *  ahead", so the reminders have to cater for it): three weeks out, ten
 *  days out (the comfortable window), and a week out — the last safe day
 *  to order. T-3 retired: three days out there's nothing honest left to
 *  say about print. Old 't_3' rows stay in reminder_log. */
export type ReminderTier = 't_21' | 't_10' | 't_7';

/** The draft nudge — the card is MADE, it just hasn't been posted.
 *  Fires once (reminder_log tier 'draft_t10') when a completed, unpaid
 *  card's occasion is 1-10 days out. Carina's case (2026-08-07): made
 *  the card months early, deferred the purchase, and the ladder's
 *  make-a-card reminders were either suppressed or off-message. This is
 *  the email that converts the warmest lead we have: intent proven,
 *  work done, money not yet taken. */
export async function sendDraftNudgeEmail(params: {
  senderEmail: string;
  senderName: string | null;
  recipientName: string;
  occasion: string;
  daysUntil: number;
  /** Deep link to the card's give/checkout flow. Absolute. */
  giveUrl: string;
  frontImageUrl?: string | null;
  insideImageUrl?: string | null;
}): Promise<boolean> {
  const { senderEmail, senderName, recipientName, occasion, daysUntil, giveUrl } = params;
  const greeting = senderName ? `Hi ${escape(senderName)},` : 'Hi there,';
  const who = escape(recipientName);
  const occ = escape(occasion === 'other' ? 'big day' : occasion.replace(/_/g, ' '));

  // Honest about the post: printed to order by a partner printer, then
  // Royal Mail 24 — a week is the safe lead. Under that we say so and
  // point at the free digital link rather than promise a miracle.
  const timing =
    daysUntil <= 6
      ? `is ${daysUntil} ${daysUntil === 1 ? 'day' : 'days'} away, which is tight for the post (we advise a week), so order today and send the free digital link on the day as a backup`
      : `is ${daysUntil} days away. Order today and it should arrive in time`;

  const frontAbs = absoluteEmailImage(params.frontImageUrl);
  const insideAbs = absoluteEmailImage(params.insideImageUrl);
  const heroImages = [
    frontAbs
      ? { src: frontAbs, alt: `The front of ${recipientName}'s card`, caption: 'Front' }
      : null,
    insideAbs
      ? { src: insideAbs, alt: 'The inside of the card', caption: 'Inside' }
      : null,
  ].filter(Boolean) as Array<{ src: string; alt: string; caption?: string }>;

  const body = `
    <p style="margin: 0 0 16px;">${greeting}</p>
    <p style="margin: 0 0 16px;">
      ${who}'s ${occ} ${timing}. The card you made is ready and waiting in
      your Drafts. Every card is ${printedThenSent(true)}.
    </p>
    <p style="margin: 0 0 8px;">
      One tap below and it's on its way.
    </p>
  `;

  return sendEmail({
    to: senderEmail,
    subject: `${recipientName}'s card is ready. Time to post it`,
    text: `${recipientName}'s ${occasion} ${timing}. The card you made is waiting in your Drafts: ${giveUrl}`,
    html: chassis({
      preheader: `${recipientName}'s ${occ} is coming up. The card you made is ready to post.`,
      heading: 'You already made the hard part.',
      bodyHtml: body,
      heroImages,
      cta: { label: 'Post it now', href: giveUrl },
      footerNote:
        'You asked us to nudge you in good time when you saved this card for later.',
    }),
  });
}

export async function sendReminderEmail(params: {
  senderEmail: string;
  senderName: string | null;
  recipientName: string;
  occasion: string;
  /** Days until the occasion. Fed into the copy explicitly. */
  daysUntil: number;
  tier: ReminderTier;
  /** Deep link to start the card. Should pre-fill recipient + occasion
   *  via query string. Generated upstream by the cron. */
  startCardUrl: string;
  /** Front image of the most recent card this user sent to this
   *  recipient, if any. Rendered above the body as *"last time you
   *  sent this"* — the retention-paradox fix from
   *  next_address_book_reminders_retention.md. Without this, the email
   *  trains users to remember the date (they go wherever's cheapest);
   *  with it, the email anchors the act to Celebrait specifically.
   *  May be an absolute URL or a `/images/...` path (we absolutise). */
  lastCardImageUrl?: string | null;
  /** Inside of that last card — so the memory shows the same small print
   *  spread as every other card email (Kevin 2026-07-11). */
  lastInsideImageUrl?: string | null;
}): Promise<boolean> {
  const {
    senderEmail,
    senderName,
    recipientName,
    occasion,
    daysUntil,
    tier,
    startCardUrl,
    lastCardImageUrl,
    lastInsideImageUrl,
  } = params;

  const greeting = senderName ? `Hi ${escape(senderName)},` : 'Hi there,';
  const occasionLabel = humaniseOccasion(occasion);

  // The memory block — the small print-ready spread of the LAST card they
  // sent this person, framed "last time you sent this" (the retention hook
  // from next_address_book_reminders_retention.md). Same spread as every
  // other card email, kept in the body so the framing sits with it.
  const memorySpread = printSpreadHero(lastCardImageUrl, lastInsideImageUrl);
  const memoryBlock = memorySpread
    ? `
      <p style="margin: 0 0 14px; color: ${EMAIL_STONE}; font-size: 14px;">
        Last time you sent ${escape(recipientName)} this:
      </p>
      <div style="margin: 0 0 24px;">
        ${memorySpread}
      </div>
    `
    : '';

  // Tier-specific copy. Subject + pre-header + body each adapt.
  let subject: string;
  let preheader: string;
  let body: string;
  let ctaLabel: string;

  // When we have last-card art, the body opens with the memory block
  // and uses *"make this year's"* framing — anchors the act to the
  // previous Celebrait card the user made. Without art, copy stays
  // generic. Memory block is rendered first so the image is the first
  // thing visible after the greeting.
  const hasMemory = !!memorySpread;

  if (tier === 't_21') {
    subject = `${recipientName}'s ${occasionLabel} is in 3 weeks`;
    preheader = hasMemory
      ? `Time to make this year's.`
      : `Plenty of time to make them something special.`;
    body = `
      <p style="margin: 0 0 16px;">${greeting}</p>
      ${memoryBlock}
      <p style="margin: 0 0 16px;">
        ${escape(recipientName)}'s ${escape(occasionLabel)} is in <strong>3 weeks</strong>.${hasMemory ? ` Plenty of time to make this year's.` : ` Plenty of time to make them something special.`}
      </p>
      <p style="margin: 0 0 8px; color: ${EMAIL_BODY};">
        Start now and you've time to change the scene, the message, anything you like. Cards are printed to order by our partner printer, then posted, so we always advise ordering a week ahead.
      </p>
    `;
    ctaLabel = hasMemory
      ? `Make this year's card`
      : `Start ${recipientName}'s card`;
  } else if (tier === 't_10') {
    // The comfortable window: order this week and it's there with days
    // to spare.
    subject = `Ten days to ${recipientName}'s ${occasionLabel}`;
    preheader = `Order this week and it's there in good time.`;
    body = `
      <p style="margin: 0 0 16px;">${greeting}</p>
      ${memoryBlock}
      <p style="margin: 0 0 16px;">
        ${escape(recipientName)}'s ${escape(occasionLabel)} is <strong>ten days away</strong>.${hasMemory ? ` Time to make this year's.` : ''} It takes about five minutes to make. Order this week and it'll be there with days to spare.
      </p>
      <p style="margin: 0 0 8px; color: ${EMAIL_BODY};">
        Honest bit: our cards are ${printedThenSent()}. That's why we advise a week. Ten days is comfortable.
      </p>
    `;
    ctaLabel = hasMemory
      ? `Make this year's card`
      : `Start ${recipientName}'s card`;
  } else {
    // t_7 — the last safe day to order. Say it plainly, and say what the
    // fallback is (the free digital link), without promising the post.
    subject = `Last safe day to order ${recipientName}'s ${occasionLabel} card`;
    preheader = `A week out is the line. Order today and it arrives in time.`;
    body = `
      <p style="margin: 0 0 16px;">${greeting}</p>
      ${memoryBlock}
      <p style="margin: 0 0 16px;">
        ${escape(recipientName)}'s ${escape(occasionLabel)} is <strong>a week away</strong>, so today is the last safe day to order.${hasMemory ? ` Time to make this year's.` : ''} Order now and it arrives in good time.
      </p>
      <p style="margin: 0 0 8px; color: ${EMAIL_BODY};">
        Our cards are ${printedThenSent()}, which is why a week is the line. Leave it later and the ${copyFor().za ? 'courier' : 'post'} may miss the day. Every card comes with a free digital link that lands instantly, though, so there's always something to send.
      </p>
    `;
    ctaLabel = hasMemory
      ? `Make this year's card`
      : `Start ${recipientName}'s card`;
  }

  const html = chassis({
    preheader,
    bodyHtml: body,
    cta: { label: ctaLabel, href: startCardUrl },
    footerNote: optOutFooter(),
  });

  const text =
    `${senderName ? `Hi ${senderName},\n\n` : ''}` +
    (tier === 't_21'
      ? `${recipientName}'s ${occasionLabel} is in 3 weeks. Plenty of time to make them something special. We advise ordering a week ahead.`
      : tier === 't_10'
        ? `${recipientName}'s ${occasionLabel} is ten days away. Order this week and it'll be there with days to spare.`
        : `${recipientName}'s ${occasionLabel} is a week away, so today is the last safe day to order. Our cards are ${printedThenSent()}. Every card comes with a free digital link that lands instantly.`) +
    `\n\nStart here: ${startCardUrl}\n\nCelebrait`;

  return sendEmail({ to: senderEmail, subject, html, text, marketing: true });
}

/** Convert an occasion key (e.g. "birthday", "valentines") into the
 *  human label used in subjects + body. Mirrors the OCCASION_OPTIONS
 *  list in studio-address-book-form.tsx; kept in sync manually. */
function humaniseOccasion(occasion: string): string {
  const lower = occasion.toLowerCase().trim();
  switch (lower) {
    case 'birthday':
      return 'birthday';
    case 'anniversary':
      return 'anniversary';
    case 'wedding':
      return 'wedding';
    case 'engagement':
      return 'engagement';
    case 'baby':
      return 'new baby';
    case 'graduation':
      return 'graduation';
    case 'christmas':
      return 'Christmas';
    case 'valentines':
      return "Valentine's Day";
    case 'mothers_day':
      return "Mother's Day";
    case 'fathers_day':
      return "Father's Day";
    case 'thankyou':
      return 'thank you';
    case 'sympathy':
      return 'sympathy';
    default:
      // Custom / unknown — pass through with first letter lowered so
      // it slots into "their X" naturally
      return lower;
  }
}

// ── Helpers ──────────────────────────────────────────────────────────
function escape(s: string | null | undefined): string {
  if (!s) return '';
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** An order's money in ITS currency (an order row carries its own
 *  `currency`, so a GBP order still reads £ after the market flips).
 *  GBP and ZAR go through shared/market's formatMoney, the one the site
 *  uses; anything else keeps the old symbol-prefix fallback. */
function formatMoney(minor: number, currency: string): string {
  const c = (currency || market().currency).toUpperCase();
  if (c === 'GBP' || c === 'ZAR') return formatMarketMoney(minor, c);
  const major = (minor / 100).toFixed(2);
  const symbol = c === 'EUR' ? '€' : c === 'USD' ? '$' : '';
  return `${symbol}${major}`;
}

/** Money for HTML email bodies in the ACTIVE market: "&pound;5.99" in
 *  GB (as the templates always wrote it), "R129" in ZA. */
function moneyHtml(minor: number): string {
  return formatMarketMoney(minor).replace('£', '&pound;');
}

/** Format a scheduled-delivery date for the order-confirmed email's
 *  digital line, in the market's locale ("15 May 2026"). */
function formatScheduledDate(d: Date): string {
  return d.toLocaleDateString(market().locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}
