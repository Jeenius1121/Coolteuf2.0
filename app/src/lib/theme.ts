// Thème "boîte de nuit" : noir profond, néons magenta / cyan / violet électrique
export const colors = {
  bg: '#05030A',          // noir club
  surface: '#0F0A1C',     // panneaux
  surfaceAlt: '#1A1030',
  border: '#2A1C4A',
  text: '#F7F2FF',
  textMuted: '#9A8FB8',
  primary: '#FF2BD6',     // magenta néon (actions principales, like)
  primaryText: '#FFFFFF',
  secondary: '#8B5CFF',   // violet électrique (organisateurs)
  accent: '#00E5FF',      // cyan néon (infos, distance, liens)
  like: '#39FF88',        // vert laser
  nope: '#FF3B5C',
  star: '#FFD23F',
  danger: '#FF3B5C',
} as const;

/** Halo lumineux façon néon (iOS shadow + elevation Android). */
export function neonGlow(color: string = colors.primary, intensity = 1) {
  return {
    shadowColor: color,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.9,
    shadowRadius: 12 * intensity,
    elevation: 10 * intensity,
  } as const;
}

/** Ombre de texte néon (à combiner avec color: <même couleur ou blanc>). */
export function neonText(color: string = colors.primary) {
  return {
    textShadowColor: color,
    textShadowOffset: { width: 0, height: 0 },
    textShadowRadius: 12,
  } as const;
}

/** Dégradés de référence (pour expo-linear-gradient). */
export const gradients = {
  primary: ['#FF2BD6', '#8B5CFF'] as const,       // magenta → violet
  laser: ['#00E5FF', '#8B5CFF', '#FF2BD6'] as const,
  cardFade: ['transparent', 'rgba(5,3,10,0.6)', '#05030A'] as const,
};

export const spacing = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 20, pill: 999 } as const;
export const font = { small: 13, body: 15, title: 20, h1: 30 } as const;
