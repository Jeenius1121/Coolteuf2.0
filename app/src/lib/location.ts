// Localisation de l'appareil (permission premier plan uniquement)
import * as Location from 'expo-location';

/** Coordonnées actuelles, ou null si la permission est refusée / la position indisponible. */
export async function getCurrentCoords(): Promise<{ lat: number; lng: number } | null> {
  try {
    let perm = await Location.getForegroundPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return null;

    // Chemin rapide : dernière position connue récente (< 10 min)
    try {
      const last = await Location.getLastKnownPositionAsync({ maxAge: 10 * 60 * 1000 });
      if (last) return { lat: last.coords.latitude, lng: last.coords.longitude };
    } catch {
      // on retombe sur la position actuelle
    }

    const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
    return { lat: pos.coords.latitude, lng: pos.coords.longitude };
  } catch {
    return null;
  }
}

/** Nom de la ville correspondant aux coordonnées, ou '' si inconnu. */
export async function reverseCity(lat: number, lng: number): Promise<string> {
  try {
    const results = await Location.reverseGeocodeAsync({ latitude: lat, longitude: lng });
    const r = results[0];
    if (!r) return '';
    return r.city ?? r.subregion ?? r.district ?? r.region ?? '';
  } catch {
    return '';
  }
}
