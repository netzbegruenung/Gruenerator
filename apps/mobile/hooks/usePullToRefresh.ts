import { useState } from 'react';

/**
 * Nach unten ziehen lädt neu. Der Ladekreis zeigt nur das Ziehen selbst:
 * `isRefetching` einer Abfrage ist auch beim stillen Auffrischen wahr und
 * schöbe den Inhalt dann ungefragt nach unten.
 */
export function usePullToRefresh(refetch: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = () => {
    setRefreshing(true);
    void refetch().finally(() => setRefreshing(false));
  };
  return { refreshing, onRefresh };
}
