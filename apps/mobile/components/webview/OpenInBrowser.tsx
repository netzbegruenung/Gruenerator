import { useLocalSearchParams, usePathname } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useRef } from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';

import { useTheme } from '../../hooks/useTheme';
import { WEB_ORIGIN } from '../../services/webOrigin';
import { colors } from '../../theme';
import { goBackOr } from '../../utils/navigation';

/**
 * A route the app has no screen for: opens the web page at the same path and
 * query in the in-app browser, once, then leaves. `pathParams` names the params
 * that are part of the path and so don't go into the query.
 */
export function OpenInBrowser({ pathParams = [] }: { pathParams?: readonly string[] }) {
  const theme = useTheme();
  const pathname = usePathname();
  const params = useLocalSearchParams();
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    const query = new URLSearchParams(
      Object.entries(params).flatMap(([key, value]) =>
        value === undefined || pathParams.includes(key)
          ? []
          : [value].flat().map((v): [string, string] => [key, v])
      )
    ).toString();
    const leave = () => goBackOr('/start');
    WebBrowser.openBrowserAsync(`${WEB_ORIGIN}${pathname}${query ? `?${query}` : ''}`).then(
      leave,
      leave
    );
  }, [pathname, params, pathParams]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <ActivityIndicator color={colors.primary[600]} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center' },
});
