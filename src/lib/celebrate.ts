import { useSyncExternalStore } from 'react';
// A queue of celebrations (a course reaching 100%). Several can land at once; they are shown as one popup with the rest listed under it.
export interface Earned { at: number; def: { id: string; title: string; desc: string; kind: 'course'; ids: string[]; cert?: string } }
export interface Celebration { main: Earned; also: Earned[] }
let queue: Celebration[] = [];
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export function celebrate(list: Earned[]) {
  if (!list.length) return;
  queue = [...queue, { main: list[0]!, also: list.slice(1) }];
  emit();
}
export const dismissCelebration = () => { queue = queue.slice(1); emit(); };

export const useCelebration = (): { current: Celebration | null; waiting: number } => {
  const q = useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => queue);
  return { current: q[0] ?? null, waiting: Math.max(0, q.length - 1) };
};
