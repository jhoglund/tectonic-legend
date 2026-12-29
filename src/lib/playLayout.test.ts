import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_PLAY_LAYOUT,
  describePlayLayout,
  getPlayLayout,
  parsePlayLayout,
  setPlayLayout,
} from './playLayout';

describe('parsePlayLayout', () => {
  it('starts everyone on the standard layout, right hand', () => {
    expect(parsePlayLayout(null)).toEqual({ layout: 'standard', hand: 'right' });
  });

  it('reads back a stored choice', () => {
    expect(parsePlayLayout('{"layout":"side","hand":"left"}')).toEqual({
      layout: 'side',
      hand: 'left',
    });
  });

  it('keeps the valid field when the other is unknown', () => {
    expect(parsePlayLayout('{"layout":"diagonal","hand":"left"}')).toEqual({
      layout: 'standard',
      hand: 'left',
    });
  });

  it('falls back on broken storage', () => {
    expect(parsePlayLayout('{oops')).toEqual(DEFAULT_PLAY_LAYOUT);
    expect(parsePlayLayout('null')).toEqual(DEFAULT_PLAY_LAYOUT);
  });
});

describe('setPlayLayout', () => {
  afterEach(() => {
    setPlayLayout(DEFAULT_PLAY_LAYOUT);
    vi.unstubAllGlobals();
  });

  it('saves a choice so the next launch reads the same one', () => {
    const store = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    });
    setPlayLayout({ layout: 'side' });
    setPlayLayout({ hand: 'left' });
    expect(getPlayLayout()).toEqual({ layout: 'side', hand: 'left' });
    expect(parsePlayLayout([...store.values()][0])).toEqual(getPlayLayout());
  });
});

describe('describePlayLayout', () => {
  it('names the hand only where the hand changes something', () => {
    expect(describePlayLayout({ layout: 'side', hand: 'left' })).toBe('Side keys, left');
    expect(describePlayLayout({ layout: 'standard', hand: 'left' })).toBe('Standard');
  });
});
