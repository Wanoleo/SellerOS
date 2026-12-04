import { Platform, ViewStyle } from 'react-native';

/**
 * Cross-platform glassmorphism & smooth hover helpers.
 * - On Web: applies real CSS backdrop-filter blur + saturation + smooth 160ms transitions.
 * - On Android/iOS: degrades gracefully to crisp high-opacity translucent surfaces + specular borders.
 */

export const glassSurfaceLight: ViewStyle = Platform.select({
  web: {
    backgroundColor: 'rgba(246, 247, 250, 0.72)',
    borderColor: 'rgba(255, 255, 255, 0.85)',
    borderWidth: 1,
    backdropFilter: 'blur(20px) saturate(180%)',
    WebkitBackdropFilter: 'blur(20px) saturate(180%)',
    boxShadow: '0px 10px 30px rgba(15, 17, 21, 0.08), inset 0px 1px 0px rgba(255,255,255,0.9)',
  } as unknown as ViewStyle,
  default: {
    backgroundColor: 'rgba(245, 246, 249, 0.94)',
    borderColor: '#E4E7EE',
    borderWidth: 1,
    elevation: 6,
  },
});

export const glassCardSubtle: ViewStyle = Platform.select({
  web: {
    backgroundColor: 'rgba(245, 246, 249, 0.78)',
    borderColor: 'rgba(232, 235, 242, 0.95)',
    borderWidth: 1,
    backdropFilter: 'blur(14px) saturate(160%)',
    WebkitBackdropFilter: 'blur(14px) saturate(160%)',
    transitionProperty: 'transform, box-shadow, background-color, border-color',
    transitionDuration: '170ms',
    transitionTimingFunction: 'cubic-bezier(0.22, 1, 0.36, 1)',
  } as unknown as ViewStyle,
  default: {
    backgroundColor: '#F5F6F9',
    borderColor: '#ECEDF2',
    borderWidth: 1,
  },
});

export const glassCardHover: ViewStyle = Platform.select({
  web: {
    backgroundColor: 'rgba(255, 255, 255, 0.96)',
    borderColor: '#D0D5E2',
    transform: [{ translateY: -2 }],
    boxShadow: '0px 12px 26px rgba(15, 17, 21, 0.07)',
  } as unknown as ViewStyle,
  default: {},
});

export const glassPillOnDark: ViewStyle = Platform.select({
  web: {
    backgroundColor: 'rgba(255, 255, 255, 0.93)',
    borderColor: 'rgba(255, 255, 255, 0.98)',
    borderWidth: 1,
    backdropFilter: 'blur(12px)',
    WebkitBackdropFilter: 'blur(12px)',
    transitionProperty: 'transform, background-color, box-shadow',
    transitionDuration: '160ms',
  } as unknown as ViewStyle,
  default: {
    backgroundColor: '#F7F8FA',
  },
});

export const glassPillOnDarkHover: ViewStyle = Platform.select({
  web: {
    backgroundColor: '#FFFFFF',
    transform: [{ translateY: -1.5 }],
    boxShadow: '0px 8px 20px rgba(0, 0, 0, 0.28)',
  } as unknown as ViewStyle,
  default: {},
});

export const darkGlassChip: ViewStyle = Platform.select({
  web: {
    backgroundColor: 'rgba(255, 255, 255, 0.09)',
    borderColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: 1,
    backdropFilter: 'blur(10px)',
    WebkitBackdropFilter: 'blur(10px)',
  } as unknown as ViewStyle,
  default: {
    backgroundColor: '#1C2029',
    borderColor: '#2B303D',
    borderWidth: 1,
  },
});

export const buttonHoverLift: ViewStyle = Platform.select({
  web: {
    transform: [{ translateY: -1.5 }],
    boxShadow: '0px 10px 22px rgba(15, 17, 21, 0.16)',
  } as unknown as ViewStyle,
  default: {},
});
