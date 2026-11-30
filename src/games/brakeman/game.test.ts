import { describe, expect, it } from 'vitest';
import brakeman, { inputFrom } from './game';

describe('the brakeman', () => {
  it('registers as the brakeman', () => {
    expect(brakeman.id).toBe('brakeman');
    expect(brakeman.name).toBe('The Brakeman');
    expect(brakeman.description.trim()).not.toBe('');
  });

  it('brakes on Space, ↓ or the pointer, and leans with ← and →', () => {
    expect(inputFrom(new Set(), false)).toEqual({ brake: false, lean: 0 });
    expect(inputFrom(new Set(['Space']), false).brake).toBe(true);
    expect(inputFrom(new Set(['ArrowDown']), false).brake).toBe(true);
    expect(inputFrom(new Set(), true).brake).toBe(true);
    expect(inputFrom(new Set(['ArrowLeft']), false).lean).toBe(-1);
    expect(inputFrom(new Set(['ArrowRight']), false).lean).toBe(1);
    expect(inputFrom(new Set(['ArrowLeft', 'ArrowRight']), false).lean).toBe(0);
  });
});
