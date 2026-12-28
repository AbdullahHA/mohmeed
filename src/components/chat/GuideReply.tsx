import React, { useMemo } from 'react';
import { StyleSheet, TouchableOpacity, View } from 'react-native';
import * as Clipboard from 'expo-clipboard';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import Text from '../Text';
import PersonAvatar from '../PersonAvatar';
import PlaceImage from '../PlaceImage';
import { fontSize, iconSize, radius, spacing, type ThemeColors } from '../../theme/colors';
import { PLACE_TYPE_LABELS, type Place } from '../../data/places';
import { useAppState } from '../../context/AppState';
import { useAuth } from '../../context/AuthContext';
import { useContent } from '../../context/ContentContext';
import { useTheme } from '../../context/ThemeContext';
import { useRequireAccount } from '../../hooks/useRequireAccount';
import { Alert } from '../../lib/alert';
import { guideMessageText, placesForMessage, planPlaceFinder } from '../../lib/guideSearch';
import type { RootStackParamList } from '../../navigation/types';
import type { ChatMessage, GuideCard } from '../../types';

type Props = {
  message: ChatMessage;
  /** His first words, before anything was asked. */
  isWelcome: boolean;
  isLast: boolean;
  /** Both missing for a guest. */
  onMakeTrip?: () => void;
  onSend?: () => void;
};

/** One of سند's answers: the text, the plan, the cards and what can be done with it. */
export default function GuideReply({ message, isWelcome, isLast, onMakeTrip, onSend }: Props) {
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { colors } = useTheme();
  const styles = useMemo(() => createStyles(colors), [colors]);
  const { session } = useAuth();
  const { signUp, requireAccount } = useRequireAccount();
  const { rateGuideReply } = useAppState();
  const { places, destinations } = useContent();
  const { planDays } = message;
  const placeIn = useMemo(() => planPlaceFinder(message, destinations, places), [message, destinations, places]);

  const openPlace = (place: Place) => navigation.navigate('PlaceDetail', { placeId: place.id });
  const openCard = (card: GuideCard) => {
    if (card.kind === 'event') navigation.navigate('EventDetail', { eventId: card.id });
    else if (card.kind === 'package') navigation.navigate('TripPackageDetail', { packageId: card.id });
    else if (card.kind === 'template') navigation.navigate('TripTemplateDetail', { templateId: card.id });
    else if (card.kind === 'destination') navigation.navigate('DestinationDetail', { destinationId: card.id });
    else navigation.navigate('TourGuideProfile', { guideId: card.id });
  };

  const copy = () =>
    void Clipboard.setStringAsync(guideMessageText(message, places)).then(
      () => Alert.alert('انحفظ النص', 'تقدر تلصقه في أي مكان.'),
      () => Alert.alert('ما قدرنا ننسخه', 'حاول مرة ثانية.')
    );

  const renderCard = (key: string, image: React.ReactNode, title: string, meta: string, onPress: () => void) => (
    <TouchableOpacity key={key} style={styles.card} activeOpacity={0.8} accessibilityRole="button" accessibilityLabel={`${title}، ${meta}`} onPress={onPress}>
      {image}
      <View style={styles.cardText}>
        <Text style={styles.cardTitle} numberOfLines={2}>{title}</Text>
        <Text style={styles.cardMeta} numberOfLines={2}>{meta}</Text>
      </View>
      <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
    </TouchableOpacity>
  );

  const renderTool = (icon: keyof typeof Ionicons.glyphMap, label: string, onPress: () => void, on = false, disabled = false) => (
    <TouchableOpacity
      style={styles.tool}
      activeOpacity={0.6}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: on, disabled }}
      onPress={onPress}
    >
      <Ionicons name={icon} size={iconSize.sm} color={on ? colors.primaryInk : colors.textMuted} />
    </TouchableOpacity>
  );

  const canSend = isLast && !!onSend && !message.empty;
  return (
    <View style={styles.reply}>
      <Text style={styles.text}>{planDays?.length ? message.text.split('\n\n')[0] : message.text}</Text>
      {planDays?.map((day, i) => (
        <View key={i} style={styles.day}>
          <Text style={styles.dayLabel}>{day.label}</Text>
          {day.activities.map((activity, j) => {
            const place = placeIn(activity);
            if (!place) return <Text key={j} style={styles.activity}>{`• ${activity}`}</Text>;
            return (
              <TouchableOpacity key={j} style={styles.activityRow} activeOpacity={0.7} accessibilityRole="button" onPress={() => openPlace(place)}>
                <PlaceImage source={place.image} placeType={place.type} style={styles.activityPhoto} />
                <Text style={[styles.activity, styles.flex]}>{activity}</Text>
                <Ionicons name="chevron-back" size={iconSize.md} color={colors.primaryInk} />
              </TouchableOpacity>
            );
          })}
        </View>
      ))}
      {placesForMessage(message, places).map((place) =>
        renderCard(
          place.id,
          <PlaceImage source={place.image} placeType={place.type} style={styles.photo} />,
          place.name,
          [PLACE_TYPE_LABELS[place.type], destinations.find((d) => d.id === place.destinationId)?.name].filter(Boolean).join(' · '),
          () => openPlace(place)
        )
      )}
      {message.cards?.map((card) =>
        renderCard(
          card.id,
          card.kind === 'tour_guide' ? (
            <PersonAvatar avatarUrl={card.imageUrl} name={card.title} size={56} />
          ) : (
            <PlaceImage
              source={destinations.find((d) => card.kind === 'destination' && d.id === card.id)?.image ?? { uri: card.imageUrl ?? '' }}
              placeType={card.kind === 'event' ? 'events' : undefined}
              destinationId={card.destinationId}
              style={styles.photo}
            />
          ),
          card.title,
          card.subtitle,
          () => openCard(card)
        )
      )}
      {message.guideApply ? (
        <TouchableOpacity
          style={[styles.button, styles.buttonMain]}
          activeOpacity={0.85}
          accessibilityRole="button"
          onPress={() => requireAccount('guideApply', () => navigation.navigate('TourGuideApply'))}
        >
          <Text style={[styles.buttonText, styles.buttonTextMain]}>سجّل كمرشد</Text>
        </TouchableOpacity>
      ) : null}
      {message.needsAccount && !session && isLast ? (
        <TouchableOpacity style={[styles.button, styles.buttonMain]} activeOpacity={0.85} accessibilityRole="button" onPress={() => void signUp()}>
          <Text style={[styles.buttonText, styles.buttonTextMain]}>أنشئ حساب مجاني</Text>
        </TouchableOpacity>
      ) : null}
      {(planDays?.length && onMakeTrip) || canSend ? (
        <View style={styles.buttons}>
          {planDays?.length && onMakeTrip ? (
            <TouchableOpacity style={[styles.button, styles.buttonMain]} activeOpacity={0.85} accessibilityRole="button" onPress={onMakeTrip}>
              <Ionicons name="briefcase-outline" size={iconSize.sm} color={colors.textOnPrimary} />
              <Text style={[styles.buttonText, styles.buttonTextMain]}>سوّها رحلة</Text>
            </TouchableOpacity>
          ) : null}
          {canSend ? (
            <TouchableOpacity style={styles.button} activeOpacity={0.85} accessibilityRole="button" onPress={onSend}>
              <Ionicons name="paper-plane-outline" size={iconSize.sm} color={colors.primaryInk} />
              <Text style={styles.buttonText}>أرسلها لربعك</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      ) : null}
      {isWelcome || message.needsAccount ? null : (
        <View style={styles.tools}>
          {renderTool('copy-outline', 'نسخ', copy)}
          {message.logged && session ? (
            <>
              {renderTool(message.rated === 'good' ? 'thumbs-up' : 'thumbs-up-outline', 'أعجبني', () => rateGuideReply(message.id, true), message.rated === 'good', !!message.rated)}
              {renderTool(message.rated === 'bad' ? 'thumbs-down' : 'thumbs-down-outline', 'ما أعجبني', () => rateGuideReply(message.id, false), message.rated === 'bad', !!message.rated)}
            </>
          ) : null}
        </View>
      )}
    </View>
  );
}

const createStyles = (colors: ThemeColors) => StyleSheet.create({
  flex: { flex: 1 },
  reply: { gap: spacing.sm },
  text: { color: colors.text, fontSize: fontSize.bodyLg, textAlign: 'right', lineHeight: 22 },
  day: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dayLabel: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700', textAlign: 'right' },
  activityRow: { minHeight: 44, flexDirection: 'row-reverse', alignItems: 'center', gap: spacing.md },
  activityPhoto: { width: 44, height: 44, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  activity: { color: colors.text, fontSize: fontSize.body, textAlign: 'right', lineHeight: 20 },
  card: {
    flexDirection: 'row-reverse',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.sm,
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  photo: { width: 56, height: 56, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt },
  cardText: { flex: 1 },
  cardTitle: { color: colors.text, fontSize: fontSize.bodyLg, fontWeight: '700', textAlign: 'right' },
  cardMeta: { color: colors.textMuted, fontSize: fontSize.small, textAlign: 'right' },
  buttons: { flexDirection: 'row-reverse', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  button: {
    minHeight: 44,
    flexDirection: 'row-reverse',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.button,
    borderWidth: 1,
    borderColor: colors.primary,
  },
  buttonMain: { backgroundColor: colors.primary },
  buttonText: { color: colors.primaryInk, fontSize: fontSize.body, fontWeight: '700' },
  buttonTextMain: { color: colors.textOnPrimary },
  tools: { flexDirection: 'row-reverse' },
  tool: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
});
