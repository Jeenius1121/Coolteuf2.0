import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { supabase } from './supabase';

/** Ouvre la galerie ; renvoie l'URI locale choisie ou null. */
export async function pickImage(aspect: [number, number] = [3, 4]): Promise<string | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return null;
  const res = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect,
    quality: 0.7,
  });
  if (res.canceled || !res.assets?.[0]) return null;
  return res.assets[0].uri;
}

/**
 * Envoie une image locale dans un bucket public, dans le dossier de l'utilisateur
 * (exigé par les règles de stockage), et renvoie son URL publique.
 */
export async function uploadImage(bucket: 'avatars' | 'party-photos', userId: string, localUri: string): Promise<string> {
  const bytes = await new File(localUri).arrayBuffer();
  const ext = (localUri.split('.').pop() || 'jpg').toLowerCase().replace(/[^a-z0-9]/g, '') || 'jpg';
  const path = `${userId}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
  const { error } = await supabase.storage
    .from(bucket)
    .upload(path, bytes, { contentType: `image/${ext === 'jpg' ? 'jpeg' : ext}`, upsert: false });
  if (error) throw error;
  return supabase.storage.from(bucket).getPublicUrl(path).data.publicUrl;
}
