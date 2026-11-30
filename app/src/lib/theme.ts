// Thème sombre "soirée" partagé par tous les écrans
export const colors = {
  bg: '#0E0B16',
  surface: '#1A1526',
  surfaceAlt: '#241D35',
  border: '#2F2742',
  text: '#F5F3FA',
  textMuted: '#A49DB8',
  primary: '#FF3D7F',     // rose néon (like / actions principales)
  primaryText: '#FFFFFF',
  secondary: '#7C5CFF',   // violet (organisateur)
  like: '#2EE59D',
  nope: '#FF5A5F',
  star: '#FFC83D',
  danger: '#FF5A5F',
} as const;

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20, pill: 999 } as const;
export const font = { small: 13, body: 15, title: 20, h1: 28 } as const;
