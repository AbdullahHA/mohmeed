import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

function thisHour(): number {
  return new Date().setMinutes(0, 0, 0);
}

/**
 * The start of the current hour. Changes when the hour does, and when the app
 * comes back from the background, so a screen that stays mounted all day never
 * keeps the morning's greeting or yesterday's countdown.
 */
export default function useCurrentHour(): number {
  const [hour, setHour] = useState(thisHour);
  useEffect(() => {
    const update = () => setHour(thisHour());
    const timer = setInterval(update, 60000);
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') update();
    });
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, []);
  return hour;
}
