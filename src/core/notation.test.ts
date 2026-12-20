import { describe, expect, it } from 'vitest';
import { formatTiles, parseTiles } from './notation.ts';
import { tileLabel } from './tiles.ts';

describe('mpsz notation', () => {
  it('parses suits and honors in this project’s order', () => {
    const labels = parseTiles('19m 5p 9s 1z 5z 7z').map((kind) => tileLabel({ type: 'suit', kind }));
    expect(labels).toEqual(['一萬', '九萬', '五筒', '九條', '東', '中', '白']);
  });

  it('round-trips through formatTiles, sorted', () => {
    expect(formatTiles(parseTiles('9s 11z 312m'))).toBe('123m 9s 11z');
  });

  it('rejects malformed input', () => {
    expect(() => parseTiles('123')).toThrow(SyntaxError);
    expect(() => parseTiles('m')).toThrow(SyntaxError);
    expect(() => parseTiles('8z')).toThrow(SyntaxError);
    expect(() => parseTiles('12x')).toThrow(SyntaxError);
  });
});
