import React from 'react';
import { useNavigation } from '@react-navigation/native';
import LegalScreen from '../components/LegalScreen';
import { PRIVACY_INTRO, PRIVACY_SECTIONS } from '../data/legal';

export default function PrivacyPolicyScreen() {
  const navigation = useNavigation();
  return (
    <LegalScreen title="سياسة الخصوصية" intro={PRIVACY_INTRO} sections={PRIVACY_SECTIONS} onBack={() => navigation.goBack()} />
  );
}
