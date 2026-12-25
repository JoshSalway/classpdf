import { afterEach, describe, expect, it, vi } from 'vitest';
import { ShortcutsManager } from '../js/logic/shortcuts';
import { initFullWidthMode } from '../js/utils/full-width';
import { getStoredItem, setStoredItem } from '../js/utils/safe-storage';
import { getSavedTemplateNames } from '../js/workflow/serialization';

// The node registry loads every PDF engine, which jsdom cannot do.
vi.mock('../js/workflow/nodes/registry', () => ({}));

afterEach(() => {
  vi.unstubAllGlobals();
  localStorage.clear();
});

function blockStorage() {
  const denied = () => {
    throw new DOMException('Access is denied', 'SecurityError');
  };
  vi.stubGlobal('localStorage', { getItem: denied, setItem: denied });
}

describe('safe-storage', () => {
  it('round-trips a value', () => {
    setStoredItem('compactMode', 'true');
    expect(getStoredItem('compactMode')).toBe('true');
  });

  it('does not throw when storage is blocked', () => {
    blockStorage();
    expect(getStoredItem('compactMode')).toBeNull();
    expect(() => setStoredItem('compactMode', 'true')).not.toThrow();
  });

  it('applies full width on tool pages when storage is blocked', () => {
    blockStorage();
    document.body.innerHTML =
      '<div id="tool-uploader" class="max-w-2xl"></div>';
    initFullWidthMode();
    expect(document.getElementById('tool-uploader')?.className).toBe('');
  });

  it('lists no workflow templates when storage is blocked', () => {
    blockStorage();
    expect(getSavedTemplateNames()).toEqual([]);
  });

  it.each(['null', '[]', '{"merge":1}', 'not json'])(
    'falls back to default shortcuts when the stored value is %s',
    (stored) => {
      setStoredItem('bentopdf_shortcuts', stored);
      expect(() => ShortcutsManager.init()).not.toThrow();
      expect(ShortcutsManager.getShortcut('merge')).toBe('mod+shift+m');
    }
  );
});
