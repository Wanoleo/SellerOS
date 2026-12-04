import { Platform } from 'react-native';

const fontSans = Platform.select({
  ios: 'System',
  android: 'sans-serif',
  default:
    'Inter, -apple-system, BlinkMacSystemFont, "SF Pro Text", "Plus Jakarta Sans", system-ui, sans-serif',
});

export const colors = {
  bg: '#FFFFFF',
  tray: '#F5F6F9',
  surface: '#FFFFFF',
  surfaceMuted: '#F2F4F7',
  surfaceElevated: '#FFFFFF',

  ink: '#0F1115',
  inkSoft: '#1D2028',
  inkBorder: '#242936',
  inkChip: '#F7F8FA',

  border: '#ECEDF2',
  borderStrong: '#D9DCE5',

  textPrimary: '#0F1115',
  textSecondary: '#475467',
  textMuted: '#667085',
  textOnPrimary: '#FFFFFF',
  textOnDarkMuted: '#C2C8D6',

  indigo: '#0F1115',
  indigoPressed: '#252932',
  accentBlue: '#2B50D8',
  indigoBg: '#EBF1FF',
  indigoBorder: '#D4E1FF',

  emerald: '#067647',
  emeraldBg: '#E7F8EF',
  emeraldBorder: '#ABEFC6',

  amber: '#B54708',
  amberBg: '#FEF4E6',
  amberBorder: '#FEDF89',

  red: '#B42318',
  redBg: '#FEF3F2',
  redBorder: '#FECDCA',

  neutral: '#344054',
  neutralBg: '#EEF0F5',
  neutralBorder: '#E2E5EC',
} as const;

export const spacing = {
  xxs: 4,
  xs: 8,
  sm: 12,
  md: 16,
  screen: 20,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
  pill: 999,
} as const;

export const touchTarget = {
  minHeight: 44,
  minWidth: 44,
} as const;

export const typography = {
  balanceHero: {
    fontFamily: fontSans,
    fontSize: 26,
    lineHeight: 32,
    fontWeight: '700' as const,
    letterSpacing: -0.9,
    fontVariant: ['tabular-nums' as const],
  },
  heroTitle: {
    fontFamily: fontSans,
    fontSize: 19,
    lineHeight: 25,
    fontWeight: '700' as const,
    letterSpacing: -0.5,
  },
  screenTitle: {
    fontFamily: fontSans,
    fontSize: 16,
    lineHeight: 20,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
  },
  sectionTitle: {
    fontFamily: fontSans,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '700' as const,
    letterSpacing: -0.3,
  },
  cardTitle: {
    fontFamily: fontSans,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '600' as const,
    letterSpacing: -0.2,
  },
  body: {
    fontFamily: fontSans,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '400' as const,
  },
  bodyMedium: {
    fontFamily: fontSans,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500' as const,
  },
  caption: {
    fontFamily: fontSans,
    fontSize: 12,
    lineHeight: 17,
    fontWeight: '500' as const,
  },
  micro: {
    fontFamily: fontSans,
    fontSize: 11,
    lineHeight: 16,
    fontWeight: '500' as const,
  },
  metricValue: {
    fontFamily: fontSans,
    fontSize: 18,
    lineHeight: 23,
    fontWeight: '700' as const,
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums' as const],
  },
} as const;

export type SemanticTone = 'emerald' | 'amber' | 'red' | 'indigo' | 'neutral';

export const toneStyles: Record<
  SemanticTone,
  { bg: string; border: string; text: string }
> = {
  emerald: {
    bg: colors.emeraldBg,
    border: colors.emeraldBorder,
    text: colors.emerald,
  },
  amber: {
    bg: colors.amberBg,
    border: colors.amberBorder,
    text: colors.amber,
  },
  red: {
    bg: colors.redBg,
    border: colors.redBorder,
    text: colors.red,
  },
  indigo: {
    bg: colors.indigoBg,
    border: colors.indigoBorder,
    text: colors.accentBlue,
  },
  neutral: {
    bg: colors.neutralBg,
    border: colors.neutralBorder,
    text: colors.neutral,
  },
};

const AVATAR_PALETTES = [
  { bg: '#EEF2FF', text: '#3730A3', border: '#C7D2FE' },
  { bg: '#ECFDF5', text: '#065F46', border: '#A7F3D0' },
  { bg: '#F0F9FF', text: '#075985', border: '#BAE6FD' },
  { bg: '#FAF5FF', text: '#6B21A8', border: '#E9D5FF' },
  { bg: '#FFF1F2', text: '#9F1239', border: '#FECDD3' },
] as const;

export function getAvatarPalette(seed: string): {
  bg: string;
  text: string;
  border: string;
} {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) | 0;
  }
  const index = Math.abs(hash) % AVATAR_PALETTES.length;
  return AVATAR_PALETTES[index] ?? AVATAR_PALETTES[0];
}
