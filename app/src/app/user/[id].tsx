// Profil public d'un·e utilisateur·rice + derniers avis reçus
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ProfileCard } from '@/components/ProfileCard';
import { Button, EmptyState, GlowCard, Loading, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, gradients, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { ProfileStats, Rating } from '@/lib/types';

type Tab = 'profile' | 'ratings';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

function Stars({ score }: { score: number }) {
  const s = Math.max(0, Math.min(5, Math.round(score)));
  return (
    <View style={styles.stars} accessible accessibilityLabel={`${s} étoiles sur 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Ionicons
          key={i}
          name={i < s ? 'star' : 'star-outline'}
          size={16}
          color={i < s ? colors.star : colors.border}
          style={i < s ? neonText(colors.star) : undefined}
        />
      ))}
    </View>
  );
}

function RatingRow({ rating }: { rating: Rating }) {
  const isOrga = rating.role === 'organizer';
  const roleColor = isOrga ? colors.secondary : colors.primary;
  return (
    <GlowCard color={roleColor} style={styles.rating}>
      <View style={styles.ratingHead}>
        <Stars score={rating.score} />
        <View style={[styles.roleBadge, { borderColor: roleColor, backgroundColor: roleColor + '1F' }]}>
          <Text style={[styles.roleText, { color: roleColor }]}>
            {(isOrga ? 'en tant qu’orga' : 'en tant que participant·e').toUpperCase()}
          </Text>
        </View>
      </View>
      {rating.comment?.trim() ? <Text style={styles.comment}>« {rating.comment.trim()} »</Text> : null}
      <Text style={styles.date}>{dateFmt.format(new Date(rating.created_at))}</Text>
    </GlowCard>
  );
}

export default function UserProfileScreen() {
  const params = useLocalSearchParams<{ id: string }>();
  const id = Array.isArray(params.id) ? params.id[0] : params.id;

  const [profile, setProfile] = useState<ProfileStats | null>(null);
  const [ratings, setRatings] = useState<Rating[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('profile');

  const load = useCallback(async (): Promise<string | null> => {
    if (!id) {
      setLoading(false);
      return null;
    }
    try {
      const [p, r] = await Promise.all([
        supabase.from('profile_stats').select('*').eq('id', id).maybeSingle(),
        supabase.from('ratings').select('*').eq('ratee_id', id).order('created_at', { ascending: false }).limit(10),
      ]);
      if (p.error) throw p.error;
      if (r.error) throw r.error;
      setProfile((p.data as ProfileStats | null) ?? null);
      setRatings((r.data as Rating[] | null) ?? []);
      setError(null);
    } catch (e) {
      const msg = errorMessage(e);
      setError(msg);
      return msg;
    } finally {
      setLoading(false);
    }
    return null;
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const onRefresh = async () => {
    setRefreshing(true);
    const err = await load();
    setRefreshing(false);
    if (err) Alert.alert('Oups', `Impossible de charger ce profil : ${err}`);
  };

  if (loading) {
    return (
      <Screen edges={['bottom']}>
        <Loading />
      </Screen>
    );
  }

  if (!profile) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title={error ? 'Impossible de charger ce profil' : 'Profil introuvable'} subtitle={error ?? 'Ce compte n’existe plus.'}>
          <Button title="Réessayer" variant="ghost" onPress={onRefresh} />
        </EmptyState>
      </Screen>
    );
  }

  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: profile.display_name || 'Profil' }} />

      <View style={styles.tabs}>
        <Pressable style={[styles.tab, tab === 'profile' && styles.tabActiveShell]} onPress={() => setTab('profile')}>
          {tab === 'profile' ? (
            <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.tabGradient]} />
          ) : null}
          <Ionicons name="person" size={14} color={tab === 'profile' ? colors.primaryText : colors.textMuted} />
          <Text style={[styles.tabText, tab === 'profile' && styles.tabTextActive]}>PROFIL</Text>
        </Pressable>
        <Pressable style={[styles.tab, tab === 'ratings' && styles.tabActiveShell]} onPress={() => setTab('ratings')}>
          {tab === 'ratings' ? (
            <LinearGradient colors={gradients.primary} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={[StyleSheet.absoluteFill, styles.tabGradient]} />
          ) : null}
          <Ionicons name="star" size={14} color={tab === 'ratings' ? colors.primaryText : colors.textMuted} />
          <Text style={[styles.tabText, tab === 'ratings' && styles.tabTextActive]}>
            AVIS{ratings.length > 0 ? ` (${ratings.length})` : ''}
          </Text>
        </Pressable>
      </View>

      {tab === 'profile' ? (
        <View style={{ flex: 1 }}>
          <ProfileCard profile={profile} compact={false} />
        </View>
      ) : (
        <FlatList
          data={ratings}
          keyExtractor={(r) => String(r.id)}
          renderItem={({ item }) => <RatingRow rating={item} />}
          contentContainerStyle={ratings.length === 0 ? { flexGrow: 1 } : styles.list}
          ItemSeparatorComponent={() => <View style={{ height: spacing.md }} />}
          ListHeaderComponent={
            ratings.length > 0 ? <Text style={styles.listHeader}>LES 10 DERNIERS AVIS REÇUS</Text> : undefined
          }
          ListEmptyComponent={
            <EmptyState title="Pas encore d’avis" subtitle="Les avis apparaissent après les fêtes, laissés par les orgas et les participant·es." />
          }
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={colors.primary} colors={[colors.primary]} />}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  tabs: {
    flexDirection: 'row',
    margin: spacing.md,
    backgroundColor: colors.surface,
    borderRadius: radius.pill,
    borderWidth: 1,
    borderColor: colors.secondary + '66',
    padding: 4,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    gap: 6,
    paddingVertical: spacing.sm,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActiveShell: { backgroundColor: colors.primary, ...neonGlow(colors.primary, 0.6) },
  tabGradient: { borderRadius: radius.pill },
  tabText: { color: colors.textMuted, fontWeight: '900', fontSize: font.small, letterSpacing: 2 },
  tabTextActive: { color: colors.primaryText },
  list: { padding: spacing.lg, paddingTop: spacing.sm },
  listHeader: { color: colors.accent, fontSize: 11, fontWeight: '900', letterSpacing: 3, marginBottom: spacing.md, ...neonText(colors.accent) },
  rating: { gap: spacing.sm },
  ratingHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  stars: { flexDirection: 'row', gap: 2 },
  roleBadge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  roleText: { fontSize: 9, fontWeight: '900', letterSpacing: 1 },
  comment: { color: colors.text, fontSize: font.body, lineHeight: 21, fontStyle: 'italic' },
  date: { color: colors.textMuted, fontSize: font.small },
});
