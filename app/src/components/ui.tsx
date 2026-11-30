// Composants d'interface de base, partagés par tous les écrans
import { useState, type ReactNode } from 'react';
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

/** Carte sombre vitrée avec liseré néon. */
export function GlowCard({ children, color = colors.secondary, style }: { children: ReactNode; color?: string; style?: StyleProp<ViewStyle> }) {
  return (
    <View style={[styles.glowCard, { borderColor: color + '88' }, neonGlow(color, 0.35), style]}>
      <LinearGradient
        pointerEvents="none"
        colors={[color + '22', 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 0.6, y: 0.6 }}
        style={[StyleSheet.absoluteFill, { borderRadius: radius.lg }]}
      />
      {children}
    </View>
  );
}

/** Fine ligne laser lumineuse (séparateur / liseré). */
export function LaserLine({ style, colors: lineColors = gradients.laser }: { style?: StyleProp<ViewStyle>; colors?: readonly [string, string, ...string[]] }) {
  return (
    <View pointerEvents="none" style={[styles.laserWrap, { backgroundColor: lineColors[Math.floor(lineColors.length / 2)] }, neonGlow(lineColors[Math.floor(lineColors.length / 2)], 0.6), style]}>
      <LinearGradient colors={lineColors} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.laser} />
    </View>
  );
}

/** Fond d'écran club : noir avec halos colorés diffus. */
export function ClubBackground() {
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient colors={[colors.surfaceAlt, colors.bg, colors.bg]} locations={[0, 0.45, 1]} style={StyleSheet.absoluteFill} />
      {/* Halos diffus façon fumée de club éclairée par les spots */}
      <View style={[styles.blob, styles.blobLarge, { top: -180, left: -140, backgroundColor: colors.primary + '1F' }]} />
      <View style={[styles.blob, { top: -60, left: -40, backgroundColor: colors.primary + '14' }]} />
      <View style={[styles.blob, styles.blobLarge, { top: '35%', right: -220, backgroundColor: colors.secondary + '1A' }]} />
      <View style={[styles.blob, styles.blobLarge, { bottom: -200, left: -120, backgroundColor: colors.accent + '14' }]} />
      <View style={[styles.blob, { bottom: -80, right: -60, backgroundColor: colors.accent + '10' }]} />
    </View>
  );
}

export function TextField({ label, style, onFocus, onBlur, ...props }: TextInputProps & { label?: string }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ gap: spacing.xs }}>
      {label ? <Text style={[styles.label, focused && { color: colors.accent }]}>{label.toUpperCase()}</Text> : null}
      <TextInput
        placeholderTextColor={colors.textMuted}
        selectionColor={colors.primary}
        cursorColor={colors.primary}
        onFocus={(e) => {
          setFocused(true);
          onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        style={[styles.input, props.multiline && styles.inputMultiline, focused && [styles.inputFocused, neonGlow(colors.accent, 0.4)], style]}
        {...props}
      />
    </View>
  );
}

export function Chip({ label, selected = false, onPress, color = colors.primary }: { label: string; selected?: boolean; onPress?: () => void; color?: string }) {
  const press = onPress
    ? () => {
        Haptics.selectionAsync().catch(() => {});
        onPress();
      }
    : undefined;
  return (
    <Pressable
      onPress={press}
      disabled={!onPress}
      style={({ pressed }) => [
        styles.chip,
        selected && [{ backgroundColor: color + '2E', borderColor: color }, neonGlow(color, 0.4)],
        pressed && { transform: [{ scale: 0.96 }] },
      ]}
    >
      <Text style={[styles.chipText, selected && [{ color: colors.primaryText }, neonText(color)]]}>{label}</Text>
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
      <Text style={[styles.emptyTitle, neonText(colors.secondary)]}>{title}</Text>
      {subtitle ? <Text style={styles.emptySubtitle}>{subtitle}</Text> : null}
      {children}
    </View>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <View style={[styles.sectionTick, neonGlow(colors.primary, 0.6)]} />
      <Text style={[styles.section, neonText(colors.primary)]}>{typeof children === 'string' ? children.toUpperCase() : children}</Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bg },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  buttonShell: { borderRadius: radius.pill },
  button: { minHeight: 50, borderRadius: radius.pill, paddingHorizontal: spacing.xl, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: colors.primaryText, fontSize: font.body, fontWeight: '800', letterSpacing: 1.5 },
  glowCard: { backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, padding: spacing.lg, overflow: 'hidden' },
  blob: { position: 'absolute', width: 320, height: 320, borderRadius: 160 },
  blobLarge: { width: 460, height: 460, borderRadius: 230 },
  laserWrap: { height: 1.5, borderRadius: 1, alignSelf: 'stretch' },
  laser: { flex: 1, borderRadius: 1 },
  label: { color: colors.textMuted, fontSize: 11, fontWeight: '800', letterSpacing: 1.5 },
  input: {
    backgroundColor: colors.surface + 'CC',
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: font.body,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  inputMultiline: { minHeight: 100, textAlignVertical: 'top' },
  inputFocused: { borderColor: colors.accent, backgroundColor: colors.surface },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface + 'CC',
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  chipText: { color: colors.text, fontSize: font.small, fontWeight: '600' },
  badge: { backgroundColor: colors.secondary, borderRadius: radius.sm, paddingHorizontal: 6, paddingVertical: 2 },
  badgeText: { color: colors.primaryText, fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  emptyTitle: { color: colors.text, fontSize: font.title, fontWeight: '900', textAlign: 'center', letterSpacing: 0.5 },
  emptySubtitle: { color: colors.textMuted, fontSize: font.body, textAlign: 'center' },
  sectionRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.lg, marginBottom: spacing.sm },
  sectionTick: { width: 3, height: 18, borderRadius: 2, backgroundColor: colors.primary },
  section: { flexShrink: 1, color: colors.text, fontSize: font.body + 1, fontWeight: '900', letterSpacing: 2 },
});
