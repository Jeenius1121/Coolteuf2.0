// Composants d'interface de base, partagés par tous les écrans
import type { ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, type Edge } from 'react-native-safe-area-context';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';

export function Screen({ children, edges = ['top'], style, background = true }: { children: ReactNode; edges?: Edge[]; style?: StyleProp<ViewStyle>; background?: boolean }) {
  return (
    <SafeAreaView edges={edges} style={[styles.screen, style]}>
      {background ? <ClubBackground /> : null}
      {children}
    </SafeAreaView>
  );
}

type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

/** Bouton néon : dégradé magenta→violet avec halo (primary), contour lumineux (ghost). */
export function Button({
  title,
  onPress,
  variant = 'primary',
  loading = false,
  disabled = false,
  style,
}: {
  title: string;
  onPress: () => void;
  variant?: ButtonVariant;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}) {
  const glowColor = variant === 'secondary' ? colors.secondary : variant === 'danger' ? colors.danger : variant === 'ghost' ? colors.accent : colors.primary;
  const press = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    onPress();
  };
  const content = loading ? (
    <ActivityIndicator color={colors.primaryText} />
  ) : (
    <Text style={[styles.buttonText, variant === 'ghost' && { color: colors.accent }]}>{title.toUpperCase()}</Text>
  );
  return (
    <Pressable
      accessibilityRole="button"
      onPress={press}
      disabled={disabled || loading}
      style={({ pressed }) => [
        styles.buttonShell,
        variant !== 'ghost' && !disabled && neonGlow(glowColor, 0.8),
        { opacity: disabled ? 0.4 : pressed ? 0.85 : 1, transform: [{ scale: pressed ? 0.97 : 1 }] },
        style,
      ]}
    >
      {variant === 'primary' ? (
        <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.button}>
          {content}
        </LinearGradient>
      ) : (
        <View
          style={[
            styles.button,
            variant === 'ghost'
              ? { borderWidth: 1.5, borderColor: colors.accent, backgroundColor: 'rgba(0,229,255,0.06)' }
              : { backgroundColor: glowColor },
          ]}
        >
          {content}
        </View>
      )}
    </Pressable>
  );
}

/** Titre néon (texte lumineux). */
export function NeonTitle({ children, color = colors.primary, size = font.h1, style }: { children: ReactNode; color?: string; size?: number; style?: StyleProp<TextStyle> }) {
  return <Text style={[{ color: colors.text, fontSize: size, fontWeight: '900', letterSpacing: 1 }, neonText(color), style]}>{children}</Text>;
}

/** Carte sombre avec liseré néon. */
export function GlowCard({ children, color = colors.secondary, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.glowCard, { borderColor: color + '88' }, neonGlow(color, 0.35), style]}>
      {children}
    </View>
  );
}

/** Fond d'écran club : noir avec halos colorés diffus. */
export function ClubBackground() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={['#1B0630', colors.bg, colors.bg]} style={StyleSheet.absoluteFill} />
      <View style={[styles.blob, { top: -120, left: -80, backgroundColor: 'rgba(255,43,214,0.18)' }]} />
      <View style={[styles.blob, { bottom: -140, right: -100, backgroundColor: 'rgba(0,229,255,0.12)' }]} />
    </View>
  );
}

export function TextField({ label, style, ...props }: TextInputProps & { label?: string }) {
  return (
    <View style={{ gap: spacing.xs }}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <TextInput placeholderTextColor={colors.textMuted} style={[styles.input, props.multiline && styles.inputMultiline, style]} {...props} />
    </View>
  );
}

export function Chip({ label, selected = false, onPress }: { label: string; selected?: boolean; onPress?: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={!onPress}
      style={[styles.chip, selected && [{ backgroundColor: 'rgba(255,43,214,0.18)', borderColor: colors.primary }, neonGlow(colors.primary, 0.4)]]}
    >
      <Text style={[styles.chipText, selected && { color: colors.primaryText }]}>{label}</Text>
    </Pressable>
  );
}

/** Pastille « Organisateur » (violette) */
export function OrganizerBadge() {
  return (
    <View style={[styles.badge, neonGlow(colors.secondary, 0.5)]}>
      <Text style={styles.badgeText}>ORGA</Text>
    </View>
  );
}

export function Loading() {
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.primary} size="large" />
    </View>
  );
}

export function EmptyState({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <View style={[styles.center, { padding: spacing.xl, gap: spacing.md }]}>
      <Text style={styles.emptyTitle}>{title}</Text>
      {subtitle ? <Text style={styles.emptySubtitle}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <Text style={styles.section}>{children}</Text>;
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  buttonShell: { borderRadius: radius.pill },
  button: { minHeight: 50, borderRadius: radius.pill, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.primaryText, fontSize: font.body, fontWeight: '800', letterSpacing: 1.5 },
  glowCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg },
  blob: { position: 'absolute', width: 320, height: 320, borderRadius: 160 },
  label: { color: colors.textMuted, fontSize: font.small, fontWeight: '600' },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: font.body,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  inputMultiline: { minHeight: 100, textAlignVertical: 'top' },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipText: { color: colors.text, fontSize: font.small, fontWeight: '600' },
  badge: { backgroundColor: colors.secondary, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800', letterSpacing: 0.5 },
  emptyTitle: { color: colors.text, fontSize: font.title, fontWeight: '700', textAlign: 'center' },
  emptySubtitle: { color: colors.textMuted, fontSize: font.body, textAlign: 'center' },
  section: { color: colors.text, fontSize: font.title, fontWeight: '800', marginTop: spacing.lg, marginBottom: spacing.sm },
});
