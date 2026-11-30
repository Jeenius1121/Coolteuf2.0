// Création d'une fête
import { useRouter } from 'expo-router';
import { Alert } from 'react-native';
import { PartyForm, type PartyFormValues } from '@/components/PartyForm';
import { Screen } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/format';
import { supabase } from '@/lib/supabase';

export default function NewPartyScreen() {
  const { userId } = useAuth();
  const router = useRouter();

  const create = async (v: PartyFormValues) => {
    if (!userId) throw new Error('Tu dois être connecté·e pour créer une fête.');

    const { data, error } = await supabase
      .from('parties')
      .insert({
        creator_id: userId,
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
      .select('id')
      .single();
    if (error) throw error;
    const id = (data as { id: string }).id;

    // La ligne party_secrets est créée par un trigger : on la complète
    const { error: secretError } = await supabase
      .from('party_secrets')
      .update({
        address: v.address,
        exact_lat: v.exact_lat,
        exact_lng: v.exact_lng,
        private_details: v.private_details,
      })
      .eq('party_id', id);

    router.replace({ pathname: '/party/[id]', params: { id } });

    if (secretError) {
      Alert.alert(
        'Fête créée, mais…',
        `Les infos privées n'ont pas pu être enregistrées (${errorMessage(secretError)}). Tu peux les ajouter en modifiant la fête.`,
      );
    }
  };

  return (
    <Screen edges={['bottom']}>
      <PartyForm mode="create" submitLabel="🎉 Publier la fête" onSubmit={create} />
    </Screen>
  );
}
