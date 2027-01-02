import {requestJson} from '../services/supabase/client';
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

import DarkLogo from "../assets/GEEKD-Logo.png";
import ChevronRightIcon from "@mui/icons-material/ChevronRight";
import MenuIcon from "@mui/icons-material/Menu";
import CloseIcon from "@mui/icons-material/Close";
import HomeIcon from "@mui/icons-material/HomeOutlined";
import PrizingIcon from "@mui/icons-material/EmojiEventsOutlined";
import SellOutlinedIcon from "@mui/icons-material/SellOutlined";
import MoneyIcon from "@mui/icons-material/MoneyOutlined";
import AutoFixHighIcon from "@mui/icons-material/AutoFixHighOutlined";
import TimerIcon from "@mui/icons-material/TimerOutlined";
import EventAvailableIcon from "@mui/icons-material/EventAvailableOutlined";
import ArticleIcon from "@mui/icons-material/ArticleOutlined";
import PersonIcon from "@mui/icons-material/PersonOutlined";
import EventNoteIcon from "@mui/icons-material/EventNoteOutlined";
import InventoryIcon from "@mui/icons-material/Inventory2Outlined";
import AddCircleIcon from "@mui/icons-material/AddCircleOutlined";
import GroupsIcon from "@mui/icons-material/GroupsOutlined";
import AccountBalanceIcon from "@mui/icons-material/AccountBalanceOutlined";
import HistoryIcon from "@mui/icons-material/History";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettingsOutlined";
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
  { label: "Opening & Closing Procedures", path: "/cash-calculator", icon: MoneyIcon },
  { label: "Card Show Deal Desk", path: "/card-show-deal-desk", icon: SellOutlinedIcon },
  { label: "Event Registration", path: "/event-registration", icon: EventNoteIcon },
  { label: "Prizing Calculator", path: "/prizing", icon: PrizingIcon },
  { label: "Set Symbols", path: "/set-symbols", icon: AutoFixHighIcon },
  { label: "Timer Controller", path: "/timer-controller", icon: TimerIcon },
  { label: "Request Product Holds", path: "/reservations", icon: EventAvailableIcon },
  { label: "Info Hub", path: "/info-hub", icon: ArticleIcon },
  { label: "Account", path: "/account", icon: PersonIcon },
  { label: "Admin Controls", path: "/admin-controls", icon: AdminPanelSettingsIcon },
];

const lootItems: NavItem[] = [
  { label: "Dashboard", path: "/loot-tracker", icon: InventoryIcon, end: true },
  { label: "Buy Intake", path: "/loot-tracker/NewBuyEntry", icon: AddCircleIcon },
  { label: "Buy Log", path: "/loot-tracker/BuyLog", icon: HistoryIcon, relatedPaths: ["/loot-tracker/WorkInProgress"] },
  {label:"Awaiting Pickup",path:"/loot-tracker/AwaitingPickup",icon:EventAvailableIcon,relatedPaths:["/loot-tracker/BuyLog/ReadyForPickup"]},
  {label:"Completed Buys",path:"/loot-tracker/CompletedBuys",icon:HistoryIcon},
  {label:"Employee Trades",path:"/loot-tracker/EmployeeTrades",icon:MoneyIcon},
  {label:"Consignment",path:"/loot-tracker/Consignment",icon:SellOutlinedIcon},
  {label:"Card Show",path:"/loot-tracker/CardShow",icon:EventNoteIcon},
  {label:"Singles Inventory",path:"/loot-tracker/SinglesInventory",icon:InventoryIcon},
  {label:"Analytics",path:"/loot-tracker/Analytics",icon:PrizingIcon},
  {label:"Activity Log",path:"/loot-tracker/ActivityLog",icon:HistoryIcon},
  { label: "Customers", path: "/loot-tracker/Customers", icon: GroupsIcon },
];
const safeLogItem: NavItem = {label:"Safe Log",path:"/loot-tracker/SafeCashLog",icon:AccountBalanceIcon};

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
  const [pickups,setPickups]=useState<number|null>(null);
  useEffect(()=>{
    if(!profile?.is_active||profile.role==='guest')return;
    let active=true;
    const refresh=()=>requestJson<number>('rpc/tracker_pickups',{method:'POST',body:'{}'}).then(n=>{if(active)setPickups(n);}).catch(()=>{if(active)setPickups(null);});
    void refresh();
    const timer=setInterval(refresh,60000);
    window.addEventListener('focus',refresh);
    return ()=>{active=false;clearInterval(timer);window.removeEventListener('focus',refresh);};
  },[profile?.is_active,profile?.role,location.pathname]);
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
          px: 1.75,
          minHeight: 44,
          py: 0.5,
          border: "1px solid",
          borderColor: "transparent",
          borderRadius: 1,
          bgcolor: active ? "#1a274a" : "transparent",
          color: active ? "#fff" : "#c4cde3",
          boxShadow: active ? "inset 3px 0 #46E83D" : "none",
          cursor: "pointer",
          font: "inherit",
          textAlign: "left",
          transition: "background 140ms ease, color 140ms ease",
          "&:hover": {
            bgcolor: active ? "#233255" : "#121c3c",
            color: "#fff",
          },
          "&:focus-visible": {
            outline: "2px solid",
            outlineColor: "secondary.main",
            outlineOffset: 2,
          },
        }}
      >
        <ListItemIcon sx={{ minWidth: 0, color: active ? "secondary.main" : "#9eabca" }}>
          <Icon fontSize="small" />
        </ListItemIcon>
        <ListItemText
          primary={item.label==='Awaiting Pickup'&&pickups!==null?item.label+' ('+pickups+')':item.label}
          primaryTypographyProps={{
            fontSize: 13,
            fontFamily: "inherit",
            fontWeight: active ? 600 : 400,
          }}
        />
      </Box>
      {item===safeLogItem && active && <Stack ml={3} gap={0.5}>
       {['Cash Logs','Safe Counts'].map((label,i)=>{
         const path=item.path+(i?'/Counts':'');
         return <Button key={label} onClick={()=>handleNavigation(path)} sx={{justifyContent:'flex-start',color:location.pathname===path?'secondary.main':'#c4cde3'}}>{label}</Button>;
       })}
      </Stack>}
      </Box>
    );
  };

  const visibleLootItems = isBuyIntakeOnly
    ? lootItems.filter((item) => buyIntakeAllowedLootPaths.has(item.path))
    : lootItems.filter(item=>!['Analytics','Activity Log'].includes(item.label)||profile?.role==='manager'||profile?.role==='super_admin');
  const currentPage = [...toolkitItems, ...lootItems, safeLogItem]
    .filter(isActive)
    .sort((left, right) => right.path.length - left.path.length)[0]?.label || "Geek'd Toolkit";
  const navigationGroups = [
    { label: "", items: toolkitItems.filter((item) => item.path === "/") },
    { label: "Employee Tools", items: ["/reservations", "/info-hub", "/set-symbols"].flatMap((path) => toolkitItems.filter((item) => item.path === path)) },
    { label: "Lead Tools", items: [...toolkitItems.filter((item) => item.path === "/cash-calculator"),safeLogItem] },
    { label: "Event Tools", items: ["/timer-controller", "/event-registration", "/prizing","/card-show-deal-desk"].flatMap((path) => toolkitItems.filter((item) => item.path === path)) },
    { label: "Card Supervisor Tools", items: [...visibleLootItems, safeLogItem] },
    { label: "Account", items: toolkitItems.filter((item) => item.path === '/account' || (profile?.is_admin && item.path === '/admin-controls')) },
  ].filter((group) => !isBuyIntakeOnly || group.label === "Card Supervisor Tools")
    .map((group) => ({ ...group, items: isBuyIntakeOnly ? visibleLootItems : group.items }));

  const sidebar = (
    <Box
      sx={{
        width: "100%",
        height: "100%",
        bgcolor: "primary.main",
        color: "#fff",
        display: "flex",
        flexDirection: "column",
        "& nav": { scrollbarColor: "#344065 transparent" },
        "& :focus-visible": { outlineColor: "secondary.main" },
      }}
    >
      <Box
        component="button"
        type="button"
        onClick={() => handleNavigation("/")}
        aria-label="Go to dashboard"
        sx={{
          px: 3, height: 64, display: "flex", alignItems: "center",
          flexShrink: 0,
          border: 0,
          bgcolor: "transparent",
          cursor: "pointer",
          lineHeight: 0,
          borderBottom: "1px solid #20294a",
        }}
      >
        <img src={DarkLogo} alt="GEEK'd" style={{ width: 96 }} />
      </Box>

      <Box component="nav" aria-label="Main navigation" sx={{ flex: 1, minHeight: 0, overflowY: "auto", px: 1.5, py: 2 }}>
        {navigationGroups.map((group, index) => (
          <Box key={group.label || "dashboard"} data-nav-group={group.label || 'dashboard'}>
            {index > 0 ? <Divider sx={{ borderColor: "#20294a", my: 1.5 }} /> : null}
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
                color: "#a0abc8",
                fontSize: 12,
                fontWeight: 600,
                letterSpacing: 0,
                textTransform: "none",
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
            <Stack id={`nav-section-${index}`} aria-labelledby={group.label ? `nav-heading-${index}` : undefined} spacing={0.25}>{group.items.map(renderNavItem)}</Stack>
          </Box>
        ))}
      </Box>

      {authSession ? (
        <Box sx={{ borderTop: "1px solid #20294a", p: 1.5, flexShrink: 0 }}>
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
              borderRadius: 1,
              bgcolor: accountMenuOpen
                ? "#192345"
                : "transparent",
              color: "#e3e8f5",
              cursor: "pointer",
              font: "inherit",
              textAlign: "left",
              "&:hover": { bgcolor: "#192345" },
              "&:focus-visible": {
                outline: "2px solid",
                outlineColor: "secondary.main",
                outlineOffset: 2,
              },
            }}
          >
            <PersonIcon fontSize="small" sx={{ color: '#b3bed9' }} />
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
                color: "#e3e8f5",
                borderColor: "#394362",
                "&:hover": {
                  borderColor: "#8e9bbe",
                  bgcolor: "#192345",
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
      <Container maxWidth="sm" sx={{ minHeight:"100dvh", display:"grid", alignContent:"center", py:4 }}>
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
              <Typography>Checking sign-in...</Typography>
            </Stack>
          </Paper>
        </Container>
      </Box>
    );
  }

  if (location.pathname === '/sell') {
    if (!authSession) return <Outlet />;
    return <Container maxWidth="sm" sx={{ py: 6 }}><Stack spacing={2}>
      <Typography variant="h1">Customer tablet</Typography>
      <Typography>Sign out before handing this device to a customer.</Typography>
      <Button variant="contained" disabled={authLoading} onClick={handleLogout}>Sign out on this device</Button>
      <Button onClick={() => navigate({ to: '/' })}>Go back</Button>
    </Stack></Container>;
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
          height: 64,
          alignItems: "center",
          justifyContent: "space-between",
          px: { xs: 2, lg: 4 },
          ml: { xs: 0, lg: `${SIDEBAR_WIDTH}px` },
          bgcolor: { xs:"primary.main", lg:"background.paper" },
          color: { xs:"#fff", lg:"text.primary" },
          borderBottom: "1px solid",
          borderColor: { xs:"primary.main", lg:"divider" },
        }}
      >
        <Box
          component="button"
          type="button"
          onClick={() => handleNavigation("/")}
          sx={{ p: 0, border: 0, bgcolor: "transparent", lineHeight: 0, display: { xs: "block", lg: "none" } }}
          aria-label="Go to dashboard"
        >
          <img src={DarkLogo} alt="GEEK'd" style={{ width: 76 }} />
        </Box>
        <Stack direction="row" alignItems="center" spacing={1} sx={{ display: { xs:"none",lg:"flex" } }}>
          <Typography color="text.secondary" variant="body2">{navigationGroups.find(group=>group.items.some(isActive))?.label || 'Toolkit'}</Typography>
          <ChevronRightIcon sx={{color:'text.disabled',fontSize:16}} />
          <Typography variant="body2" fontWeight={600}>{currentPage}</Typography>
        </Stack>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, minWidth: 0, ml: "auto" }}>
          <Button onClick={() => handleNavigation('/account')} sx={{ gap: 1.25, color: 'inherit', minWidth: 0, px: 1 }} aria-label="Open account">
            <Avatar sx={{ width: 32, height: 32, fontSize: 12, bgcolor: 'secondary.light', color: 'secondary.dark', fontWeight: 700 }}>{(profile?.display_name || 'E').slice(0, 1).toUpperCase()}</Avatar>
            <Box sx={{ textAlign: 'left', minWidth: 0, maxWidth: { xs: 130, sm: 240 } }}>
              <Typography noWrap sx={{ fontSize: 13, fontWeight: 600 }}>{profile?.display_name || 'Employee'}</Typography>
              <Typography noWrap sx={{ fontSize: 12, color: { xs:'#c4cde3',lg:'text.secondary' } }}>{profileRoleLabel}</Typography>
            </Box>
          </Button>
        <IconButton aria-label="Open navigation" onClick={() => setSidebarOpen(true)} sx={{ display: { xs: "inline-flex", lg: "none" }, color: "inherit" }}>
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
              color: "#fff",
              bgcolor: "primary.main",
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
          minHeight: "calc(100dvh - 64px)",
          ml: { xs: 0, lg: `${SIDEBAR_WIDTH}px` },
        }}
      >
        <Outlet />
      </Box>
    </Box>
  );
}
