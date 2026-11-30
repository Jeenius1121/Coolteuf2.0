// Filtres de découverte, persistés localement (AsyncStorage)
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useState } from 'react';
import { DEFAULT_FILTERS } from '@/lib/constants';
import type { DiscoveryFilters } from '@/lib/types';

const KEY = 'cool.discoveryFilters.v1';

type Listener = (f: DiscoveryFilters) => void;
const listeners = new Set<Listener>();
let cache: DiscoveryFilters | null = null;

export function defaultFilters(): DiscoveryFilters {
  return { radiusKm: DEFAULT_FILTERS.radiusKm, partyTypes: [...DEFAULT_FILTERS.partyTypes], minOrganizerRating: DEFAULT_FILTERS.minOrganizerRating };
}

function sanitize(raw: unknown): DiscoveryFilters {
  const d = defaultFilters();
  if (!raw || typeof raw !== 'object') return d;
  const o = raw as Record<string, unknown>;
  const radius = typeof o.radiusKm === 'number' && Number.isFinite(o.radiusKm) ? Math.min(200, Math.max(1, Math.round(o.radiusKm))) : d.radiusKm;
  const types = Array.isArray(o.partyTypes) ? o.partyTypes.filter((t): t is string => typeof t === 'string') : d.partyTypes;
  const minR = typeof o.minOrganizerRating === 'number' && Number.isFinite(o.minOrganizerRating) ? o.minOrganizerRating : null;
  return { radiusKm: radius, partyTypes: types, minOrganizerRating: minR };
}

export async function loadFilters(): Promise<DiscoveryFilters> {
  if (cache) return cache;
  try {
    const s = await AsyncStorage.getItem(KEY);
    cache = s ? sanitize(JSON.parse(s)) : defaultFilters();
  } catch {
    cache = defaultFilters();
  }
  return cache;
}

export async function saveFilters(f: DiscoveryFilters): Promise<void> {
  const clean = sanitize(f);
  cache = clean;
  listeners.forEach((l) => l(clean));
  try {
    await AsyncStorage.setItem(KEY, JSON.stringify(clean));
  } catch {
    // stockage indisponible : les filtres restent en mémoire pour la session
  }
}

/** S'abonner aux changements de filtres. Renvoie la fonction de désabonnement. */
export function subscribeFilters(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** [filtres, setFilters] — setFilters persiste et notifie les abonnés. `loaded` indique si le stockage a été lu. */
export function useFilters(): [DiscoveryFilters, (f: DiscoveryFilters) => void, boolean] {
  const [filters, setLocal] = useState<DiscoveryFilters>(() => cache ?? defaultFilters());
  const [loaded, setLoaded] = useState<boolean>(cache !== null);

  useEffect(() => {
    let alive = true;
    loadFilters().then((f) => {
      if (!alive) return;
      setLocal(f);
      setLoaded(true);
    });
    const unsub = subscribeFilters((f) => {
      if (alive) setLocal(f);
    });
    return () => {
      alive = false;
      unsub();
    };
  }, []);

  const setFilters = useCallback((f: DiscoveryFilters) => {
    setLocal(f);
    void saveFilters(f);
  }, []);

  return [filters, setFilters, loaded];
}
