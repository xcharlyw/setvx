import { getCalendars } from "expo-localization";

import { isValidZone } from "@/domain/time";

/** The phone's current IANA time zone (default venue zone for new gigs). */
export function deviceZone(): string {
  const fromCalendar = getCalendars()[0]?.timeZone;
  if (fromCalendar && isValidZone(fromCalendar)) return fromCalendar;
  const fromIntl = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return fromIntl && isValidZone(fromIntl) ? fromIntl : "UTC";
}
