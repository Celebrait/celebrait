// client/src/components/landing/keeper-header.tsx
//
// THE KEEPER header — a floating pill nav (memorae-style, Kevin 2026-07-05)
// with the rotating banner pinned above it. Shared by every public page.
//
// The menu (Aidan 2026-09-09/10). Two groups, each a dropdown, plus
// Pricing:
//
//   Personalised cards ▾  → Made for them (/create) · From your photo (/photo)
//   Stock cards ▾         → one entry per occasion on the rack (OCCASIONS)
//   Pricing               → /pricing
//
// Branded but quiet (Aidan 2026-09-10: "a bit more colour, a bit of
// branding, icon?" then "a lil too busy now"): every item has an icon in
// the studio's violet well and one line under it; nothing else. The
// phone sheet opens with the wordmark at its own ratio.
//
// z-index: the header sits at z-[150] so it floats over page content;
// anything that opens FROM it (dropdown, sheet) must sit higher, or it
// renders behind the very bar it came from (Aidan 2026-09-10).

import { useIsGuest } from '@/hooks/use-guest';
import { useState } from 'react';
import { Link, useLocation, useSearch } from 'wouter';
import { Cake, Camera, ChevronDown, Menu, Sparkles, TreePine, type LucideIcon } from 'lucide-react';

import { useAuth } from '@/hooks/use-auth';
import { useRackEnabled } from '@/hooks/use-rack';
import { useMakerEnabled } from '@/hooks/use-maker';
import { useBetaMinimalChrome } from '@/hooks/use-beta';
import { useAuthModal } from '@/components/auth/auth-modal';
import celebraitLogo from '@/assets/celebrait.webp';
import { TickerBanner } from '@/components/landing/ticker-banner';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { GALLERY_OPEN } from '@shared/seo';

interface MenuItem { label: string; href: string; sub: string; icon: LucideIcon }
interface MenuGroup { label: string; items: readonly MenuItem[]; matches: (path: string) => boolean }

/** The two ways to make a card — each has its own landing page. */
const PERSONALISED: readonly MenuItem[] = [
  { label: 'Made for them', href: '/create', sub: 'Tell us who. We design three, you pick one. 3–5 minutes.', icon: Sparkles },
  { label: 'From your photo', href: '/photo', sub: 'Put them in any scene imaginable. 7–10 minutes.', icon: Camera },
];

/** The rack, by occasion. One entry per occasion page that exists;
 *  extend as the catalogue grows. */
const STOCK: readonly MenuItem[] = [
  { label: 'Birthday', href: '/cards/birthday', sub: 'For mums, dads, mates and the big numbers.', icon: Cake },
  { label: 'Christmas', href: '/cards/christmas', sub: 'The ones that stay on the mantelpiece.', icon: TreePine },
];

const GROUPS: readonly MenuGroup[] = [
  { label: 'Personalised cards', items: PERSONALISED, matches: (p) => p === '/create' || p === '/photo' || p === '/keeper' },
  { label: 'Stock cards', items: STOCK, matches: (p) => p.startsWith('/cards') || p.startsWith('/card/') },
];

const navLink = 'inline-flex items-center gap-1 text-[13px] font-medium text-keeper-meta transition-colors hover:text-keeper-ink data-[state=open]:text-keeper-ink';
const navActive = 'text-keeper-ink';
const ctaCls = 'h-10 rounded-full bg-keeper-ink px-4 text-[13px] font-semibold text-keeper-paper transition-colors hover:bg-black sm:px-5';

/** One row: the studio's icon well, the label, the line, the price. */
function ItemRow({ item, compact = false }: { item: MenuItem; compact?: boolean }) {
  const Icon = item.icon;
  return (
    <span className="flex items-center gap-3">
      <span className={`flex shrink-0 items-center justify-center rounded-xl bg-brand-muted text-keeper-gold ${compact ? 'h-9 w-9' : 'h-10 w-10'}`}>
        <Icon className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="text-[14px] font-semibold text-keeper-ink">{item.label}</span>
        </span>
        <span className="block text-[12px] leading-snug text-keeper-meta">{item.sub}</span>
      </span>
    </span>
  );
}

/** `minimal` — the beta pages (2026-11-05): wordmark, sign in / studio
 *  and nothing else, so a tester can't wander off into the site. Also
 *  forced on for every beta tester wherever they are. */
export function KeeperHeader({ minimal: minimalProp = false }: { minimal?: boolean } = {}) {
  const { isAuthenticated: signedIn, isLoading } = useAuth();
  // A guest (no-account photo route) is signed out as far as the header
  // goes: no studio button, and no Sign in, which would swap accounts and
  // leave their card behind.
  const guest = useIsGuest();
  const isAuthenticated = signedIn && !guest;
  const minimalChrome = useBetaMinimalChrome();
  const minimal = minimalProp || minimalChrome;
  const { openAuth } = useAuthModal();
  const [location] = useLocation();
  const headerSearch = useSearch();
  const [open, setOpen] = useState(false);
  // The rack is parked until there is stock (/admin/site) — no Stock cards
  // menu until it's known to be open.
  const rack = useRackEnabled();
  // The three-card route is parked for launch (/admin/site, 2026-10-29):
  // no "Made for them" entry, and `/` is the photo landing page, not the
  // gate. A group left with one entry renders as a plain link.
  const maker = useMakerEnabled() === true;
  const groups = (rack === true ? GROUPS : GROUPS.filter((g) => g.label !== 'Stock cards'))
    .map((g) => (maker ? g : { ...g, items: g.items.filter((it) => it.href !== '/create') }));

  const onGate = location === '/' && maker;
  // On the makers and at checkout the visitor is already doing the thing —
  // the header verb would only pull them out of it (audit 2026-09-09).
  // /make too: there the button linked to /make itself, which did nothing
  // visible but stripped the answers out of the address (launch audit 2026-11-26).
  const hideCta = location === '/photo/make' || location === '/make' || location === '/create' || location.startsWith('/buy/') || location.startsWith('/order/');
  // On the Christmas page the button stays in Christmas. Bare /make asked six
  // everyday questions and brought the half-price strip back.
  const xmasQuery = new URLSearchParams(headerSearch).get('occasion') === 'christmas' ? '?occasion=christmas' : '';
  const onPhotoLp = location === '/photo' || location === '/keeper' || (location === '/' && !maker);

  const cta = hideCta || minimal ? null : onGate ? (
    /* On the gate the header must not answer the page's own question —
       it just brings the two doors into view. */
    <button type="button" onClick={() => document.getElementById('doors')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} className={ctaCls}>
      Make a card
    </button>
  ) : (
    /* On the photo pages → the PUBLIC photo maker; anywhere else → the
       card builder at /create (the rebuilt route, 2026-12-06; /make is the
       old one, left in place and unlinked). Deliberately NOT gated on the
       /admin/site maker switch: that switch still decides the gate at `/`
       and the menu entry, but Aidan wants this button on /create while
       the route is tested with no ads pointed at it. */
    <Link href={onPhotoLp ? '/photo/make' : `/create${xmasQuery}`}>
      <button type="button" className={ctaCls}>Make a card</button>
    </Link>
  );

  return (
    <div className="pointer-events-none fixed inset-x-0 top-0 z-[150]">
      {!minimal && <TickerBanner />}
      <div className="px-4 pt-5">
        <header className="pointer-events-auto mx-auto flex h-14 w-full max-w-3xl items-center justify-between rounded-full border border-keeper-hair bg-white/75 pl-4 pr-1.5 shadow-[0_12px_40px_-18px_rgba(33,29,25,0.35)] backdrop-blur-md sm:pl-5 sm:pr-2">
          <Link href={minimal ? '/beta' : '/'} className="flex items-center" aria-label={minimal ? 'Beta home' : 'Celebrait home'}>
            <img src={celebraitLogo} alt="Celebrait" className="h-8 w-auto sm:h-9" />
          </Link>

          {/* Desktop row */}
          {!minimal && <nav className="hidden items-center gap-5 md:flex" aria-label="Main">
            {groups.map((g) => g.items.length === 1 ? (
              <Link key={g.label} href={g.items[0].href} className={`${navLink} ${g.matches(location) ? navActive : ''}`} data-testid={`nav-${g.label.split(' ')[0].toLowerCase()}`}>
                {g.label}
              </Link>
            ) : (
              <DropdownMenu key={g.label} modal={false}>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={`${navLink} ${g.matches(location) ? navActive : ''}`} data-testid={`nav-${g.label.split(' ')[0].toLowerCase()}`}>
                    {g.label} <ChevronDown className="h-3.5 w-3.5 transition-transform data-[state=open]:rotate-180" />
                  </button>
                </DropdownMenuTrigger>
                {/* z-[200]: above the z-[150] header it opens from. */}
                <DropdownMenuContent align="start" sideOffset={24} className="z-[200] w-[300px] overflow-hidden rounded-2xl border-keeper-hair bg-white p-0 shadow-[0_24px_60px_-24px_rgba(33,29,25,0.4)]">
                  <div className="p-2">
                    {g.items.map((it) => (
                      <DropdownMenuItem key={it.href} asChild className="cursor-pointer rounded-xl px-2.5 py-2.5 focus:bg-brand-muted">
                        <Link href={it.href} className="block"><ItemRow item={it} /></Link>
                      </DropdownMenuItem>
                    ))}
                  </div>
                </DropdownMenuContent>
              </DropdownMenu>
            ))}
            {GALLERY_OPEN && <Link href="/gallery" className={`${navLink} ${location === '/gallery' ? navActive : ''}`} data-testid="nav-gallery">Gallery</Link>}
            <Link href="/stories" className={`${navLink} ${location.startsWith('/stories') ? navActive : ''}`} data-testid="nav-stories">Stories</Link>
            <Link href="/pricing" className={`${navLink} ${location === '/pricing' ? navActive : ''}`}>Pricing</Link>
          </nav>}

          <div className="flex items-center gap-1.5 sm:gap-2">
            {!isLoading && isAuthenticated ? (
              <Link href="/studio">
                <button type="button" className={ctaCls}>
                  <span className="sm:hidden">My studio</span>
                  <span className="hidden sm:inline">Open my studio</span>
                </button>
              </Link>
            ) : (
              <>
                {/* Testers never need an account (2026-11-05). */}
                {!minimal && !guest && <button type="button" onClick={() => openAuth('/studio')} className="hidden px-2 text-[13px] font-medium text-keeper-meta transition-colors hover:text-keeper-ink sm:block">
                  Sign in
                </button>}
                {cta}
              </>
            )}

            {/* Phones: the same menu in a sheet, groups unfolding in place. */}
            {!minimal && <Sheet open={open} onOpenChange={setOpen}>
              <SheetTrigger asChild>
                <button type="button" aria-label="Menu" className="flex h-10 w-10 items-center justify-center rounded-full text-keeper-ink md:hidden" data-testid="nav-menu">
                  <Menu className="h-5 w-5" strokeWidth={1.75} />
                </button>
              </SheetTrigger>
              <SheetContent side="right" className="flex w-[320px] flex-col border-keeper-hair bg-keeper-paper p-0">
                <SheetTitle className="sr-only">Menu</SheetTitle>
                {/* The mark and the tagline — the gate's headline, so the
                    menu reads as the same place. */}
                <div className="border-b border-keeper-hair px-5 pb-4 pt-5">
                  <img src={celebraitLogo} alt="Celebrait" className="h-8 w-auto" />
                </div>
                <nav className="flex flex-1 flex-col overflow-y-auto px-4 pb-4 pt-2" aria-label="Main">
                  {groups.map((g) => g.items.length === 1 ? (
                    <Link key={g.label} href={g.items[0].href} onClick={() => setOpen(false)} className="block border-b border-keeper-hair px-1 py-3.5 text-[16px] font-semibold text-keeper-ink">{g.label}</Link>
                  ) : (
                    <MobileGroup key={g.label} group={g} defaultOpen={g.matches(location)} onNavigate={() => setOpen(false)} />
                  ))}
                  <div className="mt-1 flex flex-col">
                    {GALLERY_OPEN && <Link href="/gallery" onClick={() => setOpen(false)} className="block border-b border-keeper-hair px-1 py-3.5 text-[16px] font-semibold text-keeper-ink">Gallery</Link>}
                    <Link href="/stories" onClick={() => setOpen(false)} className="block border-b border-keeper-hair px-1 py-3.5 text-[16px] font-semibold text-keeper-ink">Stories</Link>
                    <Link href="/pricing" onClick={() => setOpen(false)} className="block px-1 py-3 text-[16px] font-semibold text-keeper-ink">Pricing</Link>
                    {!isLoading && !isAuthenticated && !guest && (
                      <button type="button" onClick={() => { setOpen(false); openAuth('/studio'); }} className="px-1 py-2 text-left text-[14px] font-medium text-keeper-meta">Sign in</button>
                    )}
                  </div>
                </nav>
              </SheetContent>
            </Sheet>}
          </div>
        </header>
      </div>
    </div>
  );
}

/** A group that unfolds in place — grid-rows 0fr → 1fr so the list
 *  grows smoothly (respects reduced motion via the transition class). */
function MobileGroup({ group, defaultOpen, onNavigate }: { group: MenuGroup; defaultOpen: boolean; onNavigate: () => void }) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <div className="border-b border-keeper-hair">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center justify-between px-1 py-3.5 text-left">
        <span className="text-[16px] font-semibold text-keeper-ink">{group.label}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 text-keeper-meta transition-transform duration-300 ${open ? 'rotate-180' : ''}`} />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-300 ease-out motion-reduce:transition-none ${open ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'}`}>
        <div className="overflow-hidden">
          <ul className="pb-3">
            {group.items.map((it) => (
              <li key={it.href}>
                <Link href={it.href} onClick={onNavigate} className="block rounded-xl px-1.5 py-2 hover:bg-brand-muted">
                  <ItemRow item={it} compact />
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
