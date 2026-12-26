import { useEffect, useState } from 'react';
import { useLoadedAppState } from '../context/AppState';
import { useAuth } from '../context/AuthContext';
import { Alert } from '../lib/alert';
import { forgetPendingHeart, readPendingHeart, type PendingHeart as Heart } from '../lib/pendingDeepLink';

/** Saves the heart a guest pressed before signing up, once they have an account. */
export default function PendingHeart() {
  const { session } = useAuth();
  const signedIn = !!session;
  const [heart, setHeart] = useState<Heart | null>(null);

  useEffect(() => {
    readPendingHeart().then((pressed) => {
      if (!pressed) return;
      if (signedIn) setHeart(pressed);
      // Went back to browsing instead.
      else forgetPendingHeart().catch(() => {});
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return heart ? <SaveHeart heart={heart} onDone={() => setHeart(null)} /> : null;
}

function SaveHeart({ heart, onDone }: { heart: Heart; onDone: () => void }) {
  const { profile } = useAuth();
  const { recommendedPlaceIds, toggleRecommended, saveFavoriteDestination, addWishlistItem } = useLoadedAppState();

  useEffect(() => {
    if (!profile) return;
    const save = async (): Promise<boolean> => {
      if (heart.kind === 'city') return saveFavoriteDestination(heart.id);
      if (heart.kind === 'typed') return addWishlistItem(heart.name);
      // The account may have saved it long ago, and a second tap would remove it.
      if (!recommendedPlaceIds.includes(heart.id)) toggleRecommended(heart.id);
      return true;
    };
    forgetPendingHeart().catch(() => {});
    void save().then((saved) => {
      if (!saved) Alert.alert('ما انحفظت', 'تأكد من الاتصال واضغط القلب مرة ثانية.');
      onDone();
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile?.id]);

  return null;
}
