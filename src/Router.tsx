import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
} from "@tanstack/react-router";

import AppLayout from "./layout/AppLayout";
import OptionsPage from "./pages/OptionsPage";
import StaircasePrizingCalculator from "./pages/PrizingCalculator";
import LandingPage from "./pages/LandingPage";
import CashCalculator from "./pages/RegisterCashPage";
import SetSymbolsPage from "./pages/SetSymbolsPage";
import TimerControllerPage from "./pages/TimerControllerPage";
import ReservationsPage from "./pages/ReservationsPage";
import InfoHubPage from "./pages/InfoHubPage";
import AccountPage from "./pages/AccountPage";
import EventRegistrationPage from "./pages/EventRegistrationPage";
import CardShowDealDeskPage from "./pages/CardShowDealDeskPage";
import "./pages/passwordCallback";
import AdminControlsPage from "./pages/AdminControlsPage";
import LootNewBuyEntryPage from "./pages/LootNewBuyEntryPage";
import SellerTabletPage from "./pages/SellerTabletPage";
import OnTheSpotEntryPage from './pages/OnTheSpotEntryPage';
import LootBuyLogPage from "./pages/LootBuyLogPage";
import LootBuyDetailPage from './pages/LootBuyDetailPage';
import LootCompletedBuysPage from "./pages/LootCompletedBuysPage";
import LootCustomersPage from "./pages/LootCustomersPage";
import LootDashboardPage from "./pages/LootDashboardPage";
import LootSafeCashLogPage, { LinkedBuyCashLogPage } from "./pages/LootSafeCashLogPage";
import LootActivityLogPage from "./pages/LootActivityLogPage";
import { LootInProgressPage, LootPricingWorkspaceRedirect } from "./pages/LootInProgressPage";
import LootCustomerPortalPage from "./pages/LootCustomerPortalPage";
import LootLegacyRedirectPage from "./pages/LootLegacyRedirectPage";

// --------------------
// Root layout
// --------------------
const rootRoute = createRootRoute({
  component: AppLayout,
});

// --------------------
// Routes
// --------------------
const dashboardRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: LandingPage,
});

const optionsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/options",
  component: OptionsPage,
});

const prizingRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/prizing",
  component: StaircasePrizingCalculator,
});

const cashCalculatorRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/cash-calculator",
  component: CashCalculator,
});

const cardShowDealDeskRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/card-show-deal-desk",
  component: CardShowDealDeskPage,
});

const pokemonSetSymbolsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/pokemon-set-symbols",
  component: SetSymbolsPage,
});

const mtgSetSymbolsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/mtg-set-symbols",
  component: SetSymbolsPage,
});

const setSymbolsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/set-symbols",
  component: SetSymbolsPage,
});

const timerControllerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/timer-controller",
  component: TimerControllerPage,
});

const reservationsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/reservations",
  component: ReservationsPage,
});

const infoHubRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/info-hub",
  component: InfoHubPage,
});

const accountRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/account",
  component: AccountPage,
});

const eventRegistrationRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/event-registration",
  component: EventRegistrationPage,
});

const adminControlsRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/admin-controls",
  component: AdminControlsPage,
});

const lootTrackerRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker",
  component: LootDashboardPage,
});

const lootNewBuyEntryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/NewBuyEntry",
  component: LootNewBuyEntryPage,
});

const lootCustomerPortalRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/customer",
  component: LootCustomerPortalPage,
});

const lootBuyLogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/BuyLog",
  component: LootBuyLogPage,
});

const lootWorkInProgressRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/WorkInProgress",
  component: () => <Navigate to="/loot-tracker/BuyLog/InProgress" replace />,
});

const lootNotStartedRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/BuyLog/NotStarted",
  component: () => <LootBuyLogPage sectionId="needs_pricing" />,
});

const lootInProgressLogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/BuyLog/InProgress",
  validateSearch: (search: Record<string, unknown>): { buyId?: string } => ({ buyId: typeof search.buyId === 'string' && search.buyId.length <= 100 ? search.buyId : undefined }),
  component: LootInProgressPage,
});
const lootCancelledRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/BuyLog/Cancelled",
  component: () => <LootBuyLogPage sectionId="cancelled" />,
});

const lootBuyWorkspaceRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/WorkInProgress/$buyId",
  component: LootPricingWorkspaceRedirect,
});

const lootNeedsPaymentRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/BuyLog/NeedsPayment",
  component: () => <LootBuyLogPage sectionId="needs_payment" />,
});

const lootReadyForPickupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/BuyLog/ReadyForPickup",
  component: () => <LootBuyLogPage sectionId="ready_for_pickup" />,
});

const lootCustomersRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/Customers",
  component: LootCustomersPage,
});

const lootAwaitingPickupRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/AwaitingPickup",
  component: () => <Navigate to="/loot-tracker/BuyLog/ReadyForPickup" replace />,
});

const lootSafeCashLogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/SafeCashLog",
  component: LootSafeCashLogPage,
});

const lootCompletedBuysRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/CompletedBuys",
  component: LootCompletedBuysPage,
});
const lootBuyCashLogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/loot-tracker/SafeCashLog/Buy/$buyId',
  component: LinkedBuyCashLogPage,
});
const lootBuyDetailRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/loot-tracker/BuyLog/Entry/$buyId',
  validateSearch: (search: Record<string, unknown>): { from?: 'cash-log' | 'dashboard' } => ({ from: search.from === 'cash-log' || search.from === 'dashboard' ? search.from : undefined }),
  component: LootBuyDetailPage,
});
const lootBuyCashEntryRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: '/loot-tracker/SafeCashLog/Buy/$buyId/Entry/$entryId',
  component: LinkedBuyCashLogPage,
});

const lootActivityLogRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/ActivityLog",
  component: LootActivityLogPage,
});

const lootLegacyRedirectRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/loot-tracker/$legacyPath",
  component: LootLegacyRedirectPage,
});

// --------------------
// Route tree
// --------------------
const lootOnTheSpotRoute = createRoute({ getParentRoute: () => rootRoute, path: '/loot-tracker/OnTheSpot', component: OnTheSpotEntryPage });

const routeTree = rootRoute.addChildren([
  createRoute({ getParentRoute: () => rootRoute, path: '/sell', component: SellerTabletPage }),
  lootOnTheSpotRoute,
  dashboardRoute,
  optionsRoute,
  prizingRoute,
  cashCalculatorRoute,
  cardShowDealDeskRoute,
  setSymbolsRoute,
  pokemonSetSymbolsRoute,
  mtgSetSymbolsRoute,
  timerControllerRoute,
  reservationsRoute,
  infoHubRoute,
  accountRoute,
  eventRegistrationRoute,
  adminControlsRoute,
  lootTrackerRoute,
  lootCustomerPortalRoute,
  lootNewBuyEntryRoute,
  lootBuyLogRoute,
  lootNotStartedRoute,
  lootInProgressLogRoute,
  lootNeedsPaymentRoute,
  lootCancelledRoute,
  lootReadyForPickupRoute,
  lootCompletedBuysRoute,
  lootWorkInProgressRoute,
  lootBuyWorkspaceRoute,
  lootCustomersRoute,
  lootAwaitingPickupRoute,
  lootSafeCashLogRoute,
  lootBuyCashLogRoute,
  lootBuyCashEntryRoute,
  lootBuyDetailRoute,
  lootActivityLogRoute,
  lootLegacyRedirectRoute,
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
