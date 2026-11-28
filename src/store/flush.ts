/** Open pages register a save function here. Move, rename and delete call flushAll() first,
 *  so a late autosave can never write to a path that no longer exists. */
const fns = new Set<() => Promise<void>>();

export function registerFlush(fn: () => Promise<void>): () => void {
  fns.add(fn);
  return () => {
    fns.delete(fn);
  };
}

export async function flushAll(): Promise<void> {
  await Promise.all([...fns].map((f) => f().catch(() => {})));
}
