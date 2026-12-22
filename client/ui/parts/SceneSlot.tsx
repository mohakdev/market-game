import { useUi } from '../context.ts';

/** Where the port is drawn. Takes no space when there is no scene. */
export function SceneSlot({ className = '' }: { className?: string }) {
  const { mountScene, hasScene } = useUi();
  if (!hasScene) return null;
  return <div className={`scene-slot ${className}`} ref={mountScene} role="img" aria-label="The port at night" />;
}
