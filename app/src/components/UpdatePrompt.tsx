// Popup « Nouvelle version disponible » : vérifie au démarrage et au retour au premier plan
// (au plus une fois toutes les 30 min), et sur demande depuis l'écran Profil.
import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LinearGradient } from 'expo-linear-gradient';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, AppState, Modal, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withRepeat, withTiming } from 'react-native-reanimated';
import { Button, NeonTitle } from '@/components/ui';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import {
  checkForUpdate,
  currentVersionLabel,
  downloadAndInstall,
  onManualUpdateCheck,
  updatesSupported,
  type UpdateInfo,
} from '@/lib/updater';

const DISMISSED_KEY = 'cool.update.dismissedBuild';
const AUTO_CHECK_INTERVAL_MS = 30 * 60 * 1000;

type Phase = 'idle' | 'downloading' | 'installing' | 'retry';

/** Icône centrale avec halo néon qui pulse doucement */
function PulsingIcon() {
  const pulse = useSharedValue(0);
  useEffect(() => {
    pulse.value = withRepeat(withTiming(1, { duration: 1400, easing: Easing.inOut(Easing.quad) }), -1, true);
  }, [pulse]);
  const haloStyle = useAnimatedStyle(() => ({
    opacity: 0.35 + pulse.value * 0.45,
    transform: [{ scale: 1 + pulse.value * 0.18 }],
  }));
  return (
    <View style={styles.iconWrap}>
      <Animated.View style={[styles.iconHalo, haloStyle]} />
      <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.iconCircle}>
        <Ionicons name="rocket" size={30} color={colors.primaryText} />
      </LinearGradient>
    </View>
  );
}

/** Barre de progression en dégradé laser ; balayage lumineux quand la progression est inconnue */
function ProgressBar({ pct }: { pct: number | null }) {
  const sweep = useSharedValue(0);
  const indeterminate = pct == null;
  useEffect(() => {
    if (indeterminate) {
      sweep.value = 0;
      sweep.value = withRepeat(withTiming(1, { duration: 1200, easing: Easing.inOut(Easing.ease) }), -1, false);
    }
  }, [indeterminate, sweep]);
  const sweepStyle = useAnimatedStyle(() => ({
    left: `${-40 + sweep.value * 140}%`,
  }));
  return (
    <View style={styles.progressTrack}>
      {indeterminate ? (
        <Animated.View style={[styles.progressSweep, sweepStyle]}>
          <LinearGradient colors={gradients.laser} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </Animated.View>
      ) : (
        <View style={[styles.progressFill, { width: `${Math.max(3, pct)}%` }]}>
          <LinearGradient colors={gradients.laser} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={StyleSheet.absoluteFill} />
        </View>
      )}
    </View>
  );
}

async function getDismissedBuild(): Promise<number | null> {
  try {
    const v = await AsyncStorage.getItem(DISMISSED_KEY);
    return v ? Number(v) : null;
  } catch {
    return null;
  }
}

export function UpdatePrompt() {
  const [info, setInfo] = useState<UpdateInfo | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0); // 0..1, ou -1 = indéterminé
  const lastAutoCheck = useRef(0);
  const checking = useRef(false);
  const busy = phase === 'downloading' || phase === 'installing';
  const busyRef = useRef(false);
  busyRef.current = busy;

  /** Affiche `found` sauf si un build plus récent (ou un téléchargement en cours) est déjà affiché. */
  const offer = useCallback((found: UpdateInfo) => {
    setInfo((cur) => {
      if (!cur) return found;
      if (busyRef.current || found.build <= cur.build) return cur;
      return found;
    });
  }, []);

  const autoCheck = useCallback(async () => {
    if (checking.current) return;
    const now = Date.now();
    if (now - lastAutoCheck.current < AUTO_CHECK_INTERVAL_MS) return;
    lastAutoCheck.current = now;
    checking.current = true;
    try {
      const found = await checkForUpdate();
      if (!found) return;
      const dismissed = await getDismissedBuild();
      if (dismissed === found.build) return; // l'utilisateur a dit « Plus tard » pour ce build
      offer(found);
    } catch {
      // vérification silencieuse : on ignore les erreurs réseau
    } finally {
      checking.current = false;
    }
  }, [offer]);

  const manualCheck = useCallback(async () => {
    if (!updatesSupported()) {
      Alert.alert('Mises à jour', 'Les mises à jour dans l’app ne sont disponibles que sur Android.');
      return;
    }
    try {
      const found = await checkForUpdate({ force: true });
      if (found) {
        if (busyRef.current) return; // une mise à jour est déjà en cours de téléchargement
        setPhase('idle');
        setInfo((cur) => (cur && cur.build > found.build ? cur : found));
      } else {
        Alert.alert('Tout est à jour ✨', `Tu as déjà la dernière version (${currentVersionLabel()}).`);
      }
    } catch (e) {
      Alert.alert('Oups', e instanceof Error ? e.message : 'Impossible de vérifier les mises à jour.');
    }
  }, []);

  useEffect(() => {
    autoCheck();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') autoCheck();
    });
    const unsubscribe = onManualUpdateCheck(manualCheck);
    return () => {
      sub.remove();
      unsubscribe();
    };
  }, [autoCheck, manualCheck]);

  const later = async () => {
    if (busy || !info) return;
    try {
      await AsyncStorage.setItem(DISMISSED_KEY, String(info.build));
    } catch {
      // pas grave
    }
    setInfo(null);
    setPhase('idle');
  };

  const update = async () => {
    if (!info || busy) return;
    setPhase('downloading');
    setProgress(0);
    try {
      await downloadAndInstall(info, (f) => {
        setProgress(f);
        if (f >= 1) setPhase('installing');
      });
      // Si on revient ici, l'installeur a été fermé sans installer (annulé ou bloqué)
      setPhase('retry');
    } catch (e) {
      setPhase('idle');
      Alert.alert('Mise à jour impossible', e instanceof Error ? e.message : 'Une erreur est survenue.');
    }
  };

  if (!info) return null;

  const pct = progress >= 0 ? Math.round(progress * 100) : null;
  const primaryTitle =
    phase === 'downloading'
      ? pct != null
        ? `Téléchargement… ${pct} %`
        : 'Téléchargement…'
      : phase === 'installing'
        ? 'Ouverture de l’installeur…'
        : phase === 'retry'
          ? 'Relancer l’installation'
          : 'Mettre à jour';

  return (
    <Modal visible transparent animationType="fade" onRequestClose={later} statusBarTranslucent>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <LinearGradient colors={gradients.laser} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={styles.laserTop} />
          <PulsingIcon />
          <NeonTitle size={font.title + 2} style={styles.title}>
            NOUVELLE VERSION DISPONIBLE
          </NeonTitle>
          <Text style={styles.version}>
            {currentVersionLabel()} → <Text style={styles.versionNew}>{info.version}</Text>
          </Text>

          <ScrollView style={styles.notesBox} contentContainerStyle={{ padding: spacing.md }}>
            <Text style={styles.notesTitle}>QUOI DE NEUF ?</Text>
            <Text style={styles.notes}>{info.notes || 'Améliorations et corrections de bugs.'}</Text>
          </ScrollView>

          {busy ? <ProgressBar pct={pct} /> : null}

          <Text style={styles.hint}>
            {phase === 'retry'
              ? 'L’installation n’a pas abouti. Si Android te le demande, autorise Cool à « installer des applis inconnues », puis relance.'
              : 'La mise à jour s’installe par-dessus l’app : tu gardes ton compte et tes données. La première fois, Android peut te demander d’autoriser Cool à « installer des applis inconnues » — accepte puis reviens.'}
          </Text>

          <View style={styles.buttons}>
            <Button title={primaryTitle} onPress={update} loading={false} disabled={busy} />
            <Button title="Plus tard" variant="ghost" onPress={later} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(5,3,10,0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  card: {
    width: '100%',
    maxWidth: 420,
    maxHeight: '90%',
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.primary + 'AA',
    padding: spacing.xl,
    paddingTop: spacing.xl + spacing.sm,
    gap: spacing.md,
    overflow: 'hidden',
    ...neonGlow(colors.primary, 0.8),
  },
  laserTop: { position: 'absolute', top: 0, left: 0, right: 0, height: 2 },
  iconWrap: { alignSelf: 'center', width: 76, height: 76, alignItems: 'center', justifyContent: 'center' },
  iconHalo: {
    position: 'absolute',
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: 1.5,
    borderColor: colors.primary,
    backgroundColor: colors.primary + '22',
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { textAlign: 'center', letterSpacing: 3 },
  version: { color: colors.textMuted, fontSize: font.body, textAlign: 'center', letterSpacing: 0.5 },
  versionNew: { color: colors.accent, fontWeight: '800', ...neonText(colors.accent) },
  notesBox: {
    maxHeight: 200,
    backgroundColor: 'rgba(26,16,48,0.7)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.secondary + '66',
  },
  notesTitle: { color: colors.accent, fontSize: font.small, fontWeight: '900', letterSpacing: 2, marginBottom: spacing.xs },
  notes: { color: colors.text, fontSize: font.body, lineHeight: 21 },
  progressTrack: {
    height: 8,
    borderRadius: radius.pill,
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
    overflow: 'hidden',
  },
  progressFill: { height: '100%', borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.accent },
  progressSweep: { position: 'absolute', top: 0, bottom: 0, width: '40%', borderRadius: radius.pill, overflow: 'hidden' },
  hint: { color: colors.textMuted, fontSize: font.small, lineHeight: 18 },
  buttons: { gap: spacing.sm },
});
