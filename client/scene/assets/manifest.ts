import type { AssetName } from './art.ts';

/**
 * Final art goes here: asset name to image URL. Anything not listed uses the drawn version.
 * Sizes and anchors stay as listed in ASSETS.md, so the scene code never changes.
 *
 *   import crateBody from './files/crate-body.png';
 *   export const REPLACEMENTS = { 'crate.body': crateBody };
 */
export const REPLACEMENTS: Partial<Record<AssetName, string>> = {};
