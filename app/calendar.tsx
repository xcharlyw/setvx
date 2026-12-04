/**
 * Gigs from the iPhone Calendar. Read-only: SetVX lists events from the
 * calendars you choose (Google, iCloud, Outlook… whatever the iPhone's
 * Calendar app shows) and never creates, changes or deletes an event.
 * Nothing leaves the phone.
 */
import * as Calendar from "expo-calendar";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, ScrollView, Text, View } from "react-native";

import { Button, Card, Chip, Divider, Row, SectionTitle } from "@/components/ui";
import { isAlreadyAdded, upcomingDrafts, type CalEvent, type GigDraft } from "@/domain/calendarGig";
import { summarizeGigTime } from "@/domain/time";
import { useDbQuery } from "@/db/db";
import { listGigs } from "@/db/repo";
import { deviceZone as getDeviceZone } from "@/lib/deviceZone";
import { KEYS, useStoredString } from "@/lib/settings";

const DAY_MS = 86_400_000;
const LOOK_AHEAD_DAYS = 365;

interface Cal {
  id: string;
  title: string;
  source: string;
}

type Access =
  | { kind: "checking" }
  | { kind: "denied"; canAsk: boolean }
  | { kind: "granted"; calendars: Cal[] }
  | { kind: "error"; message: string };

type Loaded = { key: string; items: { event: CalEvent; draft: GigDraft }[] } | { key: string; error: string };

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

async function loadAccess(ask: boolean, onAccess: (a: Access) => void) {
  try {
    const perm = ask ? await Calendar.requestCalendarPermissions() : await Calendar.getCalendarPermissions();
    if (!perm.granted) {
      onAccess({ kind: "denied", canAsk: perm.canAskAgain });
      return;
    }
    const cals = await Calendar.getCalendars(Calendar.EntityTypes.EVENT);
    const calendars = cals
      .map((c) => ({ id: c.id, title: c.title, source: c.source?.name ?? "" }))
      .sort((a, b) => a.source.localeCompare(b.source) || a.title.localeCompare(b.title));
    onAccess({ kind: "granted", calendars });
  } catch (e) {
    onAccess({ kind: "error", message: errorText(e) });
  }
}

async function loadEvents(ids: string[], key: string, isCancelled: () => boolean, onLoaded: (l: Loaded) => void) {
  try {
    const now = Date.now();
    const events = await Calendar.listEvents(ids, new Date(now - DAY_MS), new Date(now + LOOK_AHEAD_DAYS * DAY_MS));
    if (isCancelled()) return;
    const mapped: CalEvent[] = events.map((e) => ({
      id: e.id,
      title: e.title ?? "",
      location: e.location ?? null,
      startMs: new Date(e.startDate).getTime(),
      endMs: new Date(e.endDate).getTime(),
      allDay: !!e.allDay,
    }));
    onLoaded({ key, items: upcomingDrafts(mapped, now) });
  } catch (e) {
    if (!isCancelled()) onLoaded({ key, error: errorText(e) });
  }
}

function parseIds(raw: string | null): string[] {
  try {
    const v = raw ? JSON.parse(raw) : [];
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export default function CalendarImportScreen() {
  const [access, setAccess] = useState<Access>({ kind: "checking" });
  const [storedIds, setStoredIds] = useStoredString(KEYS.calendarIds);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [zone] = useState(getDeviceZone);
  const gigs = useDbQuery("gigs", listGigs);

  useEffect(() => {
    void loadAccess(false, setAccess);
  }, []);

  const calendars = access.kind === "granted" ? access.calendars : [];
  // Only calendars that still exist on the phone.
  const chosen = parseIds(storedIds).filter((id) => calendars.some((c) => c.id === id));
  const key = chosen.join("|");

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    void loadEvents(key.split("|"), key, () => cancelled, setLoaded);
    return () => {
      cancelled = true;
    };
  }, [key]);

  const toggle = (id: string) => {
    const next = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id];
    setStoredIds(JSON.stringify(next));
  };

  const title = <Stack.Screen options={{ title: "From Calendar" }} />;

  if (access.kind === "checking") {
    return (
      <View className="flex-1 bg-base p-5">
        {title}
        <Text className="text-muted">Checking calendar access…</Text>
      </View>
    );
  }

  if (access.kind !== "granted") {
    return (
      <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-5">
        {title}
        <Card>
          <Text className="text-lg font-bold text-fg">Gigs from your iPhone Calendar</Text>
          <Text className="text-fg">
            SetVX can list the events in the calendar where you keep your gigs (iCloud, Google, Outlook… any calendar the iPhone Calendar app
            shows). Tap one to turn it into a gig.
          </Text>
          <Text className="text-muted">Read-only: SetVX never changes your events, and nothing leaves your iPhone.</Text>
          {access.kind === "error" ? <Text className="font-semibold text-danger">{access.message}</Text> : null}
          {access.kind === "denied" && !access.canAsk ? (
            <>
              <Text className="text-fg">Calendar access is off for SetVX. Turn it on in Settings › Apps › SetVX › Calendars (Full Access).</Text>
              <Button label="Open Settings" onPress={() => void Linking.openSettings()} />
            </>
          ) : (
            <Button label="Allow calendar access" onPress={() => void loadAccess(true, setAccess)} />
          )}
        </Card>
        <Text className="text-muted">
          Google Calendar: add your Google account once on the iPhone (Settings › Apps › Calendar › Calendar Accounts). SetVX itself never signs
          in to Google.
        </Text>
      </ScrollView>
    );
  }

  const current = loaded && loaded.key === key ? loaded : null;
  return (
    <ScrollView className="flex-1 bg-base" contentContainerClassName="p-5 gap-6 pb-12">
      {title}
      <View className="gap-3">
        <SectionTitle>YOUR GIG CALENDARS</SectionTitle>
        {calendars.length ? (
          <View className="flex-row flex-wrap gap-2">
            {calendars.map((c) => (
              <Chip key={c.id} label={c.source && c.source !== c.title ? `${c.title} · ${c.source}` : c.title} selected={chosen.includes(c.id)} onPress={() => toggle(c.id)} />
            ))}
          </View>
        ) : (
          <Text className="text-muted">No calendars on this iPhone. Add one in the Calendar app or under Settings › Apps › Calendar.</Text>
        )}
      </View>

      {chosen.length === 0 ? (
        <Text className="text-muted">Choose the calendar(s) where you keep your gigs.</Text>
      ) : !current ? (
        <Text className="text-muted">Reading events…</Text>
      ) : "error" in current ? (
        <Text className="font-semibold text-danger">{current.error}</Text>
      ) : (
        <View className="gap-3">
          <SectionTitle>UPCOMING EVENTS · NEXT 12 MONTHS</SectionTitle>
          {current.items.length ? (
            <Card className="gap-0 p-0">
              {current.items.map(({ event, draft }, i) => {
                const added = isAlreadyAdded(draft, gigs);
                const when = summarizeGigTime(draft.startUtcMs, draft.lengthMin, zone, zone);
                const detail = [when.venue, when.night, event.location && event.location !== draft.club ? event.location : null].filter(Boolean).join("\n");
                return (
                  <View key={`${event.id}@${draft.startUtcMs}`}>
                    {i > 0 ? <Divider /> : null}
                    <Row
                      title={draft.club}
                      detail={detail}
                      right={added ? "Added ✓" : "Add ›"}
                      onPress={() =>
                        router.push({
                          pathname: "/gig/[id]",
                          params: { id: "new", club: draft.club, start: String(draft.startUtcMs), len: String(draft.lengthMin) },
                        })
                      }
                    />
                  </View>
                );
              })}
            </Card>
          ) : (
            <Text className="text-muted">No upcoming events with a start time in these calendars. All-day events are skipped.</Text>
          )}
          <Text className="text-muted">Tap an event to check club, start and length, then save it as a gig.</Text>
        </View>
      )}
    </ScrollView>
  );
}
