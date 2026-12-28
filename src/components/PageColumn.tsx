import React, { createContext, useContext, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { maxWidth } from '../theme/colors';

/** Pages that are one picture from side to side, or a map. The tabs have a column each. */
const FULL_WIDTH = new Set(['MainTabs', 'DayMap', 'YearWrapped', 'Occasion']);

const FullWidthContext = createContext<(on: boolean) => void>(() => {});

/** Around every page: on a wide screen it stays in a column in the middle. */
export default function PageColumn({ page, children }: { page: string; children: React.ReactNode }) {
  const [asked, setAsked] = useState(false);
  return (
    <FullWidthContext.Provider value={setAsked}>
      <View style={[styles.page, !asked && !FULL_WIDTH.has(page) && styles.column]}>{children}</View>
    </FullWidthContext.Provider>
  );
}

/** For a page that only fills the screen while it shows its map. */
export function useFullWidth(on: boolean) {
  const ask = useContext(FullWidthContext);
  useEffect(() => {
    ask(on);
    return () => ask(false);
  }, [ask, on]);
}

const styles = StyleSheet.create({
  page: { flex: 1 },
  column: { width: '100%', maxWidth: maxWidth.page, alignSelf: 'center' },
});
