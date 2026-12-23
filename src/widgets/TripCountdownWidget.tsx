// NOT LOADED BY THE APP. Build 80 closed on entry because of it: createWidget()
// below threw while this file was loading (most likely the null initial prop,
// which iOS can't store in UserDefaults). A try/catch around require() does not
// help: Metro reports an error thrown while a module loads as fatal before the
// catch sees it. Before turning it back on: restore the expo-widgets plugin in
// app.json, never pass null or undefined in props, and try it on a real iPhone
// or simulator build first.
//
// Home screen widget: shows the user's next upcoming trip and how many days
// are left until it starts. Rendered natively by WidgetKit via `expo-widgets`
// (SwiftUI-in-TypeScript) — this is NOT a React Native screen.
//
// IMPORTANT: everything inside `TripCountdownWidgetLayout` below runs in a
// separate widget-extension JS bundle, not the main app's runtime. Per
// expo-widgets' rules for a `'widget'`-directive component:
//   - only @expo/ui/swift-ui components/modifiers, no react-native View/Text
//   - no hooks, no component state, no async work
//   - no referencing anything from module/outer scope — every constant used
//     must be declared inside the function body or passed in via props
// That's also why this file hardcodes point values instead of importing the
// app's `spacing` tokens from `src/theme/colors.ts`: that token object is a
// module-scope import and the widget bundle can't close over it, and the
// values it carries (RN StyleSheet points) aren't the same layout engine as
// SwiftUI's. The app's "use the design tokens" rule is about RN screens.
//
// Data is pushed in from the app's normal runtime via `TripCountdownWidget
// .updateSnapshot(...)`; the code that did this was removed from
// `src/context/AppState.tsx` in the commit after build 80.
import { Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, environment, font, foregroundStyle, multilineTextAlignment, padding } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type TripCountdownWidgetProps = {
  /** Empty string when there's no upcoming trip. */
  destination: string;
  /** Days until the trip starts. 0 means "starts today". Meaningless when destination is empty. */
  daysRemaining: number;
  /** Title of the first itinerary item on the trip's first day. Empty when there is none; never null (see above). */
  nextItineraryPreview: string;
};

function TripCountdownWidgetLayout(
  props: TripCountdownWidgetProps,
  environmentInfo: WidgetEnvironment
) {
  'widget';

  const backgroundColor = '#0B5FFF';
  const isMedium = environmentInfo.widgetFamily === 'systemMedium';
  const hasTrip = props.destination.length > 0;

  if (!hasTrip) {
    return (
      <VStack
        alignment="leading"
        spacing={4}
        modifiers={[
          containerBackground(backgroundColor, 'widget'),
          environment('locale', 'ar'),
          padding({ all: 14 }),
        ]}
      >
        <Spacer />
        <Text
          modifiers={[
            font({ textStyle: 'headline', weight: 'bold' }),
            foregroundStyle('#FFFFFF'),
            multilineTextAlignment('leading'),
          ]}
        >
          خطط رحلتك القادمة
        </Text>
        <Spacer />
      </VStack>
    );
  }

  return (
    <VStack
      alignment="leading"
      spacing={4}
      modifiers={[
        containerBackground(backgroundColor, 'widget'),
        environment('locale', 'ar'),
        padding({ all: 14 }),
      ]}
    >
      <Text
        modifiers={[
          font({ textStyle: 'caption', weight: 'semibold' }),
          foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
          multilineTextAlignment('leading'),
        ]}
      >
        {props.destination}
      </Text>
      <Text
        modifiers={[
          font({ textStyle: 'largeTitle', weight: 'bold' }),
          foregroundStyle('#FFFFFF'),
          multilineTextAlignment('leading'),
        ]}
      >
        {props.daysRemaining > 0
          ? `بعد ${props.daysRemaining} يوم`
          : props.daysRemaining === 0
            ? 'تبدأ اليوم'
            : 'جارية الآن'}
      </Text>
      <Spacer />
      {isMedium && props.nextItineraryPreview ? (
        <Text
          modifiers={[
            font({ textStyle: 'footnote' }),
            foregroundStyle({ type: 'hierarchical', style: 'secondary' }),
            multilineTextAlignment('leading'),
          ]}
        >
          {props.nextItineraryPreview}
        </Text>
      ) : null}
    </VStack>
  );
}

/** Initial props shown before the app has loaded any real trip data. */
export const TripCountdownWidget = createWidget<TripCountdownWidgetProps>(
  'TripCountdownWidget',
  TripCountdownWidgetLayout,
  { destination: '', daysRemaining: 0, nextItineraryPreview: '' }
);

export default TripCountdownWidget;
