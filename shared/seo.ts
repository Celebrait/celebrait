// shared/seo.ts
//
// SINGLE SOURCE OF TRUTH for per-page SEO metadata. Consumed by:
//   • server/seo-inject.ts — rewrites <title>/description/canonical/OG
//     into the served HTML per request path, so crawlers get correct
//     metadata WITHOUT executing JS (fixes the everything-canonicals-
//     to-homepage bug that told Google /pricing was a duplicate of "/")
//   • client/src/lib/use-seo.ts — keeps the tab title + meta in sync on
//     SPA navigations
//   • the blog pages — BLOG_POSTS drives the index, the posts, and
//     their BlogPosting JSON-LD
//
// Keyword strategy (2026-07-29): long-tail intent phrases a NEW domain
// can actually win — "turn a photo into a greeting card", "personalised
// card from a photo", "AI greeting cards UK" — not the head terms
// Moonpig owns. Emotion in on-page copy, search phrasing in the meta
// layer. Titles ≤ ~60 chars (Google truncation), descriptions ≤ ~155.

import { cardPrice, shippingPrice } from './pricing';
import { publicOrigin, formatMoney } from './market';
import { copyFor, shipPhrase } from './market-copy';

/** The market's public origin (shared/market.ts), fixed at load: the
 *  market is known before any module runs, on either side. */
export const SITE_ORIGIN = publicOrigin();

// "posted Royal Mail 24" in GB, the words every page and the checkout use
// (it said "first class" here only, a different service: launch audit
// 2026-11-26); "sent by courier" in ZA.
const postedHow = () => (copyFor().za ? shipPhrase(undefined, false) : 'posted Royal Mail 24');

// The "from" price follows the rack switch (Aidan 2026-10-09: the rack is
// parked until there is stock): £4.99 while stock cards sell, else the
// made-for-them price. Both the server injector and the client hook pass
// the live flag, so the tab title and the crawler agree.
// Market-aware (shared/pricing + formatMoney): £5.99 in GB, R129 in ZA.
// With the three-card route parked too (the maker switch, 2026-10-29)
// the cheapest card on sale is the photo card.
// CHEAPEST DOOR ON SALE, worked out rather than assumed (2026-12-03): the
// old ladder (rack < maker < photo) broke when the Christmas photo price
// (£4.99) undercut the three-card route (£6.99), and Google was told
// "from £6.99" on /photo and /pricing while we charged £4.99.
const fromGBP = (rackEnabled: boolean, makerEnabled = true) =>
  formatMoney(Math.min(
    ...(rackEnabled ? [cardPrice('rack')] : []),
    ...(makerEnabled ? [cardPrice('maker')] : []),
    cardPrice('photo'),
  ));

export type PageSeo = {
  /** Route path, no trailing slash (except '/'). */
  path: string;
  title: string;
  description: string;
  /** OG type override — 'article' for blog posts, default 'website'. */
  ogType?: 'website' | 'article';
  /** Canonical path when it isn't `path` (a duplicate page). */
  canonical?: string;
};

/** The photo landing's metadata. Shared by /photo and, while the
 *  three-card route is parked, by `/` (which then renders that page). */
const photoLanding = (rackEnabled: boolean, makerEnabled: boolean) => ({
  title: 'Personalised Greetings Cards: Put Them In The Picture | Celebrait',
  description:
    `Turn a photo into a personalised greetings card. They become the artwork, in any scene you can describe, printed on 280gsm card and posted ${copyFor().anywhere} from ${fromGBP(rackEnabled, makerEnabled)}.`,
});

// THE MAKER SWITCH (2026-10-29): while the three-card route is parked,
// `/` renders the photo landing page, so it carries that page's metadata
// and stays its own canonical (the homepage is the strongest URL, and
// QR codes and ads land there). /photo is then the same page twice, so
// it canonicalises to `/` until the route reopens.
const pageSeo = (rackEnabled: boolean, makerEnabled: boolean): PageSeo[] => [
  makerEnabled
    ? {
        path: '/',
        title: 'Personalised Greetings Cards, Made For One Person | Celebrait',
        description:
          `Two ways to make a card that’s all about them: turn a photo into the artwork, or tell us one thing they love and pick from three originals. Printed on 280gsm card and posted ${copyFor().anywhere} from ${fromGBP(rackEnabled)}.`,
      }
    : { path: '/', ...photoLanding(rackEnabled, makerEnabled) },
  {
    path: '/photo/make',
    title: 'Make a card from a photo | Celebrait',
    description:
      'Upload one clear photo, set the scene, and we draw them into it. Free to start. Sign up when you’re ready to generate.',
  },
  { path: '/photo', ...photoLanding(rackEnabled, makerEnabled), ...(makerEnabled ? {} : { canonical: '/' }) },
  {
    path: '/create',
    title: 'Why Settle For A Card That’s Anything But All About Them? | Celebrait',
    description:
      `Tell us who the card is for and we write and illustrate three originals to choose from, about five minutes start to finish. Printed on 280gsm card and ${postedHow()} from ${formatMoney(cardPrice(rackEnabled ? 'rack' : 'maker'))}.`,
  },
  {
    path: '/make',
    title: 'Making their card… | Celebrait',
    description: `Three original cards, written and illustrated for one person. Pick your favourite, add your words, printed and ${postedHow()}.`,
  },
  {
    path: '/pricing',
    title: `Pricing: Personalised Greetings Cards from ${fromGBP(rackEnabled, makerEnabled)} | Celebrait`,
    description:
      `No subscriptions: printed cards from ${fromGBP(rackEnabled, makerEnabled)} plus ${formatMoney(shippingPrice())} postage: ${rackEnabled ? `${formatMoney(cardPrice('rack'))} off the shelf, ` : ''}${makerEnabled ? `${formatMoney(cardPrice('maker'))} made for them, ` : ''}${formatMoney(cardPrice('photo'))} from your photo. Free to design, free digital version included. One-off prints: allow at least a week from order to arrival.`,
  },
  {
    path: '/contact',
    title: 'Contact Us | Celebrait',
    description:
      `Questions about your personalised card, an order, or anything else? Get in touch with the Celebrait team. We're a small ${copyFor().za ? 'South African' : 'UK'} business and a real human replies.`,
  },
  {
    path: '/privacy-policy',
    title: 'Privacy Policy | Celebrait',
    description:
      'How Celebrait handles your data and photos: used only for your cards, never sold, never used to train models. Read the full privacy policy.',
  },
  {
    path: '/terms-of-service',
    title: 'Terms of Service | Celebrait',
    description:
      `The terms for using Celebrait to create, print and post personalised greetings cards in ${copyFor().country}.`,
  },
  {
    path: '/gallery',
    title: 'Gallery: Real Personalised Photo Cards, Fronts & Insides | Celebrait',
    description:
      'Every card here started as one photo. Browse real personalised cards, fronts and insides, from a Wembley birthday reveal to Nana’s 80th by the Danube.',
  },
  {
    path: '/beta',
    title: 'Beta Test Celebrait: Make a Card, Tell Us What You Think',
    description: 'Celebrait is in beta. Make a personalised card from one photo, or from a few questions, for free. Nothing is charged. Then tell us honestly what you thought.',
  },
  {
    path: '/beta/feedback',
    title: 'Beta Feedback | Celebrait',
    description: 'Two minutes of honest feedback on the card you made during the Celebrait beta.',
  },
  {
    path: '/stories',
    title: 'Photo Cards, Start to Finish | Celebrait',
    description:
      'How a personalised card gets made, start to finish: the selfie each one began as, the words we typed, and the printed card. See what one photo becomes.',
  },
  {
    path: '/blog',
    title: 'The Celebrait Blog: Card Ideas & Guides | Celebrait',
    description:
      'Ideas, guides and honest answers about personalised photo cards: how to turn a photo into a greeting card, AI card questions, and inspiration for every occasion.',
  },
];

export type BlogPostMeta = {
  slug: string;
  title: string;
  /** The on-page H1 (usually punchier than the SEO title). */
  heading: string;
  description: string;
  /** ISO date. */
  published: string;
  readMinutes: number;
};

/** The stories (/stories/:slug). Mirrors the slugs in
 *  client/src/lib/gallery-stories.ts — add here when adding there. */
export const GALLERY_STORY_SEO: Array<{ slug: string; title: string; description: string }> = [
  {
    slug: 'wembley',
    title: "Adam's 8th, from Dad: a Wembley Card Made From One Selfie | Celebrait",
    description:
      "The tickets were the present, the card was the reveal. How one selfie from a Tuesday night at the football became a printed card of Dad and Adam outside Wembley, inside and out.",
  },
  {
    slug: 'nana-budapest',
    title: "Nana's 80th, from Hannah: a Budapest Card Made From One Selfie | Celebrait",
    description:
      'Eighty years old and the next adventure already booked. How one selfie from a Lake District walk became a printed card of Hannah and Nana by the Danube at sunset, two weeks before the trip.',
  },
];

export const BLOG_POSTS: BlogPostMeta[] = [
  {
    slug: 'how-to-turn-a-photo-into-a-greeting-card',
    title: `How to Turn a Photo Into a Greeting Card (${copyFor().za ? 'South Africa' : 'UK'} Guide) | Celebrait`,
    heading: 'How to turn a photo into a greeting card',
    description:
      'Turn any phone photo into a printed greeting card where they ARE the artwork, not a photo slapped on a template. Step-by-step guide, from snapshot to doormat.',
    published: '2026-07-29',
    readMinutes: 4,
  },
  {
    slug: 'ai-generated-greeting-cards',
    title: 'AI-Generated Greeting Cards: An Honest Guide | Celebrait',
    heading: 'AI-generated greeting cards: an honest guide',
    description:
      `What AI greeting cards actually are, how the good ones work, whether they feel lazy (short answer: depends who does the thinking), and what to look for in ${copyFor().country}.`,
    published: '2026-07-29',
    readMinutes: 5,
  },
  {
    slug: 'personalised-birthday-card-ideas',
    title: '9 Personalised Birthday Card Ideas They Will Keep | Celebrait',
    heading: 'Nine personalised birthday card ideas better than another pun about wine',
    description:
      'Birthday card ideas where the person is the picture: nan on the moon, dad the gladiator, best mates abseiling off Big Ben. Personalised card inspiration for people who keep things.',
    published: '2026-07-29',
    readMinutes: 4,
  },
];

/** Full lookup for the server injector: static pages + blog posts. */
/** The catalogue's SEO, generated from the URL grammar so the server
 *  injector and the client hook can never disagree (single source).
 *  /cards/birthday → "Birthday Cards"; /cards/birthday/18th →
 *  "18th Birthday Cards"; /for-mum → "Birthday Cards for Mum". */
const CATALOGUE_OCCASIONS: Record<string, string> = { birthday: 'Birthday' };
export function catalogueSeoForPath(path: string): PageSeo | null {
  const m = path.match(/^\/cards\/([a-z-]+)(?:\/([a-z0-9-]+))?$/);
  if (!m) return null;
  const occ = CATALOGUE_OCCASIONS[m[1]];
  if (!occ) return null;
  const aisle = m[2] ?? null;
  const cap = (t: string) => t.replace(/\b\w/g, (c) => c.toUpperCase());
  const title = !aisle ? `${occ} Cards`
    : /^\d/.test(aisle) ? `${aisle} ${occ} Cards`
    : aisle.startsWith('for-') ? `${occ} Cards for ${cap(aisle.slice(4).replace(/-/g, ' '))}`
    : `${cap(aisle.replace(/-/g, ' '))} ${occ} Cards`;
  return {
    path,
    title: `${title}: Personalised & Made For Them | Celebrait`,
    description: `Real ${title.toLowerCase()} to send as-is or make theirs, or tell us one thing they love and we'll make three just for them. Printed and posted in ${copyFor().country} from ${formatMoney(cardPrice('rack'))}.`,
  };
}

// ── Robots: what must never be indexed ──────────────────────────────
// Mounted and reachable, but private by design or a design reference —
// robots.txt only stops the CRAWL (a URL can still be listed from
// links); these get a real noindex (meta + X-Robots-Tag) too.
// (launch audit 2026-10-06, Phase 3)
// Search Console 2026-11-09 ("Indexed, though blocked by robots.txt"):
// a robots Disallow HIDES the noindex from Google, which then lists the
// bare URL from inbound links. So these are no longer disallowed in
// robots.txt (server/robots-sitemap.ts) — the noindex here is what keeps
// them out of results. Keep the two in step.
const NOINDEX_PATHS: RegExp[] = [
  /^\/keeper$/, // design reference, duplicate of /photo
  /^\/c\//, // share links — a private moment between two people
  /^\/card\/\d+\/view(\/|$)/, // legacy long share form
  /^\/order\//, // private by uuid
  /^\/(studio|admin|checkout)(\/|$)/, // signed-in product surfaces
  /^\/login(\/|$)/, // sign-in form
  /^\/buy\//, // checkout by card id
  /^\/(card-capture|og|research|demo|door2?)(\/|$)/, // internal tooling + asset stages
  /^\/(make|photo\/make)(\/|$)/, // the two builders: a tool, not a page to land on from search
  /^\/beta(\/|$)/, // the tester door, "closed" when the beta is off
];

// Mirror of the router (client/src/App.tsx): every prefix a real route
// serves. The server's HTML fallback 404s anything else so unknown URLs
// stop being soft-404s (200 + not-found UI). Dynamic ids are matched
// loosely — a missing card/blog post is the CLIENT's not-found, still
// 200. ADD HERE WHEN ADDING A ROUTE, or the new page 404s for crawlers.
const KNOWN_ROUTES: RegExp[] = [
  /^\/$/,
  /^\/(photo|create|keeper|card-capture|login|research|pricing|privacy-policy|terms-of-service|contact|blog|gallery|stories|beta|og|make|demo|door|door2|hero-poc)(\/|$)/,
  /^\/(studio|admin|checkout)(\/|$)/,
  /^\/card\/[^/]+(\/|$)/,
  /^\/cards\/[^/]+(\/|$)/,
  /^\/c\/[^/]+\/?$/,
  /^\/buy\/[^/]+\/?$/,
  /^\/order\/[^/]+\/?$/,
];

/** THE GALLERY SWITCH (Aidan 2026-11-12: "remove the Gallery page for
 *  now, there's not enough content" — two cards). While false: no link
 *  to /gallery anywhere, it's out of the sitemap, noindexed, and both
 *  server and client send /gallery to /stories (302, so nothing caches
 *  past the reopening). Flip to true when the wall has cards again; the
 *  page (client/src/pages/gallery.tsx) and its list are untouched. */
export const GALLERY_OPEN = false;

export function isKnownRoutePath(path: string): boolean {
  // A story or blog post that doesn't exist is a real 404 (+ noindex),
  // not a 200 with a not-found screen — the audit of 2026-11-11 found
  // /stories/anything and /blog/anything answering 200 and indexable.
  // Both lists live in this file; a new story/post must be added here
  // anyway for its title and description.
  const story = path.match(/^\/stories\/([^/]+)\/?$/);
  if (story) return GALLERY_STORY_SEO.some((g) => g.slug === story[1]);
  const post = path.match(/^\/blog\/([^/]+)\/?$/);
  if (post) return BLOG_POSTS.some((b) => b.slug === post[1]);
  return KNOWN_ROUTES.some((re) => re.test(path));
}

/** The robots directive for a path, or null when it may be indexed.
 *  Used by the server (meta + X-Robots-Tag) and the client hook.
 *  `rackEnabled` false (the default — parked) noindexes the catalogue,
 *  which the client redirects to /create meanwhile. `makerEnabled` false
 *  (the default — parked) noindexes the three-card route, which the
 *  client redirects to /photo meanwhile. */
export function robotsForPath(path: string, rackEnabled = false, makerEnabled = false): string | null {
  if (NOINDEX_PATHS.some((re) => re.test(path))) return 'noindex,nofollow';
  if (!GALLERY_OPEN && /^\/gallery\/?$/.test(path)) return 'noindex';
  if (!rackEnabled && /^\/cards?(\/|$)/.test(path)) return 'noindex'; // /cards and the /card/:id product pages
  if (!makerEnabled && /^\/(create|make)(\/|$)/.test(path)) return 'noindex';
  if (!isKnownRoutePath(path)) return 'noindex';
  return null;
}

export function seoForPath(rawPath: string, rackEnabled = false, makerEnabled = false): PageSeo | null {
  const path =
    rawPath.length > 1 && rawPath.endsWith('/') ? rawPath.slice(0, -1) : rawPath;
  const page = pageSeo(rackEnabled, makerEnabled).find((p) => p.path === path);
  if (page) return page;
  const cat = catalogueSeoForPath(path);
  if (cat) return cat;
  const g = path.match(/^\/stories\/([a-z0-9-]+)$/);
  if (g) {
    const story = GALLERY_STORY_SEO.find((s) => s.slug === g[1]);
    if (story) return { path, title: story.title, description: story.description, ogType: 'article' };
  }
  const m = path.match(/^\/blog\/([a-z0-9-]+)$/);
  if (m) {
    const post = BLOG_POSTS.find((p) => p.slug === m[1]);
    if (post) {
      return {
        path,
        title: post.title,
        description: post.description,
        ogType: 'article',
      };
    }
  }
  return null;
}
