import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import LegalScreen from '../components/LegalScreen';
import ListRow from '../components/ListRow';
import { TERMS_INTRO, TERMS_SECTIONS } from '../data/legal';
import { useTheme } from '../context/ThemeContext';
import { cardShadow, radius } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

export default function TermsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  return (
    <LegalScreen
      title="الشروط والأحكام"
      intro={TERMS_INTRO}
      sections={TERMS_SECTIONS}
      onBack={() => navigation.goBack()}
      footer={
        <View style={[styles.card, { backgroundColor: colors.surface }]}>
          <ListRow icon="images-outline" label="حقوق الصور" onPress={() => navigation.navigate('ImageCredits')} />
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  card: { borderRadius: radius.md, overflow: 'hidden', ...cardShadow },
});
