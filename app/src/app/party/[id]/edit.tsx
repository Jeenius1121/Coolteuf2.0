// Modification d'une fête (réservée aux organisateurs)
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Alert, StyleSheet, Text, View } from 'react-native';
import { PartyForm, type PartyFormInitial, type PartyFormValues } from '@/components/PartyForm';
import { Button, EmptyState, GlowCard, Loading, Screen } from '@/components/ui';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';
import { colors, font, neonText, spacing } from '@/lib/theme';
import type { Party, PartySecrets, PartyStatus } from '@/lib/types';

export default function EditPartyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [party, setParty] = useState<Party | null>(null);
  const [initial, setInitial] = useState<PartyFormInitial | null>(null);
  const [loading, setLoading] = useState(true);
  const [forbidden, setForbidden] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [statusBusy, setStatusBusy] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const [{ data: org, error: orgErr }, { data: p, error: pErr }, { data: s, error: sErr }] = await Promise.all([
        supabase.rpc('is_organizer', { p_party: id }),
        supabase.from('parties').select('*').eq('id', id).maybeSingle(),
        supabase.from('party_secrets').select('*').eq('party_id', id).maybeSingle(),
      ]);
      if (orgErr) throw orgErr;
      if (pErr) throw pErr;
      if (sErr) throw sErr;
      if (!p) {
        setNotFound(true);
        return;
      }
      if (!org) {
        setForbidden(true);
        return;
      }
      const pp = p as Party;
      const ss = (s as PartySecrets | null) ?? null;
      setParty(pp);
      setInitial({
        photos: pp.photos ?? [],
        title: pp.title,
        description: pp.description,
        party_type: pp.party_type,
        starts_at: pp.starts_at,
        ends_at: pp.ends_at,
        max_guests: pp.max_guests,
        min_age: pp.min_age,
        city: pp.city,
        approx_lat: pp.approx_lat,
        approx_lng: pp.approx_lng,
        address: ss?.address ?? '',
        exact_lat: ss?.exact_lat ?? null,
        exact_lng: ss?.exact_lng ?? null,
        private_details: ss?.private_details ?? '',
      });
    } catch (e) {
      Alert.alert('Impossible de charger la fête', errorMessage(e));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const save = async (v: PartyFormValues) => {
    if (!id) return;
    const { error } = await supabase
      .from('parties')
      .update({
        title: v.title,
        description: v.description,
        party_type: v.party_type,
        photos: v.photos,
        city: v.city,
        approx_lat: v.lat,
        approx_lng: v.lng,
        starts_at: v.starts_at.toISOString(),
        ends_at: v.ends_at ? v.ends_at.toISOString() : null,
        max_guests: v.max_guests,
        min_age: v.min_age,
      })
      .eq('id', id);
    if (error) throw error;

    const { error: secretError } = await supabase
      .from('party_secrets')
      .update({
        address: v.address,
        exact_lat: v.exact_lat,
        exact_lng: v.exact_lng,
        private_details: v.private_details,
      })
      .eq('party_id', id);
    if (secretError) throw secretError;

    Alert.alert('C’est enregistré ✅', 'Ta fête est à jour.');
    router.back();
  };

  const setStatus = async (status: PartyStatus, done: string) => {
    if (!id) return;
    setStatusBusy(true);
    try {
      const { error } = await supabase.from('parties').update({ status }).eq('id', id);
      if (error) throw error;
      setParty((p) => (p ? { ...p, status } : p));
      Alert.alert(done);
      if (status === 'cancelled') router.back();
    } catch (e) {
      Alert.alert('Oups', errorMessage(e));
    } finally {
      setStatusBusy(false);
    }
  };

  const confirmCancel = () => {
    Alert.alert(
      'Annuler la fête ?',
      'La fête disparaîtra de la découverte et les participants verront qu’elle est annulée. Cette action est définitive.',
      [
        { text: 'Non, garder', style: 'cancel' },
        { text: 'Oui, annuler', style: 'destructive', onPress: () => setStatus('cancelled', 'Fête annulée.') },
      ],
    );
  };

  if (loading) {
    return (
      <Screen edges={['bottom']}>
        <Loading />
      </Screen>
    );
  }
  if (notFound) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title="Fête introuvable" subtitle="Elle a peut-être été supprimée." />
      </Screen>
    );
  }
  if (forbidden) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title="Accès refusé" subtitle="Seuls les organisateurs peuvent modifier cette fête." />
      </Screen>
    );
  }
  if (!party || !initial) {
    return (
      <Screen edges={['bottom']}>
        <EmptyState title="Impossible de charger la fête">
          <Button title="Réessayer" onPress={load} />
        </EmptyState>
      </Screen>
    );
  }

  const footer = (
    <GlowCard color={party.status === 'cancelled' ? colors.danger : colors.secondary} style={styles.manage}>
      <View style={styles.manageHead}>
        <Ionicons name="settings-outline" size={18} color={colors.secondary} />
        <Text style={styles.manageTitle}>GESTION</Text>
      </View>
      {party.status === 'cancelled' ? (
        <View style={styles.cancelledRow}>
          <Ionicons name="close-circle" size={18} color={colors.danger} />
          <Text style={styles.cancelled}>Cette fête est annulée.</Text>
        </View>
      ) : (
        <>
          {party.status === 'open' ? (
            <Button
              title="Clôturer les candidatures"
              variant="secondary"
              loading={statusBusy}
              onPress={() => setStatus('closed', 'Candidatures clôturées : la fête n’apparaît plus dans la découverte.')}
            />
          ) : (
            <Button
              title="Rouvrir les candidatures"
              variant="secondary"
              loading={statusBusy}
              onPress={() => setStatus('open', 'Candidatures rouvertes !')}
            />
          )}
          <Button title="Annuler la fête" variant="danger" disabled={statusBusy} onPress={confirmCancel} />
        </>
      )}
    </GlowCard>
  );

  return (
    <Screen edges={['bottom']}>
      <PartyForm mode="edit" initial={initial} submitLabel="Enregistrer les modifications" onSubmit={save} footer={footer} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  manage: { marginTop: spacing.xl, gap: spacing.md },
  manageHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  manageTitle: { color: colors.text, fontSize: font.body + 1, fontWeight: '900', letterSpacing: 3, ...neonText(colors.secondary) },
  cancelledRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  cancelled: { color: colors.danger, fontSize: font.body, fontWeight: '800' },
});
