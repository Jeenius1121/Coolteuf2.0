// Profil public d'un·e utilisateur·rice + derniers avis reçus
import { Stack, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, FlatList, Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { ProfileCard } from '@/components/ProfileCard';
import { Button, EmptyState, Loading, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, radius, spacing } from '@/lib/theme';
import type { ProfileStats, Rating } from '@/lib/types';

type Tab = 'profile' | 'ratings';

const dateFmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' });

function Stars({ score }: { score: number }) {
  const s = Math.max(0, Math.min(5, Math.round(score)));
  return (
    <Text style={styles.stars} accessibilityLabel={`${s} étoiles sur 5`}>
      {'★'.repeat(s)}
      <Text style={styles.starsOff}>{'★'.repeat(5 - s)}</Text>
    </Text>
  );
}

function RatingRow({ rating }: { rating: Rating }) {
  const isOrga = rating.role === 'organizer';
  return (
    <View style={styles.rating}>
      <View style={styles.ratingHead}>
        <Stars score={rating.score} />
        <View style={[styles.roleBadge, { borderColor: isOrga ? colors.secondary : colors.primary }]}>
          <Text style={[styles.roleText, { color: isOrga ? colors.secondary : colors.primary }]}>
            {isOrga ? 'en tant qu’orga' : 'en tant que participant·e'}
          </Text>
        </View>
      </View>
      {rating.comment?.trim() ? <Text style={styles.comment}>« {rating.comment.trim()} »</Text> : null}
      <Text style={styles.date}>{dateFmt.format(new Date(rating.created_at))}</Text>
    </View>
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
        <Pressable style={[styles.tab, tab === 'profile' && styles.tabActive]} onPress={() => setTab('profile')}>
          <Text style={[styles.tabText, tab === 'profile' && styles.tabTextActive]}>Profil</Text>
        </Pressable>
        <Pressable style={[styles.tab, tab === 'ratings' && styles.tabActive]} onPress={() => setTab('ratings')}>
          <Text style={[styles.tabText, tab === 'ratings' && styles.tabTextActive]}>
            Avis{ratings.length > 0 ? ` (${ratings.length})` : ''}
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
            ratings.length > 0 ? <Text style={styles.listHeader}>Les 10 derniers avis reçus</Text> : undefined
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
    borderColor: colors.border,
    padding: 4,
  },
  tab: { flex: 1, paddingVertical: spacing.sm, borderRadius: radius.pill, alignItems: 'center' },
  tabActive: { backgroundColor: colors.primary },
  tabText: { color: colors.textMuted, fontWeight: '700', fontSize: font.body },
  tabTextActive: { color: colors.primaryText },
  list: { padding: spacing.lg, paddingTop: spacing.sm },
  listHeader: { color: colors.textMuted, fontSize: font.small, fontWeight: '700', marginBottom: spacing.md },
  rating: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.lg,
    gap: spacing.sm,
  },
  ratingHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm, flexWrap: 'wrap' },
  stars: { color: colors.star, fontSize: 18, letterSpacing: 1 },
  starsOff: { color: colors.border },
  roleBadge: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: spacing.sm, paddingVertical: 2 },
  roleText: { fontSize: 11, fontWeight: '800' },
  comment: { color: colors.text, fontSize: font.body, lineHeight: 21, fontStyle: 'italic' },
  date: { color: colors.textMuted, fontSize: font.small },
});
