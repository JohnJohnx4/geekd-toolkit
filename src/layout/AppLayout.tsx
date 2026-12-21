import { useEffect, useRef, useState, type ReactNode } from "react";
import { Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import {
  Box,
  Avatar,
  Button,
  CircularProgress,
  Container,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Paper,
  Stack,
  Typography,
} from "@mui/material";

import GeekLogo from "../assets/GEEKD-Logo-Primary.png";
import MenuIcon from "@mui/icons-material/Menu";
import CloseIcon from "@mui/icons-material/Close";
import HomeIcon from "@mui/icons-material/Home";
import PrizingIcon from "@mui/icons-material/EmojiEvents";
import SellOutlinedIcon from "@mui/icons-material/SellOutlined";
import MoneyIcon from "@mui/icons-material/Money";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHigh";
import TimerIcon from "@mui/icons-material/Timer";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import ArticleIcon from "@mui/icons-material/Article";
import PersonIcon from "@mui/icons-material/Person";
import EventNoteIcon from "@mui/icons-material/EventNote";
import InventoryIcon from "@mui/icons-material/Inventory2";
import AddCircleIcon from "@mui/icons-material/AddCircle";
import ListAltIcon from "@mui/icons-material/ListAlt";
import GroupsIcon from "@mui/icons-material/Groups";
import AccountBalanceIcon from "@mui/icons-material/AccountBalance";
import HistoryIcon from "@mui/icons-material/History";
import LocalShippingIcon from "@mui/icons-material/LocalShipping";
import AssignmentIndIcon from "@mui/icons-material/AssignmentInd";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import LogoutIcon from "@mui/icons-material/Logout";
import { EMPLOYEE_ROLE_OPTIONS } from "../pages/reservationSupabase";
import UnifiedLoginPanel from "../components/UnifiedLoginPanel";

import { useEmployeeAuth } from "../hooks/useEmployeeAuth";

const RESERVATION_PROFILE_REQUIRED_KEY =
  "geekd.reservations.profileRequired";

const SIDEBAR_WIDTH = 248;

type NavItem = {
  label: string;
  path: string;
  icon: typeof HomeIcon;
  end?: boolean;
  relatedPaths?: string[];
};

const toolkitItems: NavItem[] = [
  { label: "Dashboard", path: "/", icon: HomeIcon, end: true },
  { label: "Cash Calculator", path: "/cash-calculator", icon: MoneyIcon },
  { label: "Card Show Deal Desk", path: "/card-show-deal-desk", icon: SellOutlinedIcon },
  { label: "Event Registration", path: "/event-registration", icon: EventNoteIcon },
  { label: "Prizing Calculator", path: "/prizing", icon: PrizingIcon },
  { label: "Set Symbols", path: "/set-symbols", icon: AutoFixHighIcon },
  { label: "Timer Controller", path: "/timer-controller", icon: TimerIcon },
  { label: "Reservations", path: "/reservations", icon: EventAvailableIcon },
  { label: "Info Hub", path: "/info-hub", icon: ArticleIcon },
  { label: "Account", path: "/account", icon: PersonIcon },
  { label: "Admin Controls", path: "/admin-controls", icon: AdminPanelSettingsIcon },
];

const lootItems: NavItem[] = [
  { label: "Loot Dashboard", path: "/loot-tracker", icon: InventoryIcon, end: true },
  { label: "New Buy Entry", path: "/loot-tracker/NewBuyEntry", icon: AddCircleIcon },
  { label: "On-the-Spot Entry", path: "/loot-tracker/OnTheSpot", icon: MoneyIcon },
    { label: "Not Started", path: "/loot-tracker/BuyLog/NotStarted", icon: ListAltIcon },
    { label: "In Progress", path: "/loot-tracker/BuyLog/InProgress", icon: AssignmentIndIcon, relatedPaths: ["/loot-tracker/WorkInProgress"] },
    { label: "Needs Cash / Check", path: "/loot-tracker/BuyLog/NeedsPayment", icon: AccountBalanceIcon },
    { label: "Ready for Pickup", path: "/loot-tracker/BuyLog/ReadyForPickup", icon: LocalShippingIcon, relatedPaths: ["/loot-tracker/AwaitingPickup"] },
    { label: "Completed", path: "/loot-tracker/CompletedBuys", icon: HistoryIcon },
    { label: "Cancelled", path: "/loot-tracker/BuyLog/Cancelled", icon: HistoryIcon },
    { label: "All Buys", path: "/loot-tracker/BuyLog", icon: ListAltIcon, end: true, relatedPaths: ["/loot-tracker/BuyLog/Entry"] },
  { label: "Customers", path: "/loot-tracker/Customers", icon: GroupsIcon },
  {
    label: "Safe Cash Log",
    path: "/loot-tracker/SafeCashLog",
    icon: AccountBalanceIcon,
  },
  { label: "Activity Log", path: "/loot-tracker/ActivityLog", icon: HistoryIcon },
];

const buyIntakeAllowedLootPaths = new Set([
  "/loot-tracker/customer",
]);

const nativeLootRoutes = new Set([
  "/loot-tracker",
  "/loot-tracker/customer",
  "/loot-tracker/NewBuyEntry",
  "/loot-tracker/BuyLog",
  "/loot-tracker/WorkInProgress",
  "/loot-tracker/WorkInProgress/$buyId",
  "/loot-tracker/Customers",
  "/loot-tracker/AwaitingPickup",
  "/loot-tracker/SafeCashLog",
  "/loot-tracker/ActivityLog",
]);

export default function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const shellRef = useRef<HTMLDivElement>(null);
  const alignedNavigationGroups = useRef(new WeakMap<HTMLElement, string>());
  const isCustomerPortal = location.pathname.startsWith("/loot-tracker/customer");
  const {
    authSession,
    profile,
    loading,
    authLoading,
    logout,
  } = useEmployeeAuth();
  const isBuyIntakeOnly = Boolean(authSession && !loading && (!profile || !profile.is_active || profile.role === "guest"));
  const profileRoleLabel = profile?.role
    ? EMPLOYEE_ROLE_OPTIONS.find((option) => option.value === profile.role)?.label || profile.role.replace(/_/g, " ")
    : "Employee";

  useEffect(() => {
    let frame = 0;
    const revealActiveSection = (force = false) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        shellRef.current?.querySelectorAll<HTMLElement>('nav[aria-label="Main navigation"]').forEach((navigation) => {
          if (!navigation.clientHeight) return;
          const active = navigation.querySelector<HTMLElement>('[aria-current="page"]');
          if (!active) return;
          const section = active.closest<HTMLElement>('[data-nav-group]');
          if (!section) return;
          const group = section.dataset.navGroup!;
          if (!force && alignedNavigationGroups.current.get(navigation) === group) return;
          const heading = section.querySelector<HTMLElement>('[data-nav-heading]') || active;
          const bounds = navigation.getBoundingClientRect();
          const target = heading.getBoundingClientRect();
          // Anchor the section once, preserving manual scroll and sibling-page navigation.
          navigation.scrollTo({ top: Math.max(0, navigation.scrollTop + target.top - bounds.top), behavior: "instant" });
          alignedNavigationGroups.current.set(navigation, group);
        });
      });
    };
    revealActiveSection();
    const handleResize = () => revealActiveSection(true);
    window.addEventListener("resize", handleResize);
    return () => { cancelAnimationFrame(frame); window.removeEventListener("resize", handleResize); };
  }, [location.pathname, sidebarOpen, accountMenuOpen, loading, authSession?.user.id, profile?.role]);

  const handleNavigation = (link: string) => {
    setAccountMenuOpen(false);


    if (
      isBuyIntakeOnly &&
      !link.startsWith("/loot-tracker/customer") &&
      !buyIntakeAllowedLootPaths.has(link)
    ) {
      setSidebarOpen(false);
      return;
    }

    const profileRequired =
      window.localStorage.getItem(RESERVATION_PROFILE_REQUIRED_KEY) === "true";

    if (location.pathname === "/reservations" && profileRequired) {
      window.alert("Finish your reservation profile before leaving this page.");
      setSidebarOpen(false);
      return;
    }

    setSidebarOpen(false);

    if (nativeLootRoutes.has(link)) {
      navigate({ to: link });
      return;
    }

    navigate({ to: link });
  };

  const handleLogout = async () => {
    setSidebarOpen(false);
    setAccountMenuOpen(false);
    await logout();
  };

  const isActive = (item: NavItem): boolean =>
    Boolean(item.relatedPaths?.some((path) => location.pathname === path || location.pathname.startsWith(`${path}/`))) || (item.end
      ? location.pathname === item.path
      : location.pathname === item.path ||
        location.pathname.startsWith(`${item.path}/`));

  const renderNavItem = (item: NavItem): ReactNode => {
    const Icon = item.icon;
    const active = isActive(item);

    return (
      <Box key={item.path}>
      <Box
        component="button"
        type="button"
        onClick={() => handleNavigation(item.path)}
        aria-current={active ? "page" : undefined}
        sx={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          gap: 1.5,
          px: 2,
          py: 1.25,
          border: "1px solid",
          borderColor: "transparent",
          borderRadius: 1,
          bgcolor: active ? "#eef0f6" : "transparent",
          color: active ? "primary.main" : "text.secondary",
          cursor: "pointer",
          font: "inherit",
          textAlign: "left",
          transition: "background 140ms ease, color 140ms ease",
          "&:hover": {
            bgcolor: active ? "#e3e7ef" : "#f7f8fb",
            color: active ? "primary.main" : "text.primary",
          },
          "&:focus-visible": {
            outline: "2px solid",
            outlineColor: "secondary.main",
            outlineOffset: 2,
          },
        }}
      >
        <ListItemIcon sx={{ minWidth: 0, color: "inherit" }}>
          <Icon fontSize="small" />
        </ListItemIcon>
        <ListItemText
          primary={item.label}
          primaryTypographyProps={{
            fontSize: 13,
            fontFamily: "inherit",
            fontWeight: active ? 600 : 400,
          }}
        />
      </Box>
      </Box>
    );
  };

  const visibleLootItems = isBuyIntakeOnly
    ? lootItems.filter((item) => buyIntakeAllowedLootPaths.has(item.path))
    : lootItems;
  const currentPage = [...toolkitItems, ...lootItems]
    .filter(isActive)
    .sort((left, right) => right.path.length - left.path.length)[0]?.label || "Geek'd Toolkit";
  const navigationGroups = [
    { label: "", items: toolkitItems.filter((item) => item.path === "/") },
    { label: "Employee Tools", items: ["/reservations", "/info-hub", "/set-symbols"].flatMap((path) => toolkitItems.filter((item) => item.path === path)) },
    { label: "Lead Tools", items: toolkitItems.filter((item) => item.path === "/cash-calculator") },
    { label: "Event Tools", items: ["/timer-controller", "/event-registration", "/prizing"].flatMap((path) => toolkitItems.filter((item) => item.path === path)) },
    { label: "Card Supervisor Tools", items: [...visibleLootItems, ...toolkitItems.filter((item) => item.path === "/card-show-deal-desk")] },
    { label: "Account", items: toolkitItems.filter((item) => ["/account", "/admin-controls"].includes(item.path)) },
  ].filter((group) => !isBuyIntakeOnly || group.label === "Card Supervisor Tools")
    .map((group) => ({ ...group, items: isBuyIntakeOnly ? visibleLootItems : group.items }));

  const sidebar = (
    <Box
      sx={{
        width: SIDEBAR_WIDTH,
        height: "100%",
        bgcolor: "background.paper",
        color: "text.primary",
        display: "flex",
        flexDirection: "column",
        borderRight: "1px solid #e7e9f0",
      }}
    >
      <Box
        component="button"
        type="button"
        onClick={() => handleNavigation("/")}
        aria-label="Go to dashboard"
        sx={{
          p: 2.5,
          flexShrink: 0,
          border: 0,
          bgcolor: "transparent",
          cursor: "pointer",
          lineHeight: 0,
          borderBottom: "1px solid #e7e9f0",
        }}
      >
        <img src={GeekLogo} alt="GEEK'd" style={{ width: 98 }} />
      </Box>

      <Box component="nav" aria-label="Main navigation" sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 1.5, py: 2 }}>
        {navigationGroups.map((group, index) => (
          <Box key={group.label || "dashboard"} data-nav-group={group.label || 'dashboard'}>
            {index > 0 ? <Divider sx={{ borderColor: "divider", my: 2 }} /> : null}
            {group.label ? (
            <Typography
              component="h2"
              id={`nav-heading-${index}`}
              data-nav-heading
              sx={{
                display: "flex",
                alignItems: "center",
                width: "100%",
                textAlign: "left",
                fontFamily: "inherit",
                px: 2,
                py: 1,
                color: "text.secondary",
                fontSize: 11,
                fontWeight: 800,
                letterSpacing: 0,
                textTransform: "uppercase",
              }}
            >
              <Box component="span" sx={{ display: "flex", alignItems: "center", gap: 1 }}>
                {group.label}
                {group.items.some(isActive) ? (
                  <Box
                    component="span"
                    role="img"
                    aria-label="Contains current page"
                    sx={{ width: 7, height: 7, borderRadius: "50%", bgcolor: "secondary.main", flexShrink: 0 }}
                  />
                ) : null}
              </Box>
            </Typography>
            ) : null}
            <Stack id={`nav-section-${index}`} aria-labelledby={group.label ? `nav-heading-${index}` : undefined} spacing={0.5}>{group.items.map(renderNavItem)}</Stack>
          </Box>
        ))}
      </Box>

      {authSession ? (
        <Box sx={{ borderTop: "1px solid #e7e9f0", p: 1.5, flexShrink: 0 }}>
          <Box
            component="button"
            type="button"
            onClick={() => setAccountMenuOpen((open) => !open)}
            aria-expanded={accountMenuOpen}
            sx={{
              width: "100%",
              display: "flex",
              alignItems: "center",
              gap: 1.25,
              px: 1.5,
              py: 1.25,
              border: 0,
              borderRadius: 2,
              bgcolor: accountMenuOpen
                ? "#f1f3f7"
                : "transparent",
              color: "text.primary",
              cursor: "pointer",
              font: "inherit",
              textAlign: "left",
              "&:hover": { bgcolor: "#f1f3f7" },
              "&:focus-visible": {
                outline: "2px solid",
                outlineColor: "secondary.main",
                outlineOffset: 2,
              },
            }}
          >
            <PersonIcon fontSize="small" sx={{ color: 'text.secondary' }} />
            <Typography sx={{ fontSize: 13, fontWeight: 500 }}>Account options</Typography>
          </Box>

          {accountMenuOpen ? (
            <Button
              fullWidth
              startIcon={<LogoutIcon />}
              onClick={handleLogout}
              disabled={authLoading}
              sx={{
                mt: 1,
                justifyContent: "flex-start",
                color: "text.primary",
                borderColor: "divider",
                "&:hover": {
                  borderColor: "primary.main",
                  bgcolor: "#f1f3f7",
                },
              }}
              variant="outlined"
            >
              {authLoading ? "Logging out..." : "Log out"}
            </Button>
          ) : null}
        </Box>
      ) : null}
    </Box>
  );

  const loginScreen = (
    <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Container maxWidth="sm" sx={{ py: { xs: 4, md: 8 } }}>
        <UnifiedLoginPanel />
      </Container>
    </Box>
  );

  if (isCustomerPortal && (!authSession || isBuyIntakeOnly)) {
    return (
      <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
        <Box component="main" sx={{ minHeight: "100vh" }}>
          <Outlet />
        </Box>
      </Box>
    );
  }

  if (loading) {
    return (
      <Box sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
        <Container maxWidth="sm" sx={{ py: { xs: 4, md: 8 } }}>
          <Paper sx={{ p: 3 }}>
            <Stack direction="row" spacing={2} alignItems="center">
              <CircularProgress size={24} />
              <Typography>Checking employee login...</Typography>
            </Stack>
          </Paper>
        </Container>
      </Box>
    );
  }

  if (!authSession) {
    return loginScreen;
  }
  if (isBuyIntakeOnly) {
    return <Box sx={{ minHeight: '100vh', bgcolor: 'background.default' }}>
      <Container maxWidth="sm" sx={{ py: { xs: 4, md: 8 } }}>
        <Paper sx={{ p: 3 }}><Stack spacing={2}>
          <Typography variant="h1">Employee access required</Typography>
          <Typography color="text.secondary">This account does not have active employee access.</Typography>
          <Button variant="outlined" onClick={() => navigate({ to: '/loot-tracker/customer' })}>Open customer portal</Button>
          <Button disabled={authLoading} onClick={handleLogout}>Sign out</Button>
        </Stack></Paper>
      </Container>
    </Box>;
  }

  return (
    <Box ref={shellRef} sx={{ minHeight: "100vh", bgcolor: "background.default" }}>
      <Box
        sx={{
          display: { xs: "none", lg: "block" },
          position: "fixed",
          inset: "0 auto 0 0",
          width: SIDEBAR_WIDTH,
          zIndex: 1200,
        }}
      >
        {sidebar}
      </Box>

      <Box
        sx={{
          display: "flex",
          position: "sticky",
          top: 0,
          zIndex: 1200,
          height: 72,
          alignItems: "center",
          justifyContent: "space-between",
          px: { xs: 2, lg: 4 },
          ml: { xs: 0, lg: `${SIDEBAR_WIDTH}px` },
          bgcolor: "background.paper",
          color: "text.primary",
          borderBottom: "1px solid #e7e9f0",
        }}
      >
        <Box
          component="button"
          type="button"
          onClick={() => handleNavigation("/")}
          sx={{ p: 0, border: 0, bgcolor: "transparent", lineHeight: 0, display: { xs: "block", lg: "none" } }}
          aria-label="Go to dashboard"
        >
          <img src={GeekLogo} alt="GEEK'd" style={{ width: 76 }} />
        </Box>
        <Typography sx={{ display: { xs: "none", lg: "block" }, fontSize: 14, color: "text.secondary" }}>Workspace / <Box component="span" sx={{ color: "text.primary", fontWeight: 600 }}>{currentPage}</Box></Typography>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, ml: "auto" }}>
          <Button onClick={() => handleNavigation('/account')} sx={{ gap: 1.25, color: 'text.primary', minWidth: 0, px: 1 }} aria-label="Open account">
            <Avatar sx={{ width: 32, height: 32, fontSize: 12, bgcolor: '#eef0f6', color: 'primary.main' }}>{(profile?.display_name || 'E').slice(0, 1).toUpperCase()}</Avatar>
            <Box sx={{ textAlign: 'left', minWidth: 0, maxWidth: { xs: 130, sm: 240 } }}>
              <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>{profile?.display_name || 'Employee'}</Typography>
              <Typography noWrap sx={{ fontSize: 11, color: 'text.secondary' }}>{profileRoleLabel}</Typography>
            </Box>
          </Button>
        <IconButton aria-label="Open navigation" onClick={() => setSidebarOpen(true)} sx={{ display: { xs: "inline-flex", lg: "none" }, color: "text.secondary" }}>
          <MenuIcon />
        </IconButton>
        </Box>
      </Box>

      {sidebarOpen && (
        <Box
          sx={{
            display: { xs: "block", lg: "none" },
            position: "fixed",
            inset: 0,
            zIndex: 1300,
          }}
        >
          <Box
            onClick={() => setSidebarOpen(false)}
            sx={{ position: "absolute", inset: 0, bgcolor: "rgba(0,0,0,0.5)" }}
          />
          <Box
            sx={{
              position: "absolute",
              inset: "0 auto 0 0",
              width: SIDEBAR_WIDTH,
              maxWidth: "86vw",
            }}
          >
            {sidebar}
          </Box>
          <IconButton
            onClick={() => setSidebarOpen(false)}
            sx={{
              position: "absolute",
              top: 10,
              left: `min(${SIDEBAR_WIDTH + 8}px, calc(86vw + 8px))`,
              color: "text.primary",
              bgcolor: "rgba(0,0,0,0.35)",
              "&:hover": { bgcolor: "rgba(0,0,0,0.5)" },
            }}
            aria-label="Close navigation"
          >
            <CloseIcon />
          </IconButton>
        </Box>
      )}

      <Box
        component="main"
        sx={{
          minHeight: "calc(100dvh - 72px)",
          ml: { xs: 0, lg: `${SIDEBAR_WIDTH}px` },
        }}
      >
        <Outlet />
      </Box>
    </Box>
  );
}
