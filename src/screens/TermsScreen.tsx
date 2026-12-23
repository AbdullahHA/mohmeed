import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import LegalScreen from '../components/LegalScreen';
import ListRow from '../components/ListRow';
import { useTheme } from '../context/ThemeContext';
import { cardShadow, radius } from '../theme/colors';
import type { RootStackParamList } from '../navigation/types';

export default function TermsScreen() {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  return (
    <LegalScreen
      title="الشروط والأحكام"
      intro="استخدامك لتطبيق «يلا نسافر» يعني موافقتك على الشروط التالية."
      sections={[
        {
          heading: 'طبيعة الخدمة',
          body: 'يلا نسافر تطبيق لتخطيط الرحلات واكتشاف الوجهات والأماكن، ولا يقوم حاليًا بإتمام أي حجوزات أو عمليات دفع فعلية. أي أسعار أو معلومات تظهر داخل التطبيق هي للاسترشاد فقط.',
        },
        {
          heading: 'حسابك',
          body: 'أنت مسؤول عن سرية بيانات دخولك، وعن صحة المعلومات اللي تضيفها (اسمك، اسم المستخدم، تجاربك، وغيرها).',
        },
        {
          heading: 'المحتوى اللي تضيفه',
          body: 'تقييماتك وملاحظاتك ومحتوى دردشاتك يبقى ملكك، لكنك توافق إننا نعرضه داخل التطبيق لمن يشاركك رحلة أو مجتمع معك.',
        },
        {
          heading: 'سند، دليل السفر الذكي',
          body: 'ردود "سند" مولّدة بالذكاء الاصطناعي وقد تحتوي أخطاء — لا تعتبرها نصيحة سفر نهائية أو ملزمة (مثل اشتراطات التأشيرات أو الصحة)، وتحقق دائمًا من المصادر الرسمية.',
        },
        {
          heading: 'تعديل الشروط',
          body: 'ممكن نحدّث هذي الشروط من وقت لآخر، واستمرارك باستخدام التطبيق بعد أي تحديث يعني موافقتك عليه.',
        },
      ]}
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
