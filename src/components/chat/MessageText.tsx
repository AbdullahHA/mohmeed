import React, { useMemo } from 'react';
import { StyleSheet, type StyleProp, type TextStyle } from 'react-native';
import Text from '../Text';
import { messageParts } from '../../lib/messageLinks';
import { openLink } from '../../lib/openLink';

type Props = { text: string; style?: StyleProp<TextStyle>; onLongPress: () => void };

/** What someone wrote, with its links and phone numbers opening on a tap. */
export default function MessageText({ text, style, onLongPress }: Props) {
  const parts = useMemo(() => messageParts(text), [text]);
  return (
    <Text style={style}>
      {parts.map(({ text: piece, url }, i) =>
        url ? (
          <Text
            key={i}
            style={[style, styles.link]}
            accessibilityRole="link"
            onPress={() => void openLink(url)}
            // A link takes the touch from the bubble, long ones too.
            onLongPress={onLongPress}
          >
            {/* Keeps it left to right inside Arabic, and a number on one line. */}
            {`\u2066${url.startsWith('tel:') ? piece.replace(/ /g, '\u00a0') : piece}\u2069`}
          </Text>
        ) : (
          piece
        )
      )}
    </Text>
  );
}

const styles = StyleSheet.create({ link: { textDecorationLine: 'underline' } });
