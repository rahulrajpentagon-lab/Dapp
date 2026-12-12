/** Ixoya dark-theme color tokens. */
export const colors = {
  bg: '#140910',
  elev: '#24151f',
  soft: '#311e2c',
  tint: '#1c1018',
  text: '#f8f2f6',
  muted: '#d5c6d0',
  softText: '#c0aeb8',
  heading: '#fff7fb',
  border: 'rgba(255,255,255,0.12)',
  plum: '#e7c3ea',
  plumMid: '#f0b6d4',
  plumSoft: '#3a2436',
  accent: '#ff6b86',
  accentBright: '#ff8da3',
  accentSoft: '#4a2432',
  accentText: '#ffc0cc',
  success: '#7ddeb0',
  successSoft: '#163528',
  warning: '#ffd27a',
  danger: '#ffb3c0',
  dangerSoft: '#4a1c28',
  white: '#ffffff',
  black: '#000000',
  overlay: 'rgba(0,0,0,0.55)',
} as const;

export const radius = {
  sm: 10,
  md: 14,
  lg: 18,
  xl: 28,
  pill: 999,
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
} as const;

export type Colors = typeof colors;
