"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTheme } from "next-themes";
import { DEFAULT_PREFERENCES } from "@/lib/constants";
import {
  loadLocalPreferences,
  saveLocalPreferences,
  syncPreferencesToServer,
} from "@/lib/preferences";
import type { UserPreferencesDTO } from "@/types";

export function usePreferences() {
  const [preferences, setPreferences] = useState<UserPreferencesDTO>(DEFAULT_PREFERENCES);
  const [loaded, setLoaded] = useState(false);
  const { setTheme } = useTheme();
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingPatchRef = useRef<Partial<UserPreferencesDTO>>({});

  useEffect(() => {
    const initTimer = setTimeout(() => {
      const local = loadLocalPreferences();
      setPreferences(local);
      setLoaded(true);
    }, 0);

    let cancelled = false;
    fetch("/api/preferences")
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.success || !json.data) return;
        const merged = saveLocalPreferences(json.data);
        setPreferences(merged);
      })
      .catch(() => {
        // Offline or unauthenticated — keep local preferences
      });

    return () => {
      cancelled = true;
      clearTimeout(initTimer);
    };
  }, []);

  const updatePreferences = useCallback(
    (patch: Partial<UserPreferencesDTO>) => {
      setPreferences((prev) => {
        const next = { ...prev, ...patch };
        saveLocalPreferences(patch);
        return next;
      });

      if (patch.theme) {
        setTheme(patch.theme);
      }

      pendingPatchRef.current = { ...pendingPatchRef.current, ...patch };
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(() => {
        const batch = { ...pendingPatchRef.current };
        pendingPatchRef.current = {};
        if (Object.keys(batch).length > 0) {
          void syncPreferencesToServer(batch);
        }
      }, 450);
    },
    [setTheme]
  );

  return { preferences, loaded, updatePreferences };
}
