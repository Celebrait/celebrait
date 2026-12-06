// client/src/App.tsx
//
// App shell + route table.
//
// Route-level code splitting (added 2026-05-13 as part of the
// site-speed audit hit-list): every non-public route is wrapped in
// `React.lazy` so a first-time visitor on `/` only downloads the
// landing bundle, not Studio + Checkout + Admin too. Pre-split, the
// main client chunk was ~1.3 MB; post-split, Landing ships on its
// own and the rest hydrates on demand.
//
// What stays EAGER:
//   - Landing (the most-hit public page; must be on the first paint)
//   - LoginPage + PricingPage (small, public, often the second click)
//   - NotFound (tiny, no win from splitting)
//   - RequireAuth / RequireAdmin gates (used at every route check;
//     these are NOT pages, just small components)
//   - ScrollToTop + Toaster + TooltipProvider + QueryClientProvider
//     (app-shell plumbing)
//
// What's LAZY:
//   - Everything under /studio/* (signed-in app)
//   - /card/:id/view (uses the Card3DViewer + Three.js, multi-MB)
//   - /checkout/*
//   - /admin/* (rarely loaded, never by a non-admin user)
//   - StudioLayout + AdminLayout (heavy shells that go with their
//     respective subtrees)
//   - /privacy-policy + /terms-of-service (rarely visited)
//
// One <Suspense> wraps the whole <Switch>. Only the matched route's
// chunk shows the fallback, because wouter doesn't render unmatched
// branches.

import { Switch, Route, Redirect, useLocation, useSearch } from "wouter";
import { useEffect, useState } from 'react';
import { clearStaleChunkGuard } from '@/lib/stale-chunk';
import { useSeo } from "@/lib/use-seo";
import { QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, type ReactNode } from "react";
import { christmasPhase } from '@shared/christmas';
import { makeStep } from '@/lib/make-steps';
import { Loader2 } from "lucide-react";
import { queryClient } from "./lib/queryClient";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import ScrollToTop from "@/components/scroll-to-top";
import { RequireAuth, RequireAdmin } from "@/components/require-auth";
import { ErrorBoundary } from "@/components/error-boundary";
import { SiteGate } from "@/components/site-gate";
import { useRackEnabled } from "@/hooks/use-rack";
import { useMakerEnabled } from "@/hooks/use-maker";
import { useAuth } from "@/hooks/use-auth";

// ---- Eager pages -----------------------------------------------------------
// Critical-path or trivially small. Worth shipping in the main chunk.
import { AuthModalProvider } from "@/components/auth/auth-modal";
// THE KEEPER is now the homepage (Kevin 2026-07-22 — old /pages/landing
// retired). Eager: it's the most-hit public page, so it belongs in the
// first-paint chunk (its heavy 3D card is separately code-split inside).
import LandingKeeper from "@/pages/landing-keeper";
import LoginPage from "@/pages/login";
import PricingPage from "@/pages/pricing";
import NotFound from "@/pages/not-found";
import { GALLERY_OPEN } from '@shared/seo';

// ---- Lazy pages ------------------------------------------------------------
// React.lazy requires default exports. For modules that ship multiple
// named exports (e.g. `card-maker` → NewCardPage + CardMakerPage), we
// adapt the import via the `.then` shim so React.lazy still sees a
// `{ default }` shape.

const PrivacyPolicy = lazy(() => import("@/pages/privacy-policy"));
const TermsOfService = lazy(() => import("@/pages/terms-of-service"));
const ContactPage = lazy(() => import("@/pages/contact"));
const BlogPage = lazy(() => import("@/pages/blog"));
const BlogPostPage = lazy(() => import("@/pages/blog-post"));
const OgCard = lazy(() => import("@/pages/og-card"));

// Studio shell + pages
const StudioLayout = lazy(() => import("@/layouts/studio-layout"));
const StudioHome = lazy(() => import("@/pages/studio"));
const StudioDrafts = lazy(() => import("@/pages/studio-drafts"));
const StudioReady = lazy(() => import("@/pages/studio-ready"));
const StudioSent = lazy(() => import("@/pages/studio-sent"));
const StudioOrders = lazy(() => import("@/pages/studio-orders"));
const StudioCardViewPage = lazy(() => import("@/pages/studio-card-view"));
// The Giving Moment — its own screen between the card reveal and
// checkout. See next_delivery_destination_usp.md.
const StudioGivePage = lazy(() => import("@/pages/studio-give"));
const StudioAddressBookPage = lazy(() => import("@/pages/studio-address-book"));
const AddressBookFormPage = lazy(() =>
  import("@/pages/studio-address-book-form"),
);
const StudioRemindersPage = lazy(() => import("@/pages/studio-reminders"));
const PhotoMakerPage = lazy(() => import('@/pages/photo-maker'));
/** THE PHOTO AD STARTS ON THE FIRST QUESTION (Aidan 2026-12-02: "Start on
 *  Who's this card for? not the lander"). The Christmas photo ad lands on
 *  /photo?occasion=christmas; a visitor from the ad is sent straight on to
 *  /photo/make with the same query (Christmas already chosen, the utm
 *  kept), so their first screen is the question, not a page to scroll.
 *  Ad traffic is known by Meta's own click id (fbclid, on every ad
 *  click), utm_source=meta, or start=1, so the ad itself needs no edit
 *  and an organic /photo?occasion=christmas still gets the page. Only
 *  while Christmas orders are open. "Landed" is counted here, since the
 *  page that usually counts it never mounts. */
/** 2026-12-03 (Aidan: "just update the current page to start from where
 *  we want it"): rather than asking for a new ad link, ANY Christmas
 *  arrival on /photo goes to the upload: occasion=christmas on its own is
 *  enough now (no internal link carries it, so it only comes from the ad
 *  or a shared ad link, and an ad PREVIEW has no fbclid), and so is any
 *  Meta click (fbclid / utm_source=meta / start) even if the ad's link
 *  lost the occasion, since the Christmas photo ad is the only photo ad
 *  running. Those get occasion=christmas added so the maker opens photo
 *  first with Christmas chosen. Plain /photo (organic, SEO) still gets the
 *  landing page. Only while Christmas orders are open. */
function photoAdArrival(): string | null {
  try {
    const q = new URLSearchParams(window.location.search);
    if (christmasPhase() !== 'open') return null;
    const meta = q.has('fbclid') || q.has('start') || /^meta/i.test(q.get('utm_source') ?? '');
    if (q.get('occasion') !== 'christmas' && !meta) return null;
    q.set('occasion', 'christmas');
    return `/photo/make?${q.toString()}`;
  } catch { return null; }
}
function PhotoFront() {
  const [to] = useState(photoAdArrival);
  useEffect(() => { if (to) makeStep('landed', { route: 'photo', occasion: 'christmas' }); }, [to]);
  if (to) return <Redirect to={to} replace />;
  return <LandingKeeper />;
}
const NewCardPage = lazy(() =>
  import("@/pages/card-maker").then((m) => ({ default: m.NewCardPage })),
);
const CardMakerPage = lazy(() =>
  import("@/pages/card-maker").then((m) => ({ default: m.CardMakerPage })),
);

// Public card viewer — drags in Card3DViewer + Three.js, multi-MB.
const CardViewerPage = lazy(() => import("@/pages/card-viewer"));

// Hero scroll-dolly PROOF OF CONCEPT — isolated, not linked.

// Checkout
const CheckoutPage = lazy(() => import("@/pages/checkout"));
const CheckoutDevConfirmPage = lazy(
  () => import("@/pages/checkout-dev-confirm"),
);
const CheckoutSuccessPage = lazy(() => import("@/pages/checkout-success"));
const CheckoutCancelledPage = lazy(() => import("@/pages/checkout-cancelled"));
// Marketing capture stage (unlisted; renders public hero assets only).
const CardCapturePage = lazy(() => import("@/pages/card-capture"));

// Admin shell + pages
const AdminLayout = lazy(() => import("@/layouts/admin-layout"));
const AdminPromptsPage = lazy(() => import("@/pages/admin-prompts"));
const AdminCostsPage = lazy(() => import("@/pages/admin-costs"));
const AdminPhotoLabPage = lazy(() => import("@/pages/admin-photo-lab"));
const AdminCardLabPage = lazy(() => import("@/pages/admin-card-lab"));
const AdminCardBenchPage = lazy(() => import("@/pages/admin-card-bench"));
const AdminCardTemplatesPage = lazy(() => import("@/pages/admin-card-templates"));
const AdminOccasionStudioPage = lazy(() => import("@/pages/admin-occasion-studio"));
const AdminEnginePage = lazy(() => import("@/pages/admin-engine"));
const AdminGuidedMakerPage = lazy(() => import("@/pages/admin-guided-maker"));
// /create is the rebuilt three-card route (2026-12-05, pages/three.tsx):
// one box, one switch, three cards. The old doorway and /make stay in the
// tree, unlinked, for comparison.
const ThreePage = lazy(() => import("@/pages/three"));
// Christmas lands on the ORIGINAL doorway (Aidan 2026-12-06: "OG q and
// carousel"): the quick box, the questions behind it, and the carousel of
// Christmas cards that open onto real insides. Its hand-off (go=1, the
// brief in the query) and every other /create get the rebuilt page, which
// is the NEW engine: the doorway is the front door, pages/three.tsx makes
// the cards ("wire the OG page to the new engine").
const DoorwayBPage = lazy(() => import("@/pages/doorway-b"));
function CreatePage() {
  const q = new URLSearchParams(useSearch());
  const doorway = q.get('occasion') === 'christmas' && !q.has('go');
  return doorway ? <DoorwayBPage /> : <ThreePage />;
}
const GalleryPage = lazy(() => import("@/pages/gallery"));
const GalleryStoryPage = lazy(() => import("@/pages/gallery-story"));
const StoriesPage = lazy(() => import("@/pages/stories"));
const GatePage = lazy(() => import("@/pages/gate"));
const MakePage = lazy(() => import("@/pages/make"));
// The self-driving three-card route for social video (admin-only).
const DemoPage = lazy(() => import("@/pages/demo"));
const AdminResearchPage = lazy(() => import("@/pages/admin-research"));
const AdminDemoRunsPage = lazy(() => import("@/pages/admin-demo-runs"));
const AdminSitePage = lazy(() => import("@/pages/admin-site"));
const ResearchMakerPage = lazy(() => import("@/pages/research-maker"));
const ResearchPhotoPage = lazy(() => import("@/pages/research-photo"));
const BuyPage = lazy(() => import("@/pages/buy"));
// Beta testing (2026-11-05): the tester door, the feedback form, the readout.
const BetaPage = lazy(() => import("@/pages/beta"));
const BetaFeedbackPage = lazy(() => import("@/pages/beta-feedback"));
const AdminFeedbackPage = lazy(() => import("@/pages/admin-feedback"));
const AdminCodesPage = lazy(() => import("@/pages/admin-codes"));
// A component (not inline JSX) so the query is read when the route
// renders, not when App last rendered.
// Retired experiment URLs (launch audit Phase 3): /door and /door2 were
// the three-card doorway's trials, /hero-poc the scroll hero. The pages
// live in git; the server 301s these too — this catches in-app
// navigations. Stale offers on them ("first one's on us") are why.
function CreateRedirect() {
  // The three-card route parked (/admin/site, 2026-10-29) → the photo LP.
  const maker = useMakerEnabled();
  if (maker !== true) return <Redirect to="/photo" replace />;
  return <Redirect to={`/create${window.location.search}`} replace />;
}
/** THE MAKER SWITCH (Aidan 2026-10-29: photo route only for launch).
 *  While the three-card route is parked, customers get the photo landing
 *  page at `/` (the gate's two-door choice would offer a shut door), and
 *  /create and /make land on /photo. The routes stay mounted so
 *  KNOWN_ROUTES stays true. Admins always count as open (use-maker.ts),
 *  so Aidan still sees the gate and the route. Unknown counts as parked. */
function HomeRoute() {
  const maker = useMakerEnabled();
  if (maker !== true) return <LandingKeeper />;
  return <GatePage />;
}
function MakerRoute({ children }: { children: ReactNode }) {
  const maker = useMakerEnabled();
  // Admins always see the route, but who is signed in arrives a beat after
  // the first render: redirecting straight away bounced a signed-in admin
  // to /photo on every fresh load of /create (found 2026-11-18, when Aidan
  // could not open the Christmas page from its link). Hold the page blank
  // until the answer is in; a guest waits the same instant, then is sent on.
  const { isLoading: authLoading } = useAuth();
  if (maker === true) return <>{children}</>;
  if (authLoading) return null;
  return <Redirect to="/photo" replace />;
}
function HomeRedirect() {
  return <Redirect to="/" replace />;
}
/** The catalogue while the rack is parked (/admin/site, 2026-10-09): the
 *  routes stay mounted so KNOWN_ROUTES stays true, the visitor lands on
 *  /create. Unknown counts as parked. */
function CardsOccasionRoute() {
  const rack = useRackEnabled();
  const maker = useMakerEnabled();
  if (rack !== true) return <Redirect to={maker === true ? "/create" : "/photo"} replace />;
  return <CardsOccasionPage />;
}
const OrderStatusPage = lazy(() => import("@/pages/order-status"));
const CardsOccasionPage = lazy(() => import("@/pages/cards-occasion"));
const CardProductPage = lazy(() => import("@/pages/card-product"));
const StudioMomentsPage = lazy(() => import("@/pages/studio-moments"));
const AdminAnalyticsPage = lazy(() => import("@/pages/admin-analytics"));
const AdminMakerPage = lazy(() => import("@/pages/admin-maker"));
const AdminCustomersPage = lazy(() => import("@/pages/admin-customers"));
const AdminFulfilmentPage = lazy(() => import("@/pages/admin-fulfilment"));
const AdminEmailsPage = lazy(() => import("@/pages/admin-emails"));
const AdminSocialStudioPage = lazy(() => import("@/pages/admin-social-studio"));

// ---- Suspense fallback -----------------------------------------------------
// Centred spinner. Kept deliberately minimal — most lazy chunks land
// in <300ms on a warm network, so the fallback is only seen on slow
// connections or during cache misses.

function RouteFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-surface-card">
      <Loader2
        className="w-6 h-6 text-brand animate-spin"
        strokeWidth={1.75}
        aria-label="Loading"
      />
    </div>
  );
}

function SeoSync() {
  const [location] = useLocation();
  useSeo(location);
  return null;
}

function Router() {
  return (
    <>
      <ScrollToTop />
      {/* Router-level SEO sync: keeps title/description/canonical in
          step with SPA navigations for every path in shared/seo.ts —
          the first LOAD gets the same values server-injected
          (server/seo-inject.ts), so crawlers and users always agree. */}
      <SeoSync />
      {/* The pre-launch lock (2026-09-16): locked visitors get the
          launching-soon page instead of any route below. */}
      <SiteGate>
      <Suspense fallback={<RouteFallback />}>
        <Switch>
          {/* THE GATE (2026-09-03): one question at the door — photo or
              tell-us — then the two proven pages. The photo LP moved to
              /photo; the three-card doorway answers at /create (and /door2). */}
          <Route path="/" component={HomeRoute} />
          <Route path="/photo" component={PhotoFront} />
          <Route path="/create">
            <MakerRoute>
              <CreatePage />
            </MakerRoute>
          </Route>
          {/* Legacy /keeper alias → same page, so old links still resolve. */}
          <Route path="/keeper" component={LandingKeeper} />
          <Route path="/hero-poc" component={HomeRedirect} />
          <Route path="/card-capture" component={CardCapturePage} />
          <Route path="/login" component={LoginPage} />
          {/* F&F research walk-through — keyed link, no login; the
              server-side RESEARCH_KEY gate is the real door. */}
          <Route path="/research" component={ResearchMakerPage} />
          <Route path="/research/photo" component={ResearchPhotoPage} />
          <Route path="/pricing" component={PricingPage} />
          <Route path="/privacy-policy" component={PrivacyPolicy} />
          <Route path="/terms-of-service" component={TermsOfService} />
          <Route path="/contact" component={ContactPage} />
          {/* Closed for now (shared/seo.ts GALLERY_OPEN): go to the stories. */}
          <Route path="/gallery">{GALLERY_OPEN ? <GalleryPage /> : <Redirect to="/stories" replace />}</Route>
          <Route path="/stories" component={StoriesPage} />
          <Route path="/stories/:slug" component={GalleryStoryPage} />
          {/* Stories lived under /gallery for an hour on 2026-10-31. */}
          <Route path="/gallery/:slug">{(p) => <Redirect to={`/stories/${p.slug}`} replace />}</Route>
          <Route path="/beta" component={BetaPage} />
          <Route path="/beta/feedback" component={BetaFeedbackPage} />
          <Route path="/blog" component={BlogPage} />
          <Route path="/blog/:slug" component={BlogPostPage} />
          <Route path="/og" component={OgCard} />
          <Route path="/studio">
            <RequireAuth>
              <StudioLayout>
                <StudioHome />
              </StudioLayout>
            </RequireAuth>
          </Route>
          {/* Week 1 dashboard rebuild: Drafts / Sent / Orders surfaces.
              Each is a filtered view on existing `/api/user/cards` data
              (drafts + sent) or the joined `/api/studio/orders` list. */}
          <Route path="/studio/drafts">
            <RequireAuth>
              <StudioLayout>
                <StudioDrafts />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/ready">
            <RequireAuth>
              <StudioLayout>
                <StudioReady />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/sent">
            <RequireAuth>
              <StudioLayout>
                <StudioSent />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/orders">
            <RequireAuth>
              <StudioLayout>
                <StudioOrders />
              </StudioLayout>
            </RequireAuth>
          </Route>
          {/* Address book — Week 2 retention surface. List + create + edit
              paths share a single form component with a `mode` prop. The
              "/new" route is registered BEFORE the parameterised "/:id/edit"
              so wouter doesn't greedily match new as ":id='new'". */}
          <Route path="/studio/moments">
            <RequireAuth>
              <StudioLayout>
                <StudioMomentsPage />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/people/address-book">
            <RequireAuth>
              <StudioLayout>
                <StudioAddressBookPage />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/people/address-book/new">
            <RequireAuth>
              <StudioLayout>
                <AddressBookFormPage mode="new" />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/people/address-book/:id/edit">
            <RequireAuth>
              <StudioLayout>
                <AddressBookFormPage mode="edit" />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/people/reminders">
            <RequireAuth>
              <StudioLayout>
                <StudioRemindersPage />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/new-card">
            <RequireAuth>
              <StudioLayout>
                <NewCardPage />
              </StudioLayout>
            </RequireAuth>
          </Route>
          <Route path="/studio/card/:id/edit">
            <RequireAuth>
              <StudioLayout>
                <CardMakerPage />
              </StudioLayout>
            </RequireAuth>
          </Route>
          {/* The Giving Moment — how the finished card reaches the
              recipient. Sits between the reveal and checkout. Must be
              declared before the bare /studio/card/:id route below so
              wouter matches the more specific path first. */}
          <Route path="/studio/card/:id/give">
            <RequireAuth>
              <StudioLayout>
                <StudioGivePage />
              </StudioLayout>
            </RequireAuth>
          </Route>
          {/* /studio/card/:id — dedicated view page for completed cards.
              Drafts and in-progress generations are redirected back into
              the maker from inside the component. */}
          <Route path="/studio/card/:id">
            <RequireAuth>
              <StudioLayout>
                <StudioCardViewPage />
              </StudioLayout>
            </RequireAuth>
          </Route>
          {/* Digital card viewer. Public when `?t=TOKEN` is present
              (recipient share link); the page itself uses the public
              endpoint in that case. Without a token, the page falls
              back to the auth-gated draft endpoint so the sender can
              preview — that path requires the user's own cookie
              session, which is enforced by the API not the route. */}
          <Route path="/card/:id/view" component={CardViewerPage} />
          {/* Short share links — token only, no card id. Legacy long
              form above stays for every link already out in the wild. */}
          <Route path="/c/:token" component={CardViewerPage} />
          {/* Studio checkout — auth-gated. Static paths first; the
              parameterised route comes last so wouter doesn't greedily
              match `/checkout/success` as `:cardId='success'`. */}
          {/* Guest commerce (Door 1) — deliberately OUTSIDE RequireAuth:
              the rack sells with no account, ownership is token-based. */}
          <Route path="/door" component={CreateRedirect} />
          <Route path="/door2" component={CreateRedirect} />
          <Route path="/make">
            <MakerRoute>
              <MakePage />
            </MakerRoute>
          </Route>
          {/* THE DEMO: /make driving itself for social recordings. Admin
              only — every load spends a set of generations. */}
          <Route path="/demo">
            <RequireAdmin>
              <DemoPage />
            </RequireAdmin>
          </Route>
          {/* The PUBLIC photo maker (2026-09-04): recipient → photo →
              scene → front text signed out; sign-up at Generate. */}
          <Route path="/photo/make" component={PhotoMakerPage} />
          <Route path="/buy/:cardId" component={BuyPage} />
          <Route path="/order/:orderId" component={OrderStatusPage} />
          <Route path="/checkout/dev-confirm">
            <RequireAuth>
              <CheckoutDevConfirmPage />
            </RequireAuth>
          </Route>
          <Route path="/checkout/success">
            <RequireAuth>
              <CheckoutSuccessPage />
            </RequireAuth>
          </Route>
          <Route path="/checkout/cancelled">
            <RequireAuth>
              <CheckoutCancelledPage />
            </RequireAuth>
          </Route>
          <Route path="/checkout/:cardId">
            <RequireAuth>
              <CheckoutPage />
            </RequireAuth>
          </Route>
          <Route path="/admin/social">
            <RequireAdmin>
              <AdminLayout>
                <AdminSocialStudioPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/prompts">
            <RequireAdmin>
              <AdminLayout>
                <AdminPromptsPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/analytics">
            <RequireAdmin>
              <AdminLayout>
                <AdminAnalyticsPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/maker">
            <RequireAdmin>
              <AdminLayout>
                <AdminMakerPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/photo-lab">
            <RequireAdmin>
              <AdminLayout>
                <AdminPhotoLabPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/card-lab">
            <RequireAdmin>
              <AdminLayout>
                <AdminCardLabPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/card-bench">
            <RequireAdmin>
              <AdminLayout>
                <AdminCardBenchPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/card-templates">
            <RequireAdmin>
              <AdminLayout>
                <AdminCardTemplatesPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          {/* THE PUBLIC CATALOGUE — no auth; the SEO surface. */}
          <Route path="/card/:id">
            <CardProductPage />
          </Route>
          <Route path="/cards/:occasion/:aisle">
            <CardsOccasionRoute />
          </Route>
          <Route path="/cards/:occasion">
            <CardsOccasionRoute />
          </Route>
          {/* The guided maker preview — the customer flow rehearsed
              behind admin auth, deliberately OUTSIDE AdminLayout so it
              looks like what it is: the customer experience. */}
          <Route path="/admin/site">
            <RequireAdmin>
              <AdminLayout>
                <AdminSitePage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/feedback">
            <RequireAdmin>
              <AdminLayout>
                <AdminFeedbackPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/codes">
            <RequireAdmin>
              <AdminLayout>
                <AdminCodesPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/demo-runs">
            <RequireAdmin>
              <AdminLayout>
                <AdminDemoRunsPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/research">
            <RequireAdmin>
              <AdminLayout>
                <AdminResearchPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/guided-maker">
            <RequireAdmin>
              <AdminGuidedMakerPage />
            </RequireAdmin>
          </Route>
          <Route path="/admin/occasion-studio">
            <RequireAdmin>
              <AdminLayout>
                <AdminOccasionStudioPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/engine">
            <RequireAdmin>
              <AdminLayout>
                <AdminEnginePage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/costs">
            <RequireAdmin>
              <AdminLayout>
                <AdminCostsPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/customers">
            <RequireAdmin>
              <AdminLayout>
                <AdminCustomersPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/fulfilment">
            <RequireAdmin>
              <AdminLayout>
                <AdminFulfilmentPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>
          <Route path="/admin/emails">
            <RequireAdmin>
              <AdminLayout>
                <AdminEmailsPage />
              </AdminLayout>
            </RequireAdmin>
          </Route>

          <Route component={NotFound} />
        </Switch>
      </Suspense>
      </SiteGate>
    </>
  );
}

function App() {
  // The app rendered — so whatever chunk failed before the recovery
  // reload is resolved. Release the one-shot guard so a LATER deploy in
  // this same session can recover too.
  useEffect(() => {
    clearStaleChunkGuard();
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <AuthModalProvider>
          <Toaster />
          {/* App-level boundary — a render throw (e.g. WebGL context loss
              in the 3D card) shows a reload prompt instead of a white
              screen (audit 2026-07-02). */}
          <ErrorBoundary>
            <Router />
          </ErrorBoundary>
        </AuthModalProvider>
      </TooltipProvider>
    </QueryClientProvider>
  );
}

export default App;
