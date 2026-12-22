import { describe, expect, it } from 'vitest';
import { along, fitCamera, isoPath, pathLength, pick, toGrid, toWorld } from './iso.ts';
import { chooseLayout, tallLayout, wideLayout } from './layout.ts';

describe('iso maths', () => {
  it('converts between grid and world both ways, at 2:1', () => {
    expect(toWorld(1, 0)).toEqual({ x: 32, y: 16 });
    const p = toWorld(3.5, -2);
    expect(toGrid(p.x, p.y)).toEqual({ gx: 3.5, gy: -2 });
  });

  it('walks along ground axes and ends exactly on target', () => {
    const path = isoPath({ x: 0, y: 0 }, { x: 64, y: 96 });
    expect(path).toHaveLength(3);
    for (let i = 1; i < path.length; i++) {
      expect(Math.abs((path[i]!.x - path[i - 1]!.x) / (path[i]!.y - path[i - 1]!.y))).toBeCloseTo(2);
    }
    expect(along(path, 0)).toEqual({ x: 0, y: 0 });
    expect(along(path, 1)).toEqual({ x: 64, y: 96 });
    expect(pathLength(path)).toBeGreaterThan(0);
  });

  it('copes with a path that goes nowhere', () => {
    expect(along(isoPath({ x: 5, y: 5 }, { x: 5, y: 5 }), 0.5)).toEqual({ x: 5, y: 5 });
  });

  it('fits a box inside the view', () => {
    const cam = fitCamera({ x0: -100, y0: 0, x1: 100, y1: 50 }, 400, 400);
    expect(cam).toEqual({ x: 0, y: 25, zoom: 2 });
  });

  it('gives small targets a 44px tap area and prefers the nearest', () => {
    const targets = [{ id: 'a', x: 100, y: 100, w: 10, h: 10 }, { id: 'b', x: 130, y: 100, w: 10, h: 10 }];
    expect(pick(targets, 80, 100)).toBe('a');
    expect(pick(targets, 117, 100)).toBe('b');
    expect(pick(targets, 100, 130)).toBeNull();
  });
});

describe('layouts', () => {
  it('uses a row for wide and short slots, and stacks for tall ones', () => {
    for (const n of [3, 4, 5, 6]) {
      expect(chooseLayout(n, 390, 220).kind).toBe('wide');
      expect(chooseLayout(n, 1200, 480).kind).toBe('wide');
      expect(chooseLayout(n, 390, 560).kind).toBe('tall');
    }
  });

  it('keeps every stall, waiting crate and the officer in frame and on the dock', () => {
    for (const n of [3, 4, 5, 6]) {
      for (const layout of [wideLayout(n), tallLayout(n)]) {
        const { bounds: b, dock } = layout;
        expect(layout.stalls).toHaveLength(n);
        for (const p of [...layout.stalls, ...layout.yard, layout.gate, layout.officer]) {
          expect(p.x > b.x0 && p.x < b.x1 && p.y > b.y0 && p.y < b.y1).toBe(true);
          const g = toGrid(p.x, p.y);
          expect(g.gx <= dock.gx1 && g.gy <= dock.gy1).toBe(true);
        }
      }
    }
  });
});
