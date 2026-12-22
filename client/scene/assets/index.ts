/** The asset layer: scene code asks for a name and gets a sprite with the right size and anchor. */
import { Assets, CanvasSource, Rectangle, Sprite, Texture } from 'pixi.js';
import { ART } from './art.ts';
import type { ArtDef, AssetName } from './art.ts';
import { REPLACEMENTS } from './manifest.ts';

export type { AssetName } from './art.ts';

export interface SceneAssets {
  get(name: AssetName): Texture;
  /** A sprite whose position is the asset's anchor. */
  sprite(name: AssetName, tint?: string | number): Sprite;
  size(name: AssetName): { w: number; h: number };
  destroy(): void;
}

const PAGE = 2048;
const GAP = 3;

/** Draws every asset once into a few shared textures, so the whole scene batches into a handful of draw calls. */
export async function loadAssets(replacements: Partial<Record<AssetName, string>> = REPLACEMENTS): Promise<SceneAssets> {
  const textures = new Map<AssetName, Texture>();
  const pages: CanvasSource[] = [];
  const replaced: Texture[] = [];
  const defs = Object.entries(ART) as [AssetName, ArtDef][];

  for (const sharp of new Set(defs.map(([, d]) => d.sharp))) {
    const group = defs.filter(([, d]) => d.sharp === sharp).sort((a, b) => b[1].h - a[1].h);
    let page: { ctx: CanvasRenderingContext2D; source: CanvasSource } | null = null;
    let x = 0;
    let y = 0;
    let row = 0;
    for (const [name, def] of group) {
      const w = Math.ceil(def.w * sharp);
      const h = Math.ceil(def.h * sharp);
      if (page && x + w > PAGE) {
        x = 0;
        y += row + GAP;
        row = 0;
      }
      if (!page || y + h > PAGE) {
        const canvas = document.createElement('canvas');
        canvas.width = canvas.height = PAGE;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('Canvas 2D is not available');
        page = { ctx, source: new CanvasSource({ resource: canvas, resolution: sharp, autoGenerateMipmaps: true, scaleMode: 'linear', mipmapFilter: 'linear' }) };
        pages.push(page.source);
        x = y = row = 0;
      }
      const { ctx, source } = page;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x, y, w, h);
      ctx.clip();
      ctx.translate(x, y);
      ctx.scale(sharp, sharp);
      ctx.translate(def.ax, def.ay);
      def.draw(ctx);
      ctx.restore();
      textures.set(name, new Texture({
        source, frame: new Rectangle(x / sharp, y / sharp, def.w, def.h),
        defaultAnchor: { x: def.ax / def.w, y: def.ay / def.h },
      }));
      x += w + GAP;
      row = Math.max(row, h);
    }
  }

  await Promise.all((Object.entries(replacements) as [AssetName, string][]).map(async ([name, url]) => {
    try {
      const loaded = await Assets.load<Texture>(url);
      const def: ArtDef = ART[name];
      // Same picture, measured in world units instead of pixels.
      const { source } = loaded;
      const scaled = new Texture({
        source, defaultAnchor: { x: def.ax / def.w, y: def.ay / def.h },
        frame: new Rectangle(0, 0, source.width, source.height), orig: new Rectangle(0, 0, def.w, def.h),
        trim: new Rectangle(0, 0, def.w, def.h),
      });
      replaced.push(scaled);
      textures.get(name)?.destroy(false);
      textures.set(name, scaled);
    } catch (error) {
      console.warn(`Scene art "${name}" failed to load, using the drawn version`, error);
    }
  }));

  const get = (name: AssetName) => textures.get(name)!;
  return {
    get,
    sprite(name, tint = 0xffffff) {
      const sprite = new Sprite(get(name));
      sprite.tint = tint;
      return sprite;
    },
    size: (name) => ({ w: ART[name].w, h: ART[name].h }),
    destroy() {
      // Replacement images live in Pixi's shared cache and may be used by another scene.
      for (const t of textures.values()) t.destroy(false);
      for (const p of pages) p.destroy();
    },
  };
}
