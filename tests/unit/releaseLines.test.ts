import { describe, expect, it } from 'vitest';
import { availableForOrderLine, validateReleaseLines } from '../../assets/client/releaseLines.js';

const lines = [{ lineNo: 1, quantity: 5 }, { lineNo: 2, quantity: 8 }];

describe('release line quantities', () => {
  it('allocates legacy release records to lines in order', () => {
    const legacy = [{ orderId: 'po-1', quantity: 7 }];
    expect(availableForOrderLine(1, lines, legacy, 'po-1')).toBe(0);
    expect(availableForOrderLine(2, lines, legacy, 'po-1')).toBe(6);
  });

  it('restores availability for voided releases and tracks new line allocations', () => {
    const releases = [
      { orderId: 'po-1', quantity: 3, lines: [{ lineNo: 1, quantity: 3 }] },
      { orderId: 'po-1', quantity: 2, lines: [{ lineNo: 2, quantity: 2 }], voidedAt: '2026-12-01T00:00:00Z' },
    ];
    expect(availableForOrderLine(1, lines, releases, 'po-1')).toBe(2);
    expect(availableForOrderLine(2, lines, releases, 'po-1')).toBe(8);
  });

  it('rejects duplicate lines and quantities beyond a line balance', () => {
    const result = validateReleaseLines([{ lineNo: 1, quantity: 4 }, { lineNo: 1, quantity: 1 }], lines, [], 'po-1');
    expect(result.valid).toBe(false);
    expect(result.errors).toContain('Line 1 is invalid or duplicated.');
    expect(validateReleaseLines([{ lineNo: 2, quantity: 9 }], lines, [], 'po-1').valid).toBe(false);
  });
});
