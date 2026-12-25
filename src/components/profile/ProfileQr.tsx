import React, { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import qrcode from 'qrcode-generator';
import { spacing, radius } from '../../theme/colors';
import { profileLink } from '../../lib/shareLinks';

/** Your profile's link as a code. The other phone's camera opens it: no
 * scanner is needed in the app. */
export default function ProfileQr({ username, size = 176 }: { username: string; size?: number }) {
  const { count, path } = useMemo(() => {
    const qr = qrcode(0, 'M');
    qr.addData(profileLink(username));
    qr.make();
    const modules = qr.getModuleCount();
    let d = '';
    for (let row = 0; row < modules; row++) {
      for (let col = 0; col < modules; col++) if (qr.isDark(row, col)) d += `M${col} ${row}h1v1h-1z`;
    }
    return { count: modules, path: d };
  }, [username]);
  return (
    // Dark on white in dark mode too, or many cameras can't read it.
    <View style={styles.paper} accessible accessibilityRole="image" accessibilityLabel="رمز ملفك، يتصور بالكاميرا">
      <Svg width={size} height={size} viewBox={`0 0 ${count} ${count}`}>
        <Path d={path} fill="#16245c" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  paper: { alignSelf: 'center', backgroundColor: '#ffffff', padding: spacing.lg, borderRadius: radius.lg },
});
