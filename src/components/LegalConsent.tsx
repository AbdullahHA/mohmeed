import React, { useState } from 'react';
import { Modal, StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import Text from './Text';
import LegalScreen from './LegalScreen';
import { fontSize } from '../theme/colors';
import { PRIVACY_INTRO, PRIVACY_SECTIONS, TERMS_INTRO, TERMS_SECTIONS } from '../data/legal';

/** The "by continuing you agree" line, with both pages open to read before signing in. */
export default function LegalConsent({ style, linkStyle }: { style?: StyleProp<TextStyle>; linkStyle?: StyleProp<TextStyle> }) {
  const [page, setPage] = useState<'terms' | 'privacy' | null>(null);
  const close = () => setPage(null);
  return (
    <>
      <Text style={[styles.line, style]}>
        بالمتابعة توافق على{' '}
        <Text style={[styles.link, linkStyle]} accessibilityRole="link" onPress={() => setPage('terms')}>
          الشروط والأحكام
        </Text>{' '}
        وقرأت{' '}
        <Text style={[styles.link, linkStyle]} accessibilityRole="link" onPress={() => setPage('privacy')}>
          سياسة الخصوصية
        </Text>
        ، وعمرك 18 أو معك موافقة ولي أمرك
      </Text>
      <Modal visible={page !== null} animationType="slide" onRequestClose={close}>
        <SafeAreaProvider>
          {page === 'privacy' ? (
            <LegalScreen asPanel title="سياسة الخصوصية" intro={PRIVACY_INTRO} sections={PRIVACY_SECTIONS} onBack={close} />
          ) : (
            <LegalScreen asPanel title="الشروط والأحكام" intro={TERMS_INTRO} sections={TERMS_SECTIONS} onBack={close} />
          )}
        </SafeAreaProvider>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  line: { textAlign: 'center', fontSize: fontSize.small, lineHeight: 20 },
  link: { textDecorationLine: 'underline', fontWeight: '700' },
});
