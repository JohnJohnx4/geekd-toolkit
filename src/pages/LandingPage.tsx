import { Box, Button, Container, Stack, Typography } from "@mui/material";
import { useNavigate } from "@tanstack/react-router";
import ArrowForwardIcon from "@mui/icons-material/ArrowForward";
import EventAvailableIcon from "@mui/icons-material/EventAvailable";
import Inventory2OutlinedIcon from "@mui/icons-material/Inventory2Outlined";
import PaymentsOutlinedIcon from "@mui/icons-material/PaymentsOutlined";
import TimerOutlinedIcon from "@mui/icons-material/TimerOutlined";
import EmojiEventsOutlinedIcon from "@mui/icons-material/EmojiEventsOutlined";
import ArticleOutlinedIcon from "@mui/icons-material/ArticleOutlined";
import EventNoteOutlinedIcon from "@mui/icons-material/EventNoteOutlined";
import StyleOutlinedIcon from "@mui/icons-material/StyleOutlined";
import SellOutlinedIcon from "@mui/icons-material/SellOutlined";
import { useEmployeeAuth } from "../hooks/useEmployeeAuth";

const tools = [
  { label: 'Request Product Holds', path: '/reservations', icon: EventAvailableIcon, color: '#00072A', background: '#eef0f6', group: 'Employee Tools' },
  { label: 'Info Hub', path: '/info-hub', icon: ArticleOutlinedIcon, color: '#287ba2', background: '#edf6fc', group: 'Employee Tools' },
  { label: 'Set Symbols', path: '/set-symbols', icon: StyleOutlinedIcon, color: '#138362', background: '#edf8f3', group: 'Employee Tools' },
  { label: 'Opening & Closing Procedures', path: '/cash-calculator', icon: PaymentsOutlinedIcon, color: '#138362', background: '#edf8f3', group: 'Lead Tools' },
  { label: 'Timer Controller', path: '/timer-controller', icon: TimerOutlinedIcon, color: '#287ba2', background: '#edf6fc', group: 'Event Tools' },
  { label: 'Event Registration', path: '/event-registration', icon: EventNoteOutlinedIcon, color: '#b66e30', background: '#fff5ed', group: 'Event Tools' },
  { label: 'Prizing Calculator', path: '/prizing', icon: EmojiEventsOutlinedIcon, color: '#aa536f', background: '#fceff4', group: 'Event Tools' },
  { label: 'Loot Dashboard', path: '/loot-tracker', icon: Inventory2OutlinedIcon, color: '#00072A', background: '#eef0f6', group: 'Card Supervisor Tools' },
  { label: 'Card Show Deal Desk', path: '/card-show-deal-desk', icon: SellOutlinedIcon, color: '#138362', background: '#edf8f3', group: 'Card Supervisor Tools' },
];

export default function LandingPage() {
  const navigate = useNavigate();
  const { profile } = useEmployeeAuth();
  return (
    <Container maxWidth="xl" sx={{ py: { xs: 3, md: 4 }, px: { md: 4 } }}>
      <Stack spacing={0.5} sx={{ mb: 4 }}>
        <Typography variant="h1">Geek'd Toolkit</Typography>
        <Typography color="text.secondary">Welcome back{profile?.display_name ? `, ${profile.display_name}` : ''}.</Typography>
      </Stack>
      <Stack spacing={3.5}>
        {['Employee Tools', 'Lead Tools', 'Event Tools', 'Card Supervisor Tools'].map(group => (
          <Box component="section" key={group}>
            <Typography component="h2" variant="subtitle1" sx={{ mb: 1.5 }}>{group}</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, gap: 2 }}>
              {tools.filter(tool => tool.group === group).map(({ label, path, icon: Icon, color, background }) => (
                <Button key={path} onClick={() => navigate({ to: path })} sx={{ textAlign: 'left', justifyContent: 'flex-start', gap: 2, p: 2.5, minHeight: 100, color: 'text.primary', bgcolor: 'background.paper', border: '1px solid', borderColor: 'divider', borderRadius: 1, '&:hover': { bgcolor: '#fafbfc', borderColor: '#a8afc4' } }}>
                  <Box sx={{ width: 46, height: 46, borderRadius: 1, display: 'grid', placeItems: 'center', flexShrink: 0, bgcolor: background, color }}><Icon sx={{ fontSize: 24 }} /></Box>
                  <Typography sx={{ flex: 1, fontWeight: 600 }}>{label}</Typography>
                  <ArrowForwardIcon sx={{ fontSize: 18, color: 'text.disabled', flexShrink: 0 }} />
                </Button>
              ))}
            </Box>
          </Box>
        ))}
      </Stack>
    </Container>
  );
}
