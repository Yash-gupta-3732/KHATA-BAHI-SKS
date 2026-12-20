import { Platform, TextStyle, ViewStyle } from 'react-native';

export const Palette = {
  // Core brand & canvas colors (Surya Jewellers Visiting Card Theme)
  ivoryBg: '#F4F7F8',
  cardBg: '#FFFFFF',
  ivorySurface: '#EBF0F2',
  ivoryBorder: '#D4DFE3',

  // Primary: Visiting Card Slate-Teal
  maroon: '#477785',
  maroonDark: '#305B68',
  maroonLight: '#5E8E9C',
  maroonTint: '#EBF2F4',

  // Accent: Visiting Card Gold
  gold: '#D9A438',
  goldDark: '#A6771A',
  goldLight: '#FCDC81',
  goldTint: '#FEF8E6',

  // Semantic ledger colors
  baakiRed: '#C62828',
  baakiRedTint: '#FDECEC',
  jamaGreen: '#1B7F4C',
  jamaGreenTint: '#EAF6EF',

  // Text & neutrals
  textPrimary: '#182328',
  textSecondary: '#4D6169',
  textMuted: '#7B8D94',
  white: '#FFFFFF',
  divider: '#E4ECEF',
  warning: '#C87619',
  warningTint: '#FEF4E6',
  overlay: 'rgba(24, 35, 40, 0.55)',
} as const;

export const Colors = {
  light: {
    text: Palette.textPrimary,
    background: Palette.ivoryBg,
    backgroundElement: Palette.ivorySurface,
    backgroundSelected: Palette.goldTint,
    textSecondary: Palette.textSecondary,
  },
  dark: {
    text: Palette.textPrimary,
    background: Palette.ivoryBg,
    backgroundElement: Palette.ivorySurface,
    backgroundSelected: Palette.goldTint,
    textSecondary: Palette.textSecondary,
  },
} as const;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
    serif: 'Georgia, "Times New Roman", serif',
    rounded: 'system-ui, sans-serif',
    mono: 'ui-monospace, SFMono-Regular, Menlo, monospace',
  },
});

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const Radii = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

export const Shadows: Record<'card' | 'floating', ViewStyle> = {
  card: Platform.select({
    ios: {
      shadowColor: '#182A30',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
    },
    android: {
      elevation: 2,
    },
    default: {
      shadowColor: '#182A30',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 8,
    },
  }) as ViewStyle,
  floating: Platform.select({
    ios: {
      shadowColor: '#305B68',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.22,
      shadowRadius: 12,
    },
    android: {
      elevation: 6,
    },
    default: {
      shadowColor: '#305B68',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.22,
      shadowRadius: 12,
    },
  }) as ViewStyle,
};

export const Typography: Record<'heroAmount' | 'title' | 'subtitle' | 'cardTitle' | 'body' | 'caption' | 'label', TextStyle> = {
  heroAmount: {
    fontSize: 30,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  title: {
    fontSize: 22,
    fontWeight: '700',
    color: Palette.textPrimary,
    letterSpacing: -0.2,
  },
  subtitle: {
    fontSize: 16,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: Palette.textPrimary,
  },
  body: {
    fontSize: 14,
    fontWeight: '500',
    color: Palette.textPrimary,
  },
  caption: {
    fontSize: 12,
    fontWeight: '500',
    color: Palette.textSecondary,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: Palette.textSecondary,
  },
};
