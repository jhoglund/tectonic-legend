import { useSyncExternalStore } from 'react';

/**
 * How the solving screen is laid out, and for which hand (ADR-0032).
 *
 * Kept on the device and out of the player profile on purpose. It is a fact
 * about this phone and the hand holding it, and the profile syncs as one blob
 * by `updatedAt`: a layout change stamped there could overwrite progress made
 * on another device.
 */
export type PlayLayout = 'standard' | 'side';
export type PlayHand = 'left' | 'right';

export interface PlayLayoutPreference {
  layout: PlayLayout;
  hand: PlayHand;
}

const KEY = 'tectonic.playLayout';

export const DEFAULT_PLAY_LAYOUT: PlayLayoutPreference = {
  layout: 'standard',
  hand: 'right',
};

export const PLAY_LAYOUT_LABEL: Record<PlayLayout, string> = {
  standard: 'Standard',
  side: 'Side keys',
};

/** Read a stored preference, falling back field by field on anything unknown. */
export function parsePlayLayout(raw: string | null): PlayLayoutPreference {
  if (!raw) return DEFAULT_PLAY_LAYOUT;
  try {
    const stored = JSON.parse(raw) as Partial<PlayLayoutPreference> | null;
    return {
      layout: stored?.layout === 'side' ? 'side' : 'standard',
      hand: stored?.hand === 'left' ? 'left' : 'right',
    };
  } catch {
    return DEFAULT_PLAY_LAYOUT;
  }
}

/** One line naming the choice. Standard has no hand, so it names none. */
export function describePlayLayout({ layout, hand }: PlayLayoutPreference): string {
  return layout === 'standard'
    ? PLAY_LAYOUT_LABEL.standard
    : `${PLAY_LAYOUT_LABEL[layout]}, ${hand}`;
}

function load(): PlayLayoutPreference {
  if (typeof localStorage === 'undefined') return DEFAULT_PLAY_LAYOUT;
  try {
    return parsePlayLayout(localStorage.getItem(KEY));
  } catch {
    return DEFAULT_PLAY_LAYOUT;
  }
}

let current = load();
const listeners = new Set<() => void>();

export function getPlayLayout(): PlayLayoutPreference {
  return current;
}

export function setPlayLayout(change: Partial<PlayLayoutPreference>): void {
  current = { ...current, ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    // Storage is full or blocked: the choice still holds until the app closes.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The current preference. Every reader updates when it changes. */
export function usePlayLayout(): PlayLayoutPreference {
  return useSyncExternalStore(subscribe, getPlayLayout);
}
