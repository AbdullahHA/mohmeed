import { Ionicons } from '@expo/vector-icons';

/** The send button sits at the left end of an Arabic field, so its plane points left. */
export default function SendIcon({ color, size = 16 }: { color: string; size?: number }) {
  return <Ionicons name="send" size={size} color={color} style={{ transform: [{ scaleX: -1 }] }} />;
}
