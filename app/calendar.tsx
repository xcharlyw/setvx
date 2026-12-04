/**
 * Calendar sync: choose the iPhone calendar(s) that hold your gigs. Every
 * timed event there becomes a gig automatically and follows the event when
 * it moves or is deleted (src/lib/calendarSync.ts). Read-only on the
 * calendar; nothing leaves the phone.
 */
import * as Calendar from "expo-calendar";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { Linking, ScrollView, Text, TextInput, View } from "react-native";

import { Button, Card, Chip, Divider, Row, SectionTitle } from "@/components/ui";
import { draftFromEvent, matchesKeywords, parseKeywords } from "@/domain/calendarGig";
import { eventKeys, type CalSyncEvent } from "@/domain/calendarSync";
import { summarizeGigTime } from "@/domain/time";
import { useDbQuery } from "@/db/db";
import { listGigs } from "@/db/repo";
import { readCalendarEvents, setCalendarFilter, setChosenCalendarIds, syncCalendars, unignoreKey, type CalendarSyncStatus } from "@/lib/calendarSync";
import { deviceZone as getDeviceZone } from "@/lib/deviceZone";
import { KEYS, useStoredString } from "@/lib/settings";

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

type Loaded = { key: string; events: CalSyncEvent[] } | { key: string; error: string };

function errorText(e: unknown) {
  return e instanceof Error ? e.message : String(e);
}

function parse<T>(raw: string | null, fallback: T): T {
  try {
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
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
    if (ask) void syncCalendars();
  } catch (e) {
    onAccess({ kind: "error", message: errorText(e) });
  }
}

async function loadEvents(ids: string[], key: string, isCancelled: () => boolean, onLoaded: (l: Loaded) => void) {
  try {
    const events = await readCalendarEvents(ids, Date.now());
    if (!isCancelled()) onLoaded({ key, events });
  } catch (e) {
    if (!isCancelled()) onLoaded({ key, error: errorText(e) });
  }
}

function ago(ms: number, now: number) {
  const min = Math.round((now - ms) / 60_000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : `${Math.round(min / 60)} h ago`;
}

export default function CalendarSyncScreen() {
  const [access, setAccess] = useState<Access>({ kind: "checking" });
  const [storedIds] = useStoredString(KEYS.calendarIds);
  const [storedIgnored] = useStoredString(KEYS.calendarIgnored);
  const [storedStatus] = useStoredString(KEYS.calendarStatus);
  const [storedFilter] = useStoredString(KEYS.calendarFilter);
  const [filterDraft, setFilterDraft] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [zone] = useState(getDeviceZone);
  const [now] = useState(() => Date.now());
  const gigs = useDbQuery("gigs", listGigs);

  useEffect(() => {
    void loadAccess(false, setAccess);
  }, []);

  const calendars = access.kind === "granted" ? access.calendars : [];
  const chosen = parse<string[]>(storedIds, []).filter((id) => calendars.some((c) => c.id === id));
  const ignored = new Set(parse<string[]>(storedIgnored, []));
  const status = parse<CalendarSyncStatus | null>(storedStatus, null);
  // Reload the event list after every sync pass and when the choice changes.
  const key = `${chosen.join("|")}#${status?.atMs ?? 0}`;

  useEffect(() => {
    const ids = key.split("#")[0];
    if (!ids) return;
    let cancelled = false;
    void loadEvents(ids.split("|"), key, () => cancelled, setLoaded);
    return () => {
      cancelled = true;
    };
  }, [key]);

  const toggle = (id: string) => setChosenCalendarIds(chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id]);

  const title = <Stack.Screen options={{ title: "Calendar sync" }} />;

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
          <Text className="text-lg font-bold text-fg">Gigs straight from your calendar</Text>
          <Text className="text-fg">
            Choose the iPhone calendar where you keep your gigs (iCloud, Google, Outlook…). Every event there becomes a gig in SetVX, follows the
            event when it moves or is deleted, and your next gig goes to the Watch by itself.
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
  const events = current && "events" in current ? current.events : [];
  // Same filtering and keys as the sync (src/domain/calendarSync.ts).
  const keywords = parseKeywords(storedFilter);
  const matching = events.filter((e) => matchesKeywords(e, keywords));
  const keys = eventKeys(matching);
  const upcoming = (list: typeof events) =>
    list.filter((e) => {
      const d = draftFromEvent(e, keywords);
      return d && d.startUtcMs + d.lengthMin * 60_000 > now;
    });
  const skipped = upcoming(events).length - upcoming(matching).length;
  const rows = matching
    .map((event, i) => ({ event, key: keys[i], draft: draftFromEvent(event, keywords) }))
    .filter((r) => r.draft && r.draft.startUtcMs + r.draft.lengthMin * 60_000 > now)
    .sort((a, b) => a.draft!.startUtcMs - b.draft!.startUtcMs);
  const filterText = filterDraft ?? storedFilter ?? "";
  const saveFilter = () => {
    if (filterDraft == null) return;
    setCalendarFilter(filterDraft);
    setFilterDraft(null);
  };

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

      <View className="gap-2">
        <SectionTitle>ONLY EVENTS CONTAINING</SectionTitle>
        <TextInput
          value={filterText}
          onChangeText={setFilterDraft}
          onBlur={saveFilter}
          onSubmitEditing={saveFilter}
          placeholder="e.g. BOOKING"
          placeholderTextColor="#6b6b6b"
          autoCapitalize="characters"
          autoCorrect={false}
          returnKeyType="done"
          className="rounded-xl bg-surface px-4 py-3 text-base text-fg"
        />
        <Text className="text-muted">
          {keywords.length
            ? `Only events with ${keywords.map((k) => `"${k}"`).join(" or ")} in the title, location or notes become gigs (the word is removed from the club name). Others are ignored.`
            : "Empty: every timed event in the chosen calendars becomes a gig. Using your personal calendar? Enter the word your gig events have, e.g. BOOKING. Several words: separate with commas."}
        </Text>
      </View>

      {chosen.length ? (
        <Card>
          <Text className={status && !status.ok ? "font-semibold text-danger" : "text-fg"}>
            {!status
              ? "Not synced yet."
              : status.ok
                ? `Synced ${ago(status.atMs, now)}${status.created || status.updated || status.deleted ? ` · ${status.created} new, ${status.updated} updated, ${status.deleted} removed` : ""}.`
                : `Sync failed: ${status.error ?? "unknown error"}`}
          </Text>
          <Text className="text-xs text-muted">
            SetVX syncs whenever you open it. iOS doesn&apos;t let apps watch the calendar while they are closed, so open SetVX once after changing a
            gig in your calendar — the Watch then gets it automatically.
          </Text>
          <Button label="Sync now" variant="outline" small onPress={() => void syncCalendars()} />
        </Card>
      ) : (
        <Text className="text-muted">Choose the calendar(s) where you keep your gigs.</Text>
      )}

      {chosen.length ? (
        !current ? (
          <Text className="text-muted">Reading events…</Text>
        ) : "error" in current ? (
          <Text className="font-semibold text-danger">{current.error}</Text>
        ) : (
          <View className="gap-3">
            <SectionTitle>UPCOMING GIGS FROM YOUR CALENDAR</SectionTitle>
            {rows.length ? (
              <Card className="gap-0 p-0">
                {rows.map(({ event, key: k, draft }, i) => {
                  const gig = gigs.find((g) => g.calKey === k);
                  const isIgnored = !gig && ignored.has(k);
                  const when = summarizeGigTime(draft!.startUtcMs, draft!.lengthMin, zone, zone);
                  const detail = [when.venue, when.night, isIgnored ? "Removed from SetVX · tap to add it back" : null].filter(Boolean).join("\n");
                  return (
                    <View key={k}>
                      {i > 0 ? <Divider /> : null}
                      <Row
                        title={gig?.club ?? draft!.club}
                        detail={detail}
                        right={gig ? "›" : isIgnored ? "+" : "…"}
                        onPress={() => {
                          if (gig) router.push(`/gig/${gig.id}`);
                          else if (isIgnored) unignoreKey(k);
                          else void syncCalendars();
                        }}
                      />
                    </View>
                  );
                })}
              </Card>
            ) : (
              <Text className="text-muted">
                {keywords.length ? "No upcoming events with these words in the chosen calendars." : "No upcoming events with a start time in these calendars."}
              </Text>
            )}
            {skipped > 0 ? <Text className="text-xs text-muted">{skipped} other upcoming events ignored (not matching).</Text> : null}
          </View>
        )
      ) : null}
    </ScrollView>
  );
}
