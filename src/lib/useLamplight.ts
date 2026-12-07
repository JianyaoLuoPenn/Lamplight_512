// Attribution: Written with Claude Code (Anthropic, Claude Opus) under Jianyao Luo's direction,
// review and testing. See ATTRIBUTIONS.md.
import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "./supabase";
import { api, newRequestId, type Outcome } from "./api";
import { clearAllLocal, readLocal, writeLocal } from "./storage";
import { disablePushOnThisDevice, refreshPushRegistration } from "./push";
import { FISHER_LIBRARY } from "../places";
import {
  clockOffset,
  pendingEndSettled,
  preferencesToPayload,
  type LibraryState,
  type Membership,
  type MyState,
  type PendingEnd,
  type PreferenceVersion,
  type StudyRecord,
  authEmailToUsername,
  authErrorMessage,
  usernameToAuthEmail,
} from "./rules";
import type { Preferences } from "../data";

const POLL_MS = 20_000;

export type Lamplight = ReturnType<typeof useLamplight>;

/** Server-authoritative app state with cache, realtime signals, polling fallback and offline end sync. */
export function useLamplight() {
  const [authReady, setAuthReady] = useState(!supabase);
  const [userId, setUserId] = useState<string | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [me, setMe] = useState<MyState | null>(null);
  const [library, setLibrary] = useState<LibraryState | null>(null);
  const [offset, setOffset] = useState(0);
  const [online, setOnline] = useState(typeof navigator === "undefined" ? true : navigator.onLine);
  const [fresh, setFresh] = useState(false); // false while showing cached data
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [pendingEnd, setPendingEndState] = useState<PendingEnd | null>(null);
  const [lastRecord, setLastRecord] = useState<StudyRecord | null>(null);
  const userRef = useRef<string | null>(null);
  const seq = useRef(0);
  const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  userRef.current = userId;

  // ---- auth -----------------------------------------------------------------
  useEffect(() => {
    if (!supabase) return;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return;
      setUserId(data.session?.user.id ?? null);
      setEmail(data.session?.user.email ?? null);
      setAuthReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null);
      setEmail(session?.user.email ?? null);
      setAuthReady(true);
    });
    return () => {
      active = false;
      data.subscription.unsubscribe();
    };
  }, []);

  // Load this account's cache when the account changes.
  useEffect(() => {
    setFresh(false);
    setMe(readLocal<MyState>(userId, "me"));
    setLibrary(readLocal<LibraryState>(userId, "library"));
    setOffset(readLocal<number>(userId, "offset") ?? 0);
    setPendingEndState(readLocal<PendingEnd>(userId, "pendingEnd"));
    setLastRecord(readLocal<StudyRecord>(userId, "lastRecord"));
  }, [userId]);

  // ---- authoritative refresh -------------------------------------------------
  const refresh = useCallback(async () => {
    const uid = userRef.current;
    if (!uid || !supabase) return;
    const ticket = ++seq.current;
    const started = Date.now();
    const [mine, lib] = await Promise.all([api.myState(), api.libraryState(FISHER_LIBRARY.id)]);
    if (ticket !== seq.current || uid !== userRef.current) return; // a newer refresh superseded this one
    const finished = Date.now();
    if (mine.data) {
      setMe(mine.data);
      const o = clockOffset(mine.data.server_now, started, finished);
      setOffset(o);
      writeLocal(uid, "me", mine.data);
      writeLocal(uid, "offset", o);
    }
    if (lib.data) {
      setLibrary(lib.data);
      writeLocal(uid, "library", lib.data);
    }
    if (mine.data && lib.data) {
      setFresh(true);
      setLastSyncedAt(finished);
    } else if (mine.code === "network" || lib.code === "network") {
      setFresh(false);
    }
  }, []);

  const scheduleRefresh = useCallback(() => {
    if (refreshTimer.current) clearTimeout(refreshTimer.current);
    refreshTimer.current = setTimeout(() => void refresh(), 250);
  }, [refresh]);

  useEffect(() => {
    if (!userId) return;
    void refresh();
    void refreshPushRegistration().catch(() => undefined);
  }, [userId, refresh]);

  // Realtime is a hint; every event triggers an authoritative re-read.
  useEffect(() => {
    if (!userId || !supabase) return;
    const client = supabase;
    const channel = client
      .channel(`lamplight-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "table_activity", filter: `library_id=eq.${FISHER_LIBRARY.id}` }, scheduleRefresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "group_members", filter: `user_id=eq.${userId}` }, scheduleRefresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") scheduleRefresh();
      });
    return () => {
      void client.removeChannel(channel);
    };
  }, [userId, scheduleRefresh]);

  // Polling fallback + foreground / connectivity re-reads.
  useEffect(() => {
    if (!userId) return;
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    const onOnline = () => {
      setOnline(true);
      void refresh();
    };
    const onOffline = () => {
      setOnline(false);
      setFresh(false);
    };
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(poll);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [userId, refresh]);

  // ---- offline end sync -------------------------------------------------------
  const setPendingEnd = useCallback((value: PendingEnd | null) => {
    setPendingEndState(value);
    writeLocal(userRef.current, "pendingEnd", value);
  }, []);

  const rememberRecord = useCallback((record: StudyRecord | null) => {
    setLastRecord(record);
    writeLocal(userRef.current, "lastRecord", record);
  }, []);

  const syncing = useRef(false);
  useEffect(() => {
    if (!pendingEnd || !online || !userId || syncing.current) return;
    syncing.current = true;
    api
      .endStudy(pendingEnd.requestId, pendingEnd.membershipId, pendingEnd.endedAt)
      .then((result) => {
        if (pendingEndSettled(result)) {
          if (result.ok && (result as { record?: StudyRecord | null }).record) rememberRecord((result as { record: StudyRecord }).record);
          setPendingEnd(null);
          void refresh();
        }
      })
      .finally(() => {
        syncing.current = false;
      });
  }, [pendingEnd, online, userId, refresh, setPendingEnd, rememberRecord]);

  // ---- actions --------------------------------------------------------------
  const applyMembership = useCallback((membership: Membership | null) => {
    setMe((old) => (old ? { ...old, membership: membership ? { ...old.membership, ...membership } : null } : old));
  }, []);

  const actions = {
    refresh,
    /** Creates a username + password account and signs in. */
    async signUp(username: string, password: string) {
      if (!supabase) return { error: "not_configured" };
      const { data, error } = await supabase.auth.signUp({ email: usernameToAuthEmail(username), password });
      if (error) return { error: authErrorMessage(error.message) };
      if (!data.session) {
        // Happens only if "Confirm email" is still enabled in Supabase Auth settings.
        return { error: "Account created, but sign-in is blocked by an email-confirmation setting. Please contact the admin." };
      }
      return { error: null };
    },
    async signIn(username: string, password: string) {
      if (!supabase) return { error: "not_configured" };
      const { error } = await supabase.auth.signInWithPassword({ email: usernameToAuthEmail(username), password });
      return { error: error ? authErrorMessage(error.message) : null };
    },
    async changePassword(password: string) {
      if (!supabase) return { error: "not_configured" };
      const { error } = await supabase.auth.updateUser({ password });
      return { error: error ? authErrorMessage(error.message) : null };
    },
    async signOut() {
      await Promise.race([disablePushOnThisDevice(), new Promise((r) => setTimeout(r, 2500))]).catch(() => undefined);
      clearAllLocal();
      await supabase?.auth.signOut().catch(() => undefined);
      setMe(null);
      setLibrary(null);
      setPendingEndState(null);
      setLastRecord(null);
    },
    async setNickname(nickname: string) {
      const result = await api.setNickname(nickname);
      if (result.ok) await refresh();
      return result;
    },
    async setReminders(enabled: boolean) {
      const result = await api.setReminders(enabled);
      if (result.ok) setMe((old) => (old?.profile ? { ...old, profile: { ...old.profile, reminders_enabled: enabled } } : old));
      return result;
    },
    async setReminderInterval(minutes: number) {
      const result = await api.setReminderInterval(minutes);
      if (result.ok) setMe((old) => (old?.profile ? { ...old, profile: { ...old.profile, reminder_interval_minutes: minutes } } : old));
      return result;
    },
    async savePreferences(prefs: Preferences): Promise<Outcome<{ preference: PreferenceVersion }>> {
      const result = await api.savePreferences(newRequestId(), preferencesToPayload(prefs));
      if (result.ok) setMe((old) => (old ? { ...old, latest_preference: result.preference } : old));
      return result;
    },
    async adoptPreference(versionId: string) {
      const result = await api.adoptPreference(newRequestId(), versionId);
      if (result.ok) setMe((old) => (old ? { ...old, latest_preference: result.preference } : old));
      return result;
    },
    async claimSeat(tableId: string, allowSwap: boolean) {
      const result = await api.claimSeat(newRequestId(), tableId, allowSwap);
      if (result.ok) {
        applyMembership(result.membership);
        if (result.swapped_record_id) rememberRecord(null);
      }
      await refresh();
      return result;
    },
    async confirmArrival(membershipId: string) {
      const result = await api.confirmArrival(newRequestId(), membershipId);
      if (result.ok) applyMembership(result.membership);
      await refresh();
      return result;
    },
    /** Ends one specific session. Offline, it records a single pending end for that session. */
    async endStudy(membership: Membership): Promise<{ status: "ended" | "left" | "pending" | "error"; code?: string; record?: StudyRecord | null }> {
      const requestId = newRequestId();
      const endedAt = new Date(Date.now() + offset).toISOString();
      const queue = () => {
        setPendingEnd({
          membershipId: membership.id, requestId, endedAt, createdAt: new Date().toISOString(),
          arrivedAt: membership.arrived_at, area: membership.table?.area ?? "", floor: membership.table?.floor ?? 1,
          schoolGroupId: membership.snapshot.school_group_id, major: membership.snapshot.major,
        });
        return { status: "pending" as const };
      };
      if (!online || navigator.onLine === false) return queue();
      const result = await api.endStudy(requestId, membership.id, endedAt);
      if (!result.ok && (result.code === "network" || result.code === "offline")) return queue();
      if (!result.ok) return { status: "error", code: result.code };
      const record = (result as { record?: StudyRecord | null }).record ?? null;
      rememberRecord(record);
      await refresh();
      return { status: record ? "ended" : "left", record };
    },
  };

  const membership = me?.membership ?? null;
  return {
    configured: !!supabase,
    authReady,
    userId,
    username: authEmailToUsername(email),
    me,
    membership,
    library,
    offset,
    online,
    fresh,
    lastSyncedAt,
    pendingEnd,
    lastRecord,
    actions,
  };
}
