"use client";

import { DEFAULT_PREFERENCES } from "@/lib/constants";
import type { UserPreferencesDTO } from "@/types";

const STORAGE_KEY = "promptflow_preferences_v1";

export function loadLocalPreferences(): UserPreferencesDTO {
  if (typeof window === "undefined") return { ...DEFAULT_PREFERENCES };
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<UserPreferencesDTO>;
    return { ...DEFAULT_PREFERENCES, ...parsed };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function saveLocalPreferences(patch: Partial<UserPreferencesDTO>): UserPreferencesDTO {
  const merged = { ...loadLocalPreferences(), ...patch };
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(merged));
    } catch {
      // Ignore storage quota errors
    }
  }
  return merged;
}

export async function syncPreferencesToServer(
  patch: Partial<UserPreferencesDTO>
): Promise<UserPreferencesDTO | null> {
  try {
    const res = await fetch("/api/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (json?.success && json.data) {
      saveLocalPreferences(json.data);
      return json.data as UserPreferencesDTO;
    }
    return null;
  } catch {
    return null;
  }
}
