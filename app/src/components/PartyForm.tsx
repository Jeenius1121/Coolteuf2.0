// Formulaire réutilisable de création / modification d'une fête
import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { Image } from 'expo-image';
import * as Location from 'expo-location';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, Chip, TextField } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { MAX_PHOTOS, PARTY_TYPES } from '@/lib/constants';
import { errorMessage } from '@/lib/format';
import { getCurrentCoords, reverseCity } from '@/lib/location';
import { pickImage, uploadImage } from '@/lib/photos';
import { colors, font, radius, spacing } from '@/lib/theme';

/** Valeurs validées, prêtes à être enregistrées */
export interface PartyFormValues {
  photos: string[];
  title: string;
  description: string;
  party_type: string;
  starts_at: Date;
  ends_at: Date | null;
  max_guests: number;
  min_age: number | null;
  city: string;
  /** Position de la fête (envoyée en approx_lat/approx_lng ; le serveur arrondit) */
  lat: number;
  lng: number;
  /** Infos privées */
  address: string;
  exact_lat: number | null;
  exact_lng: number | null;
  private_details: string;
}

/** Valeurs initiales (mode modification) */
export interface PartyFormInitial {
  photos: string[];
  title: string;
  description: string;
  party_type: string;
  starts_at: string;
  ends_at: string | null;
  max_guests: number;
  min_age: number | null;
  city: string;
  approx_lat: number;
  approx_lng: number;
  address: string;
  exact_lat: number | null;
  exact_lng: number | null;
  private_details: string;
}

type Coords = { lat: number; lng: number };

function defaultStart(): Date {
  const d = new Date();
  d.setDate(d.getDate() + 1);
  d.setHours(22, 0, 0, 0);
  return d;
}

const dateLabelFmt = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
const timeLabelFmt = new Intl.DateTimeFormat('fr-FR', { hour: '2-digit', minute: '2-digit' });

type PickerTarget = { field: 'date' | 'start' | 'end'; mode: 'date' | 'time' };

export function PartyForm({
  mode,
  initial,
  submitLabel,
  onSubmit,
  footer,
}: {
  mode: 'create' | 'edit';
  initial?: PartyFormInitial;
  submitLabel: string;
  onSubmit: (values: PartyFormValues) => Promise<void>;
  footer?: ReactNode;
}) {
  const { userId } = useAuth();

  const [photos, setPhotos] = useState<string[]>(initial?.photos ?? []);
  const [uploading, setUploading] = useState(false);
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [partyType, setPartyType] = useState<string>(initial?.party_type ?? '');
  const [start, setStart] = useState<Date>(initial ? new Date(initial.starts_at) : defaultStart());
  const [end, setEnd] = useState<Date | null>(initial?.ends_at ? new Date(initial.ends_at) : null);
  const [maxGuests, setMaxGuests] = useState(initial ? String(initial.max_guests) : '');
  const [minAge, setMinAge] = useState(initial?.min_age != null ? String(initial.min_age) : '');
  const [city, setCity] = useState(initial?.city ?? '');
  const [address, setAddress] = useState(initial?.address ?? '');
  const [privateDetails, setPrivateDetails] = useState(initial?.private_details ?? '');
  // Coordonnées exactes connues (GPS ou déjà enregistrées) ; remises à zéro si l'adresse change
  const [exact, setExact] = useState<Coords | null>(
    initial?.exact_lat != null && initial?.exact_lng != null ? { lat: initial.exact_lat, lng: initial.exact_lng } : null,
  );
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [iosPicker, setIosPicker] = useState<PickerTarget | null>(null);

  // Position approximative actuelle (pré-remplissage de la ville en création)
  const deviceCoords = useRef<Coords | null>(null);
  const initialCity = useRef(initial?.city ?? '');

  useEffect(() => {
    if (mode !== 'create') return;
    let cancelled = false;
    (async () => {
      try {
        const c = await getCurrentCoords();
        if (!c || cancelled) return;
        deviceCoords.current = c;
        const name = await reverseCity(c.lat, c.lng);
        if (!cancelled && name) {
          setCity((prev) => (prev ? prev : name));
          initialCity.current = name;
        }
      } catch {
        // pas grave : la ville se saisit à la main
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [mode]);

  // ---------------------------------------------------------------- Photos
  const addPhoto = async () => {
    if (!userId) return;
    if (photos.length >= MAX_PHOTOS) {
      Alert.alert('Maximum atteint', `Tu peux mettre jusqu'à ${MAX_PHOTOS} photos.`);
      return;
    }
    try {
      const uri = await pickImage([4, 5]);
      if (!uri) return;
      setUploading(true);
      const url = await uploadImage('party-photos', userId, uri);
      setPhotos((p) => [...p, url].slice(0, MAX_PHOTOS));
    } catch (e) {
      Alert.alert("Oups, l'envoi de la photo a échoué", errorMessage(e));
    } finally {
      setUploading(false);
    }
  };

  const movePhoto = (i: number, dir: -1 | 1) => {
    setPhotos((p) => {
      const j = i + dir;
      if (j < 0 || j >= p.length) return p;
      const next = [...p];
      [next[i], next[j]] = [next[j], next[i]];
      return next;
    });
  };

  const removePhoto = (i: number) => setPhotos((p) => p.filter((_, k) => k !== i));

  // ---------------------------------------------------------------- Dates
  const applyPicked = (target: PickerTarget, picked: Date) => {
    if (target.field === 'date') {
      setStart((s) => {
        const d = new Date(s);
        d.setFullYear(picked.getFullYear(), picked.getMonth(), picked.getDate());
        return d;
      });
    } else if (target.field === 'start') {
      setStart((s) => {
        const d = new Date(s);
        d.setHours(picked.getHours(), picked.getMinutes(), 0, 0);
        return d;
      });
    } else {
      setEnd(picked);
    }
  };

  const valueFor = (target: PickerTarget): Date => {
    if (target.field === 'end') {
      if (end) return end;
      const d = new Date(start);
      d.setHours(d.getHours() + 5);
      return d;
    }
    return start;
  };

  const openPicker = (target: PickerTarget) => {
    if (Platform.OS === 'android') {
      DateTimePickerAndroid.open({
        value: valueFor(target),
        mode: target.mode,
        is24Hour: true,
        minimumDate: target.mode === 'date' && mode === 'create' ? new Date() : undefined,
        onValueChange: (_e, date) => applyPicked(target, date),
      });
    } else {
      setIosPicker((cur) => (cur && cur.field === target.field ? null : target));
    }
  };

  /** Fin réelle : l'heure de fin choisie, le jour du début (ou le lendemain si elle est avant le début) */
  const computeEnd = (): Date | null => {
    if (!end) return null;
    const d = new Date(start);
    d.setHours(end.getHours(), end.getMinutes(), 0, 0);
    if (d.getTime() <= start.getTime()) d.setDate(d.getDate() + 1);
    return d;
  };

  // ---------------------------------------------------------------- Position
  const ensureLocationPermission = async (): Promise<boolean> => {
    const perm = await Location.requestForegroundPermissionsAsync();
    return perm.granted;
  };

  const useMyPosition = async () => {
    setLocating(true);
    try {
      const c = await getCurrentCoords();
      if (!c) {
        Alert.alert('Position indisponible', "Autorise l'accès à ta position dans les réglages, ou saisis l'adresse à la main.");
        return;
      }
      setExact(c);
      deviceCoords.current = c;
      try {
        const [addr] = await Location.reverseGeocodeAsync({ latitude: c.lat, longitude: c.lng });
        if (addr) {
          const line =
            addr.formattedAddress ||
            [[addr.streetNumber, addr.street].filter(Boolean).join(' '), [addr.postalCode, addr.city].filter(Boolean).join(' ')]
              .filter(Boolean)
              .join(', ');
          if (line && !address.trim()) setAddress(line);
          if (addr.city && !city.trim()) setCity(addr.city);
        }
      } catch {
        // l'adresse se complète à la main
      }
      if (!city.trim()) {
        const name = await reverseCity(c.lat, c.lng).catch(() => '');
        if (name) setCity((prev) => (prev ? prev : name));
      }
    } catch (e) {
      Alert.alert('Position indisponible', errorMessage(e));
    } finally {
      setLocating(false);
    }
  };

  const geocode = async (query: string): Promise<Coords | null> => {
    if (!query.trim()) return null;
    try {
      if (!(await ensureLocationPermission())) return null;
      const res = await Location.geocodeAsync(query);
      if (res[0]) return { lat: res[0].latitude, lng: res[0].longitude };
    } catch {
      // ignoré : on tente une autre source
    }
    return null;
  };

  // ---------------------------------------------------------------- Envoi
  const fail = (msg: string) => {
    Alert.alert('Il manque quelque chose', msg);
  };

  const submit = async () => {
    if (uploading) return fail("Attends la fin de l'envoi de la photo.");
    if (photos.length === 0) return fail('Ajoute au moins une photo de ta fête.');
    const t = title.trim();
    if (t.length < 3 || t.length > 80) return fail('Le titre doit faire entre 3 et 80 caractères.');
    if (description.length > 2000) return fail('La description est trop longue (2000 caractères max).');
    if (!partyType) return fail('Choisis un type de fête.');
    if (mode === 'create' && start.getTime() < Date.now()) return fail('La date de début doit être dans le futur.');
    const mg = Number.parseInt(maxGuests, 10);
    if (!Number.isFinite(mg) || mg < 1 || mg > 10000) return fail('Indique un nombre de personnes max entre 1 et 10 000.');
    let ma: number | null = null;
    if (minAge.trim()) {
      ma = Number.parseInt(minAge, 10);
      if (!Number.isFinite(ma) || ma < 16 || ma > 99) return fail("L'âge minimum doit être entre 16 et 99 ans (ou laisse vide).");
    }
    const c = city.trim();
    if (!c) return fail('Indique la ville de la fête.');
    if (privateDetails.length > 3000) return fail('Les infos privées sont trop longues (3000 caractères max).');

    setSubmitting(true);
    try {
      const addr = address.trim();
      // Coordonnées exactes : GPS / déjà connues, sinon géocodage de l'adresse
      let exactCoords: Coords | null = exact;
      if (!exactCoords && addr) {
        exactCoords = (await geocode(`${addr}, ${c}`)) ?? (await geocode(addr));
      }
      // Position publique (arrondie côté serveur)
      let pos: Coords | null = exactCoords;
      if (!pos && initial && c === initial.city) pos = { lat: initial.approx_lat, lng: initial.approx_lng };
      if (!pos) pos = await geocode(c);
      if (!pos && deviceCoords.current && c === initialCity.current) pos = deviceCoords.current;
      if (!pos) {
        setSubmitting(false);
        return fail("Impossible de situer la fête. Vérifie l'adresse ou utilise « Utiliser ma position actuelle ».");
      }

      await onSubmit({
        photos,
        title: t,
        description: description.trim(),
        party_type: partyType,
        starts_at: start,
        ends_at: computeEnd(),
        max_guests: mg,
        min_age: ma,
        city: c,
        lat: pos.lat,
        lng: pos.lng,
        address: addr,
        exact_lat: exactCoords?.lat ?? null,
        exact_lng: exactCoords?.lng ?? null,
        private_details: privateDetails.trim(),
      });
    } catch (e) {
      Alert.alert("Oups, ça n'a pas marché", errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  };

  // ---------------------------------------------------------------- Rendu
  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {/* Photos */}
        <Text style={styles.heading}>Photos</Text>
        <Text style={styles.hint}>
          La première photo sert de couverture ({photos.length}/{MAX_PHOTOS}).
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photoRow}>
          {photos.map((uri, i) => (
            <View key={uri} style={styles.photoTile}>
              <Image source={{ uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              {i === 0 ? (
                <View style={styles.coverBadge}>
                  <Text style={styles.coverText}>COUVERTURE</Text>
                </View>
              ) : null}
              <Pressable accessibilityLabel="Supprimer la photo" style={styles.removeBtn} onPress={() => removePhoto(i)} hitSlop={6}>
                <Text style={styles.removeText}>✕</Text>
              </Pressable>
              <View style={styles.moveRow}>
                <Pressable
                  accessibilityLabel="Déplacer vers la gauche"
                  style={[styles.moveBtn, i === 0 && styles.moveDisabled]}
                  disabled={i === 0}
                  onPress={() => movePhoto(i, -1)}
                >
                  <Text style={styles.moveText}>◀</Text>
                </Pressable>
                <Pressable
                  accessibilityLabel="Déplacer vers la droite"
                  style={[styles.moveBtn, i === photos.length - 1 && styles.moveDisabled]}
                  disabled={i === photos.length - 1}
                  onPress={() => movePhoto(i, 1)}
                >
                  <Text style={styles.moveText}>▶</Text>
                </Pressable>
              </View>
            </View>
          ))}
          {photos.length < MAX_PHOTOS ? (
            <Pressable style={[styles.photoTile, styles.addTile]} onPress={addPhoto} disabled={uploading}>
              {uploading ? (
                <ActivityIndicator color={colors.primary} />
              ) : (
                <>
                  <Text style={styles.addPlus}>+</Text>
                  <Text style={styles.addLabel}>Ajouter</Text>
                </>
              )}
            </Pressable>
          ) : null}
        </ScrollView>

        {/* Infos publiques */}
        <Text style={styles.heading}>La fête</Text>
        <TextField label="Titre *" value={title} onChangeText={setTitle} placeholder="Ex : Soirée rooftop 80's" maxLength={80} />
        <TextField
          label="Description"
          value={description}
          onChangeText={setDescription}
          placeholder="L'ambiance, la musique, le dress code…"
          multiline
          maxLength={2000}
        />

        <Text style={styles.label}>Type de fête *</Text>
        <View style={styles.chips}>
          {PARTY_TYPES.map((t) => (
            <Chip key={t.value} label={`${t.emoji} ${t.label}`} selected={partyType === t.value} onPress={() => setPartyType(t.value)} />
          ))}
        </View>

        <Text style={styles.heading}>Quand ?</Text>
        <Pressable style={styles.pickerField} onPress={() => openPicker({ field: 'date', mode: 'date' })}>
          <Text style={styles.label}>Date *</Text>
          <Text style={styles.pickerValue}>📅 {dateLabelFmt.format(start)}</Text>
        </Pressable>
        <View style={styles.row}>
          <Pressable style={[styles.pickerField, { flex: 1 }]} onPress={() => openPicker({ field: 'start', mode: 'time' })}>
            <Text style={styles.label}>Début *</Text>
            <Text style={styles.pickerValue}>🕙 {timeLabelFmt.format(start)}</Text>
          </Pressable>
          <Pressable style={[styles.pickerField, { flex: 1 }]} onPress={() => openPicker({ field: 'end', mode: 'time' })}>
            <Text style={styles.label}>Fin (optionnel)</Text>
            <View style={styles.endRow}>
              <Text style={styles.pickerValue}>{end ? `🌙 ${timeLabelFmt.format(end)}` : 'Pas définie'}</Text>
              {end ? (
                <Pressable hitSlop={8} onPress={() => setEnd(null)} accessibilityLabel="Retirer l'heure de fin">
                  <Text style={styles.clear}>✕</Text>
                </Pressable>
              ) : null}
            </View>
          </Pressable>
        </View>
        {Platform.OS !== 'android' && iosPicker ? (
          <DateTimePicker
            value={valueFor(iosPicker)}
            mode={iosPicker.mode}
            display="spinner"
            themeVariant="dark"
            textColor={colors.text}
            locale="fr-FR"
            minimumDate={iosPicker.mode === 'date' && mode === 'create' ? new Date() : undefined}
            onValueChange={(_e, date) => applyPicked(iosPicker, date)}
          />
        ) : null}

        <Text style={styles.heading}>Qui ?</Text>
        <View style={styles.row}>
          <View style={{ flex: 1 }}>
            <TextField label="Personnes max *" value={maxGuests} onChangeText={setMaxGuests} keyboardType="number-pad" placeholder="30" maxLength={5} />
          </View>
          <View style={{ flex: 1 }}>
            <TextField label="Âge minimum" value={minAge} onChangeText={setMinAge} keyboardType="number-pad" placeholder="Aucun" maxLength={2} />
          </View>
        </View>

        <Text style={styles.heading}>Où ?</Text>
        <TextField label="Ville * (visible par tout le monde)" value={city} onChangeText={setCity} placeholder="Ex : Lyon" maxLength={80} />
        <Text style={styles.hint}>Les autres ne voient que la ville et une distance approximative, jamais l'adresse.</Text>

        {/* Infos privées */}
        <View style={styles.privateBox}>
          <Text style={styles.privateTitle}>🔒 Visible seulement par les personnes acceptées</Text>
          <TextField
            label="Adresse exacte"
            value={address}
            onChangeText={(v) => {
              setAddress(v);
              setExact(null); // l'adresse a changé : on re-géolocalisera à l'enregistrement
            }}
            placeholder="12 rue de la Fête, 69001 Lyon"
          />
          <Button
            title={locating ? 'Localisation…' : '📍 Utiliser ma position actuelle'}
            variant="ghost"
            onPress={useMyPosition}
            loading={locating}
          />
          {exact ? (
            <Text style={styles.hint}>
              ✅ Position exacte enregistrée ({exact.lat.toFixed(4)}, {exact.lng.toFixed(4)})
            </Text>
          ) : (
            <Text style={styles.hint}>Si tu ne mets que l'adresse, on la localise automatiquement.</Text>
          )}
          <TextField
            label="Infos privées"
            value={privateDetails}
            onChangeText={setPrivateDetails}
            placeholder="Digicode, étage, quoi apporter, numéro à appeler…"
            multiline
            maxLength={3000}
          />
        </View>

        <Button title={submitLabel} onPress={submit} loading={submitting} disabled={uploading} style={{ marginTop: spacing.lg }} />
        {footer}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxl * 2 },
  heading: { color: colors.text, fontSize: font.title, fontWeight: '800', marginTop: spacing.md },
  label: { color: colors.textMuted, fontSize: font.small, fontWeight: '600' },
  hint: { color: colors.textMuted, fontSize: font.small },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  photoRow: { gap: spacing.sm, paddingVertical: spacing.xs },
  photoTile: {
    width: 104,
    height: 130,
    borderRadius: radius.md,
    overflow: 'hidden',
    backgroundColor: colors.surfaceAlt,
  },
  addTile: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.primary,
    backgroundColor: colors.surface,
  },
  addPlus: { color: colors.primary, fontSize: 34, fontWeight: '300' },
  addLabel: { color: colors.primary, fontSize: font.small, fontWeight: '700' },
  coverBadge: {
    position: 'absolute',
    top: 4,
    left: 4,
    backgroundColor: colors.primary,
    borderRadius: radius.sm,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  coverText: { color: '#fff', fontSize: 8, fontWeight: '800' },
  removeBtn: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  removeText: { color: '#fff', fontSize: 12, fontWeight: '800' },
  moveRow: { position: 'absolute', bottom: 4, left: 4, right: 4, flexDirection: 'row', justifyContent: 'space-between' },
  moveBtn: {
    width: 28,
    height: 24,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(0,0,0,0.65)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  moveDisabled: { opacity: 0.25 },
  moveText: { color: '#fff', fontSize: 11 },
  pickerField: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: spacing.md,
    gap: spacing.xs,
  },
  pickerValue: { color: colors.text, fontSize: font.body, fontWeight: '600' },
  endRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  clear: { color: colors.textMuted, fontSize: font.body, fontWeight: '800' },
  privateBox: {
    marginTop: spacing.md,
    padding: spacing.md,
    gap: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
    borderColor: colors.secondary,
    backgroundColor: 'rgba(124,92,255,0.08)',
  },
  privateTitle: { color: colors.text, fontSize: font.body, fontWeight: '800' },
});
