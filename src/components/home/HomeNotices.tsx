import React, { useMemo } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import HomeRow from './HomeRow';
import { useAppState } from '../../context/AppState';
import { useContent } from '../../context/ContentContext';
import type useHomeCards from '../../hooks/useHomeCards';
import useSeasonCard from '../../hooks/useSeasonCard';
import { countOf, DAYS } from '../../lib/arabicCount';
import { daysUntilExpiry, documentWarning, getUrgentPersonalDocuments, tripNeedingDocument, tripsAbroad } from '../../lib/personalDocuments';
import type { RootStackParamList } from '../../navigation/types';

/** From here a document can't wait: renewing one takes weeks. */
const URGENT_DAYS = 30;

type Props = { cards: ReturnType<typeof useHomeCards>; currentHour: number; during: boolean };

/** A document that needs a look, and the season's card. On a trip only a document that can't wait. */
export default function HomeNotices({ cards, currentHour, during }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { trips, personalDocuments } = useAppState();
  const { allDestinations } = useContent();
  const season = useSeasonCard(cards, currentHour);
  const abroad = useMemo(() => tripsAbroad(trips, allDestinations), [trips, allDestinations]);
  const document = useMemo(() => getUrgentPersonalDocuments(personalDocuments, abroad)[0], [personalDocuments, abroad]);
  const days = document ? daysUntilExpiry(document.expiryDate) : 0;
  const stopsTrip = !!document && !!tripNeedingDocument(document, abroad);
  const urgent = stopsTrip || days <= URGENT_DAYS;

  return (
    <>
      {document && (urgent || !during) ? (
        <HomeRow
          icon={urgent ? 'alert-circle-outline' : 'document-text-outline'}
          urgent={urgent}
          title={documentWarning(document, abroad)}
          subtitle={stopsTrip && days > 0 ? `باقي ${countOf(days, DAYS)} على نهايتها` : undefined}
          onPress={() => navigation.navigate('PersonalDocuments')}
        />
      ) : null}
      {season && !during ? (
        <HomeRow
          icon={season.icon}
          title={season.title}
          subtitle={season.subtitle}
          action={season.action}
          onPress={season.onPress}
          onClose={() => cards.close(season.key, season.instance)}
        />
      ) : null}
    </>
  );
}
