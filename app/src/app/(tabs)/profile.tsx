// Onglet « Profil » : ma carte, modifier, mises à jour, version, déconnexion
import * as Application from 'expo-application';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { ProfileCard } from '@/components/ProfileCard';
import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, radius, spacing } from '@/lib/theme';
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
        <Text style={styles.h1}>Mon profil</Text>

        {incomplete ? (
          <Pressable style={styles.banner} onPress={() => router.push('/profile/edit')}>
            <Text style={styles.bannerTitle}>Complète ton profil ✍️</Text>
            <Text style={styles.bannerText}>
              Ajoute au moins une photo et ton prénom : les orgas regardent ton profil avant de t’accepter dans leur
              fête.
            </Text>
            <Text style={styles.bannerLink}>Compléter maintenant →</Text>
          </Pressable>
        ) : null}

        {stats ? (
          <View style={[styles.cardBox, { height: cardHeight }]}>
            <ProfileCard profile={stats} />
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
          <Pressable onPress={() => userId && router.push(`/user/${userId}`)}>
            <Text style={styles.link}>Voir mon profil public et mes avis →</Text>
          </Pressable>
        ) : null}

        <View style={styles.actions}>
          <Button title="Modifier mon profil" onPress={() => router.push('/profile/edit')} />
          <Button title="Rechercher une mise à jour" variant="secondary" onPress={onCheckUpdate} loading={checkingUpdate} />
          <Button title="Se déconnecter" variant="ghost" onPress={onSignOut} />
        </View>

        <Text style={styles.version}>{versionLabel()}</Text>
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.lg, paddingBottom: spacing.xxl },
  h1: { color: colors.text, fontSize: font.h1, fontWeight: '900' },
  banner: {
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.xs,
  },
  bannerTitle: { color: colors.text, fontSize: font.body + 1, fontWeight: '800' },
  bannerText: { color: colors.textMuted, fontSize: font.small, lineHeight: 19 },
  bannerLink: { color: colors.primary, fontSize: font.small, fontWeight: '800', marginTop: spacing.xs },
  cardBox: { width: '100%', borderRadius: radius.lg, overflow: 'hidden' },
  errorBox: { minHeight: 240 },
  link: { color: colors.accent, fontSize: font.body, fontWeight: '700', textAlign: 'center' },
  actions: { gap: spacing.md },
  version: { color: colors.textMuted, fontSize: font.small, textAlign: 'center' },
});
