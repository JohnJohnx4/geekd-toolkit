import { createTheme } from "@mui/material/styles";

const pixel = '"Geist Pixel", monospace';

export const appTheme = createTheme({
  palette: {
    mode: "dark",
    primary: { main: "#46E83D", contrastText: "#00072A" },
    secondary: { main: "#67dbe2", contrastText: "#07150e" },
    background: { default: "#00072A", paper: "#13232d" },
    text: { primary: "#edf8f7", secondary: "#afc5ce" },
    divider: "#445d67",
    success: { main: "#63e99e" },
    warning: { main: "#ffd076" },
    error: { main: "#ff9191" },
    info: { main: "#83d8ff" },
  },
  shape: { borderRadius: 0 },
  typography: {
    fontFamily: "Arial, sans-serif",
    allVariants: { letterSpacing: 0 },
    h1: { fontFamily: pixel, fontSize: 30, fontWeight: 700, lineHeight: 1.25 },
    h2: { fontFamily: pixel, fontSize: 24, fontWeight: 700, lineHeight: 1.3 },
    h3: { fontFamily: pixel, fontSize: 20, fontWeight: 700, lineHeight: 1.3 },
    h4: { fontFamily: pixel, fontSize: 24, fontWeight: 700 },
    h5: { fontFamily: pixel, fontSize: 22, fontWeight: 700 },
    h6: { fontFamily: pixel, fontSize: 20, fontWeight: 700 },
    button: { fontFamily: pixel, fontSize: 16, fontWeight: 700, textTransform: "none" },
  },
  components: {
    MuiCssBaseline: { styleOverrides: {
      ":root": { colorScheme: "dark" },
      body: { minWidth: 320 },
      "*": { boxSizing: "border-box", scrollbarColor: "#526f7a #00072A" },
      "button, a, input, select, textarea": { WebkitTapHighlightColor: "transparent" },
      ":focus-visible": { outline: "2px solid #67dbe2", outlineOffset: 3 },
      "::selection": { background: "#46E83D", color: "#00072A" },
    } },
    MuiPaper: { styleOverrides: { root: {
      backgroundImage: "none", borderRadius: 0, border: "1px solid #445d67", boxShadow: "none",
    } } },
    MuiCard: { styleOverrides: { root: { border: "2px solid #67828c", boxShadow: "inset 0 0 0 3px #0a131c" } } },
    MuiButton: { defaultProps: { disableElevation: true }, styleOverrides: {
      root: { minHeight: 44, borderRadius: 0, boxShadow: "none", lineHeight: 1.25, padding: "8px 14px" },
      outlined: { borderWidth: 2, "&:hover": { borderWidth: 2 } },
      contained: { border: "2px solid transparent" },
    } },
    MuiIconButton: { styleOverrides: { root: { borderRadius: 2, minWidth: 44, minHeight: 44 } } },
    MuiMenuItem: { styleOverrides: { root: { minHeight: 44, whiteSpace: "normal", "&.Mui-selected": { backgroundColor: "#214936" } } } },
    MuiOutlinedInput: { styleOverrides: { root: { borderRadius: 0, backgroundColor: "#0c1922" }, notchedOutline: { borderColor: "#67828c" } } },
    MuiInputLabel: { styleOverrides: { root: { color: "#afc5ce" } } },
    MuiChip: { styleOverrides: { root: { borderRadius: 2 } } },
    MuiTab: { styleOverrides: { root: { fontFamily: pixel, fontSize: 16, minHeight: 48, textTransform: "none", "&.Mui-selected": { backgroundColor: "#1c3034" } } } },
    MuiTabs: { styleOverrides: { indicator: { height: 3 } } },
    MuiToggleButton: { styleOverrides: { root: { minHeight: 44, borderRadius: 0, fontFamily: pixel, "&.Mui-selected": { color: "#46E83D", backgroundColor: "#1c3034" } } } },
    MuiAccordion: { defaultProps: { disableGutters: true }, styleOverrides: { root: { borderRadius: "0 !important", "&:before": { display: "none" } } } },
    MuiTableCell: { styleOverrides: { head: { backgroundColor: "#070c18", color: "#afc5ce", fontFamily: pixel }, root: { borderColor: "#445d67" } } },
    MuiDialog: { styleOverrides: { paper: { border: "3px double #a9bfc5" } } },
    MuiDialogTitle: { styleOverrides: { root: { fontFamily: pixel, borderBottom: "2px solid #67dbe2" } } },
    MuiDialogActions: { styleOverrides: { root: { padding: 16, gap: 8, flexWrap: "wrap", backgroundColor: "#0c1922" } } },
    MuiAppBar: { styleOverrides: { root: { background: "#070c18", color: "#edf8f7", borderBottom: "2px solid #445d67" } } },
    MuiTooltip: { styleOverrides: { tooltip: { backgroundColor: "#edf8f7", color: "#070c18", fontSize: 12 } } },
  },
});

// Printed event sheets retain ink-friendly typography and colors.
export const printTheme = createTheme({
  palette: { mode: "light", primary: { main: "#00072a" }, background: { paper: "#fff" } },
  typography: { fontFamily: "Arial, sans-serif", h2: { fontSize: 24, fontWeight: 700 }, allVariants: { letterSpacing: 0 } },
  shape: { borderRadius: 0 },
});
