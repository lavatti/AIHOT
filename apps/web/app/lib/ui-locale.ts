// The reader's interface language (UI Locale). One store: the saved value in browser storage, read through
// browser-storage.ts. Server rendering and the first client render both use the English default, so hydration
// matches; the saved value is applied after hydration (and before paint for the appearance attributes, through
// APPEARANCE_BOOT_SCRIPT in local-state.ts). Changing it never changes the address, the content or any request.
import { useSyncExternalStore } from "react";
import { DEFAULT_UI_LOCALE, UI_LOCALE_KEY, parseUiLocale, type UiLocale } from "@aihot/contracts/ui-locale";
import { isLocalStorageEvent, readRaw, writeRaw } from "./browser-storage.ts";

// The value for this page view when browser storage is unavailable or refused the write.
let unsaved: UiLocale | undefined;
const listeners = new Set<() => void>();

function current(): UiLocale {
  return unsaved ?? parseUiLocale(readRaw(UI_LOCALE_KEY));
}

function notify() {
  for (const listener of listeners) listener();
}

function onStorage(event: StorageEvent) {
  if (!isLocalStorageEvent(event)) return;
  if (event.key === null || event.key === UI_LOCALE_KEY) {
    unsaved = undefined;
    notify();
  }
}

function subscribe(listener: () => void) {
  if (listeners.size === 0) window.addEventListener("storage", onStorage);
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) window.removeEventListener("storage", onStorage);
  };
}

/** Reads the current interface language synchronously (for route meta() outside React hooks). */
export function currentUiLocale(): UiLocale {
  return typeof window === "undefined" ? DEFAULT_UI_LOCALE : current();
}

/** Saves the reader's interface language and tells every component using it. Never navigates or requests anything. */
export function setUiLocale(locale: UiLocale): void {
  unsaved = writeRaw(UI_LOCALE_KEY, locale) ? undefined : locale;
  notify();
}

/** The interface language for the entire application (public and admin): always the reader's choice. */
export function useUiLocale(): UiLocale {
  return useSyncExternalStore(subscribe, current, () => DEFAULT_UI_LOCALE);
}
