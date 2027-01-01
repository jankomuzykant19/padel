import { useSyncExternalStore } from "react";

export type RecentSession = { pin: string; name: string };

const RECENT = "punto:recent";
const LINEUP = "punto:lineup";

function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "") as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage can be blocked or full; these are only conveniences.
  }
}

const noSubscription = () => () => {};

/** False during server render and hydration, true once localStorage is usable. */
export function useOnDevice(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
}

export const getRecentSessions = () => read<RecentSession[]>(RECENT, []);

export function rememberSession(session: RecentSession) {
  const others = getRecentSessions().filter(({ pin }) => pin !== session.pin);
  write(RECENT, [session, ...others].slice(0, 3));
}

export function forgetSession(pin: string) {
  write(
    RECENT,
    getRecentSessions().filter((session) => session.pin !== pin),
  );
}

export const getLastLineup = () => read<string[]>(LINEUP, []);
export const rememberLineup = (names: string[]) => write(LINEUP, names);

/** Native share sheet, or the clipboard where there is none. */
export async function share(data: {
  title: string;
  text?: string;
  url: string;
}): Promise<"shared" | "copied" | "cancelled"> {
  try {
    if (navigator.share) {
      await navigator.share(data);
      return "shared";
    }
    await navigator.clipboard.writeText(
      [data.text, data.url].filter(Boolean).join("\n"),
    );
    return "copied";
  } catch {
    return "cancelled";
  }
}
