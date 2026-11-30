// Modifier mon profil : nom, date de naissance, ville, bio, photos, fêtes préférées, centres d'intérêt
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Button, Chip, Loading, Screen, SectionTitle, TextField } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { MAX_PHOTOS, PARTY_TYPES } from '@/lib/constants';
import { ageFrom, errorMessage } from '@/lib/format';
import { getCurrentCoords, reverseCity } from '@/lib/location';
import { pickImage, uploadImage } from '@/lib/photos';
import { supabase } from '@/lib/supabase';
import { colors, font, radius, spacing } from '@/lib/theme';

const MIN_AGE = 16;
const BIO_MAX = 500;
const MAX_INTERESTS = 15;
const INTEREST_MAX_LEN = 30;

/** Date locale -> 'YYYY-MM-DD' */
function toIsoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 'YYYY-MM-DD' -> Date locale (midi, pour éviter les décalages de fuseau) */
function fromIsoDate(s: string | null): Date | null {
  if (!s) return null;
  const [y, m, d] = s.split('-').map(Number);
  if (!y || !m || !d) return null;
  return new Date(y, m - 1, d, 12);
}

function formatBirthDate(s: string): string {
  const d = fromIsoDate(s);
  if (!d) return s;
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(d);
}

/** Date maximale autorisée : il faut avoir au moins 16 ans aujourd'hui */
function maxBirthDate(): Date {
  const now = new Date();
  return new Date(now.getFullYear() - MIN_AGE, now.getMonth(), now.getDate(), 12);
}

export default function EditProfileScreen() {
  const router = useRouter();
  const { userId, profile, refreshProfile } = useAuth();

  const [initialized, setInitialized] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [birthDate, setBirthDate] = useState<string | null>(null);
  const [city, setCity] = useState('');
  const [bio, setBio] = useState('');
  const [photos, setPhotos] = useState<string[]>([]);
  const [favTypes, setFavTypes] = useState<string[]>([]);
  const [interests, setInterests] = useState<string[]>([]);
  const [interestInput, setInterestInput] = useState('');

  const [showIosPicker, setShowIosPicker] = useState(false);
  const [locating, setLocating] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  // Pré-remplit le formulaire avec le profil actuel (une seule fois)
  useEffect(() => {
    if (initialized || !profile) return;
    setDisplayName(profile.display_name ?? '');
    setBirthDate(profile.birth_date);
    setCity(profile.city ?? '');
    setBio(profile.bio ?? '');
    setPhotos(profile.photos ?? []);
    setFavTypes(profile.favorite_party_types ?? []);
    setInterests(profile.interests ?? []);
    setInitialized(true);
  }, [profile, initialized]);

  // Si le profil n'est pas encore chargé, on tente de le recharger
  useEffect(() => {
    if (!profile && userId) refreshProfile();
  }, [profile, userId, refreshProfile]);

  if (!initialized) {
    return (
      <Screen edges={[]}>
        <Loading />
      </Screen>
    );
  }

  // --- Date de naissance ---
  const pickedDate = fromIsoDate(birthDate) ?? maxBirthDate();
  const onDatePicked = (d: Date) => {
    if (d > maxBirthDate()) {
      Alert.alert('Trop jeune 🙈', `Cool est réservé aux ${MIN_AGE} ans et plus.`);
      return;
    }
    setBirthDate(toIsoDate(d));
  };
  const openDatePicker = () => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: pickedDate,
        mode: 'date',
        maximumDate: maxBirthDate(),
        minimumDate: new Date(1920, 0, 1),
        onValueChange: (_e, d) => onDatePicked(d),
      });
    } else {
      setShowIosPicker((v) => !v);
    }
  };

  // --- Ville ---
  const fillCityFromPosition = async () => {
    setLocating(true);
    try {
      const coords = await getCurrentCoords();
      if (!coords) {
        Alert.alert('Position indisponible', 'Autorise la localisation pour Cool dans les réglages, ou tape ta ville.');
        return;
      }
      const found = await reverseCity(coords.lat, coords.lng);
      if (found) setCity(found);
      else Alert.alert('Ville introuvable', 'On n’a pas réussi à trouver ta ville, tape-la à la main.');
    } catch (e) {
      Alert.alert('Oups', errorMessage(e));
    } finally {
      setLocating(false);
    }
  };

  // --- Photos ---
  const addPhoto = async () => {
    if (!userId || uploading) return;
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('Maximum atteint', `Tu peux mettre jusqu’à ${MAX_PHOTOS} photos.`);
      return;
    }
    try {
      const uri = await pickImage([3, 4]);
      if (!uri) return;
      setUploading(true);
      const url = await uploadImage('avatars', userId, uri);
      setPhotos((p) => [...p, url].slice(0, MAX_PHOTOS));
    } catch (e) {
      Alert.alert('Envoi de la photo impossible', errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const photoActions = (index: number) => {
    const buttons: { text: string; style?: 'cancel' | 'destructive'; onPress?: () => void }[] = [];
    if (index > 0) {
      buttons.push({
        text: 'Mettre en photo principale',
        onPress: () => setPhotos((p) => [p[index], ...p.filter((_, i) => i !== index)]),
      });
    }
    buttons.push({ text: 'Supprimer', style: 'destructive', onPress: () => setPhotos((p) => p.filter((_, i) => i !== index)) });
    buttons.push({ text: 'Annuler', style: 'cancel' });
    Alert.alert(index === 0 ? 'Photo principale' : 'Photo', undefined, buttons);
  };

  // --- Types de fêtes ---
  const toggleType = (value: string) =>
    setFavTypes((t) => (t.includes(value) ? t.filter((x) => x !== value) : [...t, value]));

  // --- Centres d'intérêt ---
  const addInterest = () => {
    const tag = interestInput.trim().replace(/\s+/g, ' ').slice(0, INTEREST_MAX_LEN);
    if (!tag) return;
    if (interests.some((i) => i.toLowerCase() === tag.toLowerCase())) {
      setInterestInput('');
      return;
    }
    if (interests.length >= MAX_INTERESTS) {
      Alert.alert('Maximum atteint', `${MAX_INTERESTS} centres d’intérêt maximum.`);
      return;
    }
    setInterests((i) => [...i, tag]);
    setInterestInput('');
  };

  // --- Enregistrer ---
  const save = async () => {
    if (!userId) return;
    const name = displayName.trim();
    if (name.length < 2) {
      Alert.alert('Oups', 'Ton prénom ou pseudo doit faire au moins 2 caractères.');
      return;
    }
    if (birthDate) {
      const age = ageFrom(birthDate);
      if (age == null || age < MIN_AGE) {
        Alert.alert('Oups', `Tu dois avoir au moins ${MIN_AGE} ans.`);
        return;
      }
    }
    if (uploading) {
      Alert.alert('Patiente', 'Une photo est encore en cours d’envoi.');
      return;
    }
    setSaving(true);
    try {
      const { error } = await supabase
        .from('profiles')
        .update({
          display_name: name,
          birth_date: birthDate,
          city: city.trim(),
          bio: bio.trim().slice(0, BIO_MAX),
          photos,
          favorite_party_types: favTypes,
          interests,
        })
        .eq('id', userId);
      if (error) throw error;
      await refreshProfile();
      router.back();
    } catch (e) {
      Alert.alert('Enregistrement impossible', errorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const age = ageFrom(birthDate);

  return (
    <Screen edges={['bottom']}>
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {/* Photos */}
          <SectionTitle>Mes photos</SectionTitle>
          <Text style={styles.help}>La première photo est ta photo principale. Touche une photo pour la gérer.</Text>
          <View style={styles.grid}>
            {photos.map((url, i) => (
              <Pressable key={`${url}-${i}`} style={styles.photoCell} onPress={() => photoActions(i)}>
                <Image source={{ uri: url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
                {i === 0 ? (
                  <View style={styles.mainBadge}>
                    <Text style={styles.mainBadgeText}>Principale</Text>
                  </View>
                ) : null}
                <Pressable
                  hitSlop={8}
                  style={styles.removeBtn}
                  onPress={() => setPhotos((p) => p.filter((_, j) => j !== i))}
                  accessibilityLabel="Supprimer la photo"
                >
                  <Text style={styles.removeBtnText}>✕</Text>
                </Pressable>
              </Pressable>
            ))}
            {photos.length < MAX_PHOTOS ? (
              <Pressable style={[styles.photoCell, styles.addCell]} onPress={addPhoto} disabled={uploading}>
                {uploading ? (
                  <ActivityIndicator color={colors.primary} />
                ) : (
                  <>
                    <Text style={styles.addPlus}>＋</Text>
                    <Text style={styles.addText}>Ajouter</Text>
                  </>
                )}
              </Pressable>
            ) : null}
          </View>

          {/* Infos */}
          <SectionTitle>Infos</SectionTitle>
          <View style={styles.fields}>
            <TextField
              label="Prénom ou pseudo"
              value={displayName}
              onChangeText={setDisplayName}
              maxLength={40}
              placeholder="Ex. Léa"
              autoCapitalize="words"
            />

            <View style={{ gap: spacing.xs }}>
              <Text style={styles.label}>Date de naissance</Text>
              <Pressable style={styles.selectBox} onPress={openDatePicker}>
                <Text style={birthDate ? styles.selectText : styles.placeholder}>
                  {birthDate ? `${formatBirthDate(birthDate)}${age != null ? ` · ${age} ans` : ''}` : 'Choisir ma date de naissance'}
                </Text>
                <Text style={styles.selectIcon}>📅</Text>
              </Pressable>
              <Text style={styles.help}>Seul ton âge est affiché. Il faut avoir {MIN_AGE} ans ou plus.</Text>
              {Platform.OS !== 'android' && showIosPicker ? (
                <DateTimePicker
                  value={pickedDate}
                  mode="date"
                  display="spinner"
                  maximumDate={maxBirthDate()}
                  minimumDate={new Date(1920, 0, 1)}
                  onValueChange={(_e, d) => onDatePicked(d)}
                />
              ) : null}
            </View>

            <View style={{ gap: spacing.xs }}>
              <TextField label="Ville" value={city} onChangeText={setCity} placeholder="Ex. Lyon" maxLength={60} />
              <Pressable onPress={fillCityFromPosition} disabled={locating} style={styles.inlineAction}>
                {locating ? <ActivityIndicator size="small" color={colors.accent} /> : null}
                <Text style={styles.inlineActionText}>📍 Utiliser ma position</Text>
              </Pressable>
            </View>

            <View style={{ gap: spacing.xs }}>
              <TextField
                label="Bio"
                value={bio}
                onChangeText={(t) => setBio(t.slice(0, BIO_MAX))}
                maxLength={BIO_MAX}
                multiline
                placeholder="Parle un peu de toi : ton style de soirée, ta musique, ton vibe…"
              />
              <Text style={[styles.counter, bio.length >= BIO_MAX && { color: colors.danger }]}>
                {bio.length}/{BIO_MAX}
              </Text>
            </View>
          </View>

          {/* Types de fêtes */}
          <SectionTitle>Mes fêtes préférées</SectionTitle>
          <View style={styles.chips}>
            {PARTY_TYPES.map((t) => (
              <Chip key={t.value} label={`${t.emoji} ${t.label}`} selected={favTypes.includes(t.value)} onPress={() => toggleType(t.value)} />
            ))}
          </View>

          {/* Centres d'intérêt */}
          <SectionTitle>Centres d’intérêt</SectionTitle>
          <View style={styles.interestRow}>
            <TextInput
              value={interestInput}
              onChangeText={setInterestInput}
              placeholder="Ex. house music, skate, cuisine…"
              placeholderTextColor={colors.textMuted}
              style={styles.interestInput}
              maxLength={INTEREST_MAX_LEN}
              returnKeyType="done"
              onSubmitEditing={addInterest}
              submitBehavior="submit"
            />
            <Pressable style={styles.addTagBtn} onPress={addInterest}>
              <Text style={styles.addTagText}>Ajouter</Text>
            </Pressable>
          </View>
          {interests.length > 0 ? (
            <View style={styles.chips}>
              {interests.map((tag) => (
                <Pressable key={tag} style={styles.tag} onPress={() => setInterests((i) => i.filter((x) => x !== tag))}>
                  <Text style={styles.tagText}>{tag}</Text>
                  <Text style={styles.tagRemove}>✕</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <Text style={styles.help}>Ajoute quelques tags pour que les orgas te connaissent mieux.</Text>
          )}

          <Button title="Enregistrer" onPress={save} loading={saving} disabled={uploading} style={{ marginTop: spacing.xl }} />
        </ScrollView>
      </KeyboardAvoidingView>
    </Screen>
  );
}

const CELL_GAP = spacing.sm;

const styles = StyleSheet.create({
  content: { padding: spacing.lg, paddingBottom: spacing.xxl * 2 },
  help: { color: colors.textMuted, fontSize: font.small, lineHeight: 18 },
  label: { color: colors.textMuted, fontSize: font.small, fontWeight: '600' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: CELL_GAP, marginTop: spacing.sm },
  photoCell: {
    width: '31.5%',
    aspectRatio: 3 / 4,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
    borderWidth: 1,
    borderColor: colors.border,
  },
  addCell: { alignItems: 'center', justifyContent: 'center', borderStyle: 'dashed', borderColor: colors.primary },
  addPlus: { color: colors.primary, fontSize: 28, fontWeight: '700' },
  addText: { color: colors.primary, fontSize: font.small, fontWeight: '700' },
  mainBadge: {
    position: 'absolute',
    left: 4,
    bottom: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  mainBadgeText: { color: colors.primaryText, fontSize: 10, fontWeight: '800' },
  removeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(5,3,10,0.75)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeBtnText: { color: colors.text, fontSize: 12, fontWeight: '800' },
  fields: { gap: spacing.lg },
  selectBox: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  selectText: { color: colors.text, fontSize: font.body },
  placeholder: { color: colors.textMuted, fontSize: font.body },
  selectIcon: { fontSize: 18 },
  inlineAction: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, alignSelf: 'flex-start', paddingVertical: spacing.xs },
  inlineActionText: { color: colors.accent, fontSize: font.body, fontWeight: '700' },
  counter: { color: colors.textMuted, fontSize: font.small, textAlign: 'right' },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  interestRow: { flexDirection: 'row', gap: spacing.sm, alignItems: 'center', marginBottom: spacing.md },
  interestInput: {
    flex: 1,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    color: colors.text,
    fontSize: font.body,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.md,
  },
  addTagBtn: {
    backgroundColor: colors.secondary,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
  },
  addTagText: { color: colors.primaryText, fontWeight: '700', fontSize: font.small },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    backgroundColor: colors.surfaceAlt,
    borderColor: colors.secondary,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
  },
  tagText: { color: colors.text, fontSize: font.small, fontWeight: '600' },
  tagRemove: { color: colors.textMuted, fontSize: 11, fontWeight: '800' },
});
