// Onglet « Profil » : ma carte, modifier, mises à jour, version, déconnexion
import { Ionicons } from '@expo/vector-icons';
import * as Application from 'expo-application';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ProfileCard } from '@/components/ProfileCard';
import { Button, EmptyState, Loading, NeonTitle, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { ProfileStats } from '@/lib/types';
import { checkForUpdate, currentBuild, requestManualUpdateCheck, updatesSupported } from '@/lib/updater';

function versionLabel(): string {
  const build = Application.nativeBuildVersion || String(currentBuild());
  return `Version 1.0.${build}`;
}

export default function ProfileScreen() {
  const router = useRouter();
  const { userId, profile, signOut } = useAuth();
  const { width, height } = useWindowDimensions();
  const [stats, setStats] = useState<ProfileStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!userId) return;
    const { data, error: err } = await supabase.from('profile_stats').select('*').eq('id', userId).maybeSingle();
    if (err) {
      setError(errorMessage(err));
    } else {
      setError(null);
      setStats((data as ProfileStats | null) ?? null);
    }
    setLoading(false);
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const onRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const onCheckUpdate = async () => {
    if (checkingUpdate) return;
    setCheckingUpdate(true);
    try {
      const handled = await requestManualUpdateCheck();
      if (!handled) {
        // Pas de <UpdatePrompt /> monté : vérification directe
        if (!updatesSupported()) {
          Alert.alert('Mises à jour', 'Les mises à jour dans l’app ne sont disponibles que sur Android.');
          return;
        }
        const info = await checkForUpdate({ force: true });
        Alert.alert(
          info ? 'Nouvelle version disponible 🎉' : 'Tout est à jour ✨',
          info ? `La version ${info.version} est disponible.` : 'Tu as déjà la dernière version.',
        );
      }
    } catch (e) {
      Alert.alert('Oups', errorMessage(e));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const onSignOut = () => {
    Alert.alert('Se déconnecter ?', 'Tu pourras te reconnecter à tout moment.', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Se déconnecter',
        style: 'destructive',
        onPress: async () => {
          try {
            await signOut();
          } catch (e) {
            Alert.alert('Oups', errorMessage(e));
          }
        },
      },
    ]);
  };

  const source = stats ?? profile;
  const incomplete = !source || !source.display_name?.trim() || source.photos.length === 0;
  const cardWidth = width - spacing.lg * 2;
  const cardHeight = Math.min(cardWidth * (4 / 3), height * 0.62);

  if (loading && !stats) {
    return (
      <Screen>
        <Loading />
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
      >
        <View style={{ gap: spacing.xs }}>
          <Text style={styles.kicker}>TA CARTE D’ENTRÉE</Text>
          <NeonTitle style={styles.h1}>MON PROFIL</NeonTitle>
        </View>

        {incomplete ? (
          <Pressable style={({ pressed }) => [styles.banner, pressed && { opacity: 0.85 }]} onPress={() => router.push('/profile/edit')}>
            <View style={styles.bannerHead}>
              <Ionicons name="flash" size={16} color={colors.primary} />
              <Text style={styles.bannerTitle}>COMPLÈTE TON PROFIL</Text>
            </View>
            <Text style={styles.bannerText}>
              Ajoute au moins une photo et ton prénom : les orgas regardent ton profil avant de t’accepter dans leur
              fête.
            </Text>
            <View style={styles.bannerHead}>
              <Text style={styles.bannerLink}>COMPLÉTER MAINTENANT</Text>
              <Ionicons name="arrow-forward" size={14} color={colors.primary} />
            </View>
          </Pressable>
        ) : null}

        {stats ? (
          <View style={[styles.cardFrame, { height: cardHeight }]}>
            <LinearGradient colors={gradients.laser} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.cardBorder} />
            <View style={styles.cardBox}>
              <ProfileCard profile={stats} />
            </View>
          </View>
        ) : (
          <View style={styles.errorBox}>
            <EmptyState
              title={error ? 'Impossible de charger ton profil' : 'Profil introuvable'}
              subtitle={error ?? 'Tire vers le bas pour réessayer.'}
            >
              <Button title="Réessayer" variant="ghost" onPress={onRefresh} />
            </EmptyState>
          </View>
        )}

        {stats ? (
          <Pressable style={({ pressed }) => [styles.linkRow, pressed && { opacity: 0.7 }]} onPress={() => userId && router.push(`/user/${userId}`)}>
            <Ionicons name="eye-outline" size={16} color={colors.accent} />
            <Text style={styles.link}>Voir mon profil public et mes avis</Text>
            <Ionicons name="chevron-forward" size={16} color={colors.accent} />
          </Pressable>
        ) : null}

        <View style={styles.actions}>
          <Button title="Modifier mon profil" onPress={() => router.push('/profile/edit')} />
          <Button title="Rechercher une mise à jour" variant="secondary" onPress={onCheckUpdate} loading={checkingUpdate} />
          <Button title="Se déconnecter" variant="ghost" onPress={onSignOut} />
        </View>

        <View style={styles.footerLine} />
        <Text style={styles.version}>{versionLabel().toUpperCase()}</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  kicker: { color: colors.accent, fontSize: 11, fontWeight: '800', letterSpacing: 4, ...neonText(colors.accent) },
  h1: { letterSpacing: 4 },
  banner: {
    backgroundColor: colors.surface,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
    ...neonGlow(colors.primary, 0.5),
  },
  bannerHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  bannerTitle: { color: colors.text, fontSize: font.body, fontWeight: '900', letterSpacing: 2, ...neonText(colors.primary) },
  bannerText: { color: colors.textMuted, fontSize: font.small, lineHeight: 19 },
  bannerLink: { color: colors.primary, fontSize: font.small, fontWeight: '900', letterSpacing: 1.5 },
  cardFrame: { width: '100%', borderRadius: radius.lg + 2, padding: 1.5, ...neonGlow(colors.secondary, 0.7), backgroundColor: colors.bg },
  cardBorder: { ...StyleSheet.absoluteFill, borderRadius: radius.lg + 2 },
  cardBox: { flex: 1, borderRadius: radius.lg, overflow: 'hidden', backgroundColor: colors.bg },
  errorBox: { minHeight: 240 },
  linkRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  link: { color: colors.accent, fontSize: font.body, fontWeight: '700', ...neonText(colors.accent) },
  actions: { gap: spacing.md },
  footerLine: { height: 1, backgroundColor: colors.border, marginHorizontal: spacing.xxl },
  version: { color: colors.textMuted, fontSize: 11, fontWeight: '700', textAlign: 'center', letterSpacing: 3 },
});
