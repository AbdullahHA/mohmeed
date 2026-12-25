import { useEffect, useState } from 'react';
import { loadSchoolHolidays, savedSchoolHolidays, type SchoolHoliday } from '../lib/schoolHolidays';

/** The dashboard's school holidays, asked for again every hour. */
export default function useSchoolHolidays(currentHour: number): SchoolHoliday[] {
  const [holidays, setHolidays] = useState<SchoolHoliday[]>([]);

  useEffect(() => {
    let active = true;
    savedSchoolHolidays()
      .then((saved) => {
        if (active) setHolidays((shown) => (shown.length > 0 ? shown : saved));
        return loadSchoolHolidays();
      })
      .then((fresh) => {
        if (active && fresh) setHolidays(fresh);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [currentHour]);

  return holidays;
}
