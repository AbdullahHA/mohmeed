import React, { useState } from 'react';
import { Image, type ImageStyle, type StyleProp } from 'react-native';
import { smallCopy } from '../lib/photoUpload';

/** A post's photo in a grid: its small copy, or the photo itself for one that has none. */
export default function PostThumb({ uri, style }: { uri: string; style: StyleProp<ImageStyle> }) {
  const [missing, setMissing] = useState(false);
  return <Image source={{ uri: missing ? uri : smallCopy(uri) }} style={style} onError={() => setMissing(true)} />;
}
