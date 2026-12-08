import { MD3DarkTheme } from 'react-native-paper';
import { Platform } from 'react-native';

export const expressiveColors = {
  primary: '#CFBCFF',
  onPrimary: '#291363',
  primaryContainer: '#493496',
  onPrimaryContainer: '#ECE4FF',
  secondary: '#CAC2DF',
  onSecondary: '#322C44',
  secondaryContainer: '#3A3450',
  onSecondaryContainer: '#E9E2FF',
  tertiary: '#FFB59D',
  onTertiary: '#4E1907',
  tertiaryContainer: '#6D2C16',
  onTertiaryContainer: '#FFDBD0',
  background: '#0E0E14',
  surface: '#13131B',
  surfaceVariant: '#29293A',
  onSurface: '#F2EFFA',
  onSurfaceVariant: '#BDBCD0',
  outline: '#8B899F',
  outlineVariant: '#3C3B50',
  error: '#FFB4AB',
  errorContainer: '#5C161B',
  onErrorContainer: '#FFDAD6',
  elevation: {
    level0: 'transparent',
    level1: '#181822',
    level2: '#1F1F2D',
    level3: '#29293A',
    level4: '#343449',
    level5: '#3E3E57',
  },
};

export const theme = {
  ...MD3DarkTheme,
  roundness: Platform.isTV ? 5 : 6,
  colors: {
    ...MD3DarkTheme.colors,
    ...expressiveColors,
  },
};
