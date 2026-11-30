// Écran « Découvrir » : pile de fêtes autour de moi
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import { PartyCard } from '@/components/PartyCard';
import { SwipeDeck } from '@/components/SwipeDeck';
import { Button, EmptyState, LaserLine, Loading, Screen } from '@/components/ui';
import { useFilters } from '@/lib/filters';
import { errorMessage } from '@/lib/format';
import { getCurrentCoords } from '@/lib/location';
import { supabase } from '@/lib/supabase';
import { colors, font, neonGlow, neonText, radius, spacing } from '@/lib/theme';
import type { DiscoverParty } from '@/lib/types';

const PAGE = 20;
const LOW_WATER = 3;

type LocState = 'loading' | 'denied' | 'ok';

export default function DiscoverScreen() {
  const router = useRouter();
  const [filters, , filtersLoaded] = useFilters();
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [locState, setLocState] = useState<LocState>('loading');
  const [parties, setParties] = useState<DiscoverParty[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const partiesRef = useRef<DiscoverParty[]>([]);
  partiesRef.current = parties;
  const swiped = useRef(new Set<string>());
  const fetching = useRef(false);
  const exhausted = useRef(false);
  const requestId = useRef(0);

  // Toast « Demande envoyée »
  const [toast, setToast] = useState<string | null>(null);
  const toastOpacity = useRef(new Animated.Value(0)).current;
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback(
    (msg: string) => {
      setToast(msg);
      if (toastTimer.current) clearTimeout(toastTimer.current);
      Animated.timing(toastOpacity, { toValue: 1, duration: 150, useNativeDriver: true }).start();
      toastTimer.current = setTimeout(() => {
        Animated.timing(toastOpacity, { toValue: 0, duration: 250, useNativeDriver: true }).start(() => setToast(null));
      }, 1600);
    },
    [toastOpacity],
  );

  useEffect(
    () => () => {
      if (toastTimer.current) clearTimeout(toastTimer.current);
    },
    [],
  );

  const locate = useCallback(async () => {
    setLocState('loading');
    const c = await getCurrentCoords();
    if (c) {
      setCoords(c);
      setLocState('ok');
    } else {
      setLocState('denied');
    }
  }, []);

  useEffect(() => {
    void locate();
  }, [locate]);

  const fetchParties = useCallback(
    async (reset: boolean) => {
      if (!coords) return;
      if (!reset && (fetching.current || exhausted.current)) return;
      const myId = ++requestId.current;
      fetching.current = true;
      if (reset) {
        setLoading(true);
        setLoadError(null);
        exhausted.current = false;
      }
      try {
        const { data, error } = await supabase.rpc('discover_parties', {
          p_lat: coords.lat,
          p_lng: coords.lng,
          p_radius_km: filters.radiusKm,
          p_types: filters.partyTypes.length > 0 ? filters.partyTypes : null,
          p_min_organizer_rating: filters.minOrganizerRating,
          p_limit: PAGE,
        });
        if (myId !== requestId.current) return; // réponse périmée (filtres changés entre-temps)
        if (error) throw error;
        const rows = ((data ?? []) as DiscoverParty[]).filter((p) => !swiped.current.has(p.id));
        if (reset) {
          setParties(rows);
          if (rows.length === 0) exhausted.current = true;
        } else {
          const ids = new Set(partiesRef.current.map((p) => p.id));
          const fresh = rows.filter((p) => !ids.has(p.id));
          if (fresh.length === 0) exhausted.current = true;
          else
            setParties((prev) => {
              const known = new Set(prev.map((p) => p.id));
              return [...prev, ...fresh.filter((p) => !known.has(p.id) && !swiped.current.has(p.id))];
            });
        }
      } catch (e) {
        if (myId !== requestId.current) return;
        if (reset) setLoadError(errorMessage(e));
        else Alert.alert('Oups', `Impossible de charger plus de fêtes : ${errorMessage(e)}`);
      } finally {
        if (myId === requestId.current) {
          fetching.current = false;
          setLoading(false);
        }
      }
    },
    [coords, filters],
  );

  // (Re)chargement quand la position ou les filtres changent
  useEffect(() => {
    if (!coords || !filtersLoaded) return;
    void fetchParties(true);
  }, [coords, filtersLoaded, fetchParties]);

  const onSwipe = useCallback(
    (party: DiscoverParty, liked: boolean) => {
      swiped.current.add(party.id);
      const remaining = partiesRef.current.filter((p) => p.id !== party.id).length;
      setParties((prev) => prev.filter((p) => p.id !== party.id));
      if (liked) showToast("Demande envoyée à l'orga 🎉");

      void (async () => {
        const { error } = await supabase.rpc('swipe_party', { p_party: party.id, p_liked: liked });
        if (error) {
          const msg = error.message ?? '';
          if (/party not open for applications/i.test(msg)) {
            Alert.alert(
              'Trop tard 😕',
              `« ${party.title} » n'accepte plus de candidatures (complète, close ou déjà commencée).`,
            );
          } else if (/application already rejected/i.test(msg)) {
            Alert.alert('Candidature refusée', `L'orga de « ${party.title} » a déjà refusé ta demande, tu ne peux pas re-candidater.`);
          } else if (/cannot swipe own party/i.test(msg)) {
            Alert.alert('C’est ta fête !', 'Tu ne peux pas candidater à une fête que tu organises.');
          } else {
            Alert.alert('Oups', `Ton choix n'a pas pu être enregistré : ${errorMessage(error)}`);
          }
          return;
        }
        if (remaining <= LOW_WATER) void fetchParties(false);
      })();
    },
    [fetchParties, showToast],
  );

  const openFilters = () => router.push('/filters');

  let body: React.ReactNode;
  if (locState === 'loading' || !filtersLoaded) {
    body = <Loading />;
  } else if (locState === 'denied') {
    body = (
      <EmptyState
        title="On a besoin de ta position"
        subtitle="Pour te montrer les fêtes autour de toi. Seule une distance approximative est utilisée, jamais ta position exacte."
      >
        <Button title="Réessayer" onPress={() => void locate()} />
      </EmptyState>
    );
  } else if (loading && parties.length === 0) {
    body = <Loading />;
  } else if (loadError && parties.length === 0) {
    body = (
      <EmptyState title="Impossible de charger les fêtes" subtitle={loadError}>
        <Button title="Réessayer" onPress={() => void fetchParties(true)} />
      </EmptyState>
    );
  } else {
    body = (
      <SwipeDeck
        items={parties}
        keyExtractor={(p) => p.id}
        renderCard={(p) => <PartyCard party={p} onPressInfo={() => router.push(`/party/${p.id}`)} />}
        onSwipe={onSwipe}
        empty={
          <EmptyState
            title="Plus aucune fête dans le coin"
            subtitle={`Rien d'autre dans un rayon de ${filters.radiusKm} km. Élargis ta zone ou change tes filtres.`}
          >
            <Button title="Élargir la zone" onPress={openFilters} />
            <Button title="Actualiser" variant="ghost" onPress={() => void fetchParties(true)} />
          </EmptyState>
        }
      />
    );
  }

  return (
    <Screen>
      <View style={styles.header}>
        <View>
          <Text style={styles.logo}>COOL</Text>
          <Text style={styles.kicker}>CE SOIR, PRÈS DE TOI</Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Filtres"
          onPress={openFilters}
          style={({ pressed }) => [styles.filterBtn, neonGlow(colors.accent, 0.5), pressed && { opacity: 0.7, transform: [{ scale: 0.96 }] }]}
        >
          <Ionicons name="options-outline" size={16} color={colors.accent} style={neonText(colors.accent)} />
          <Text style={styles.filterText}>FILTRES</Text>
        </Pressable>
      </View>
      <LaserLine style={styles.headerLaser} />

      <View style={{ flex: 1 }}>{body}</View>

      {toast ? (
        <Animated.View pointerEvents="none" style={[styles.toast, neonGlow(colors.like, 0.9), { opacity: toastOpacity }]}>
          <Ionicons name="checkmark-circle" size={18} color={colors.like} style={neonText(colors.like)} />
          <Text style={styles.toastText}>{toast}</Text>
        </Animated.View>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  logo: { color: colors.text, fontSize: font.h1, fontWeight: '900', letterSpacing: 6, ...neonText(colors.primary), textShadowRadius: 16 },
  kicker: { color: colors.accent, fontSize: 10, fontWeight: '900', letterSpacing: 3, marginTop: -2 },
  headerLaser: { marginHorizontal: spacing.lg, marginBottom: spacing.xs, opacity: 0.7 },
  filterBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bg,
    borderColor: colors.accent,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  filterText: { color: colors.accent, fontWeight: '900', fontSize: 11, letterSpacing: 2 },
  toast: {
    position: 'absolute',
    top: 80,
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    backgroundColor: colors.bg,
    borderColor: colors.like,
    borderWidth: 1.5,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  toastText: { color: colors.text, fontWeight: '800', fontSize: font.body, ...neonText(colors.like) },
});
