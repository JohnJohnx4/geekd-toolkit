import { useState } from "react";
import { Outlet, useLocation, useNavigate } from "@tanstack/react-router";
import {
  AppBar,
  Box,
  Chip,
  Divider,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Toolbar,
  Typography,
} from "@mui/material";

import GeekLogo from "../assets/GEEKD-Logo-Primary.png";
import MenuIcon from "@mui/icons-material/Menu";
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
import LogoutIcon from "@mui/icons-material/Logout";
import { useEmployeeAuth } from "../hooks/useEmployeeAuth";

const RESERVATION_PROFILE_REQUIRED_KEY =
  "geekd.reservations.profileRequired";

export default function AppLayout() {
  const navigate = useNavigate();
  const location = useLocation();
  const { authSession, profile, logout, authLoading } = useEmployeeAuth();

  const [anchorEl, setAnchorEl] = useState<null | HTMLElement>(null);
  const open = Boolean(anchorEl);

  const handleClick = (event: React.MouseEvent<HTMLButtonElement>) => {
    setAnchorEl(event.currentTarget);
  };

  const handleClose = () => {
    setAnchorEl(null);
  };

  const handleNavigation = (link: string) => {
    const profileRequired =
      window.localStorage.getItem(RESERVATION_PROFILE_REQUIRED_KEY) === "true";

    if (location.pathname === "/reservations" && profileRequired) {
      window.alert("Finish your reservation profile before leaving this page.");
      handleClose();
      return;
    }

    handleClose();
    navigate({ to: link });
  };

  return (
    <Box sx={{ pb: location.pathname === "/reservations" ? 0 : 7 }}>
      <AppBar position="sticky">
        <Toolbar>
          <Box
            component="button"
            type="button"
            onClick={() => handleNavigation("/")}
            sx={{
              p: 0,
              border: 0,
              bgcolor: "transparent",
              cursor: "pointer",
              lineHeight: 0,
            }}
            aria-label="Go home"
          >
            <img
              src={GeekLogo}
              style={{
                width: "72px",
              }}
            />
          </Box>

          <Stack direction="row" alignItems="center" spacing={{ xs: 0.75, sm: 1.5 }} sx={{ ml: "auto", minWidth: 0, pl: 1.5 }}>
            {authSession && profile ? (
              <>
                <Typography title={profile.display_name} noWrap sx={{ minWidth: 0, maxWidth: { xs: 100, sm: 220 }, fontWeight: 700, fontSize: { xs: "0.8rem", sm: "0.95rem" } }}>
                  {profile.display_name}
                </Typography>
                <Chip label={profile.is_admin ? "Admin" : "Employee"} size="small" sx={{ flexShrink: 0, height: 24, color: profile.is_admin ? "#050a2c" : "white", bgcolor: profile.is_admin ? "secondary.main" : "rgba(255,255,255,0.12)", "& .MuiChip-label": { px: 1, fontSize: "0.7rem", fontWeight: 700 } }} />
              </>
            ) : null}
            <IconButton id="app-menu-button" aria-label="Open navigation menu" aria-controls={open ? "basic-menu" : undefined} aria-haspopup="menu" aria-expanded={open} onClick={handleClick} sx={{ width: 44, height: 44, flexShrink: 0 }}>
              <MenuIcon color="secondary" />
            </IconButton>
            <Menu
              id="basic-menu"
              anchorEl={anchorEl}
              open={open}
              onClose={handleClose}
              slotProps={{
                list: {
                  "aria-labelledby": "app-menu-button",
                },
              }}
            >
              <MenuItem onClick={() => handleNavigation("/")}>
                <ListItemIcon>
                  <HomeIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Home</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/cash-calculator")}>
                <ListItemIcon>
                  <MoneyIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Cash Calculator</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/card-show-deal-desk")}>
                <ListItemIcon>
                  <SellOutlinedIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Card Show Deal Desk</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/prizing")}>
                <ListItemIcon>
                  <PrizingIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Prizing Calculator</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/set-symbols")}>
                <ListItemIcon>
                  <AutoFixHighIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Set Symbols</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/timer-controller")}>
                <ListItemIcon>
                  <TimerIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Timer Controller</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/reservations")}>
                <ListItemIcon>
                  <EventAvailableIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Reservations</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/event-registration")}>
                <ListItemIcon>
                  <EventNoteIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Event Registration</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/info-hub")}>
                <ListItemIcon>
                  <ArticleIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Info Hub</ListItemText>
              </MenuItem>
              <MenuItem onClick={() => handleNavigation("/account")}>
                <ListItemIcon>
                  <PersonIcon fontSize="small" />
                </ListItemIcon>
                <ListItemText>Account</ListItemText>
              </MenuItem>
              {authSession ? <Divider /> : null}
              {authSession ? (
                <MenuItem disabled={authLoading} sx={{ minHeight: 44 }} onClick={async () => {
                  try { await logout(); } catch { /* Local logout still completes when the server is unreachable. */ }
                  handleClose();
                }}>
                  <ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>
                  <ListItemText>{authLoading ? "Logging out..." : "Log Out"}</ListItemText>
                </MenuItem>
              ) : null}
            </Menu>
          </Stack>
        </Toolbar>
      </AppBar>

      <Outlet />
    </Box>
  );
}
