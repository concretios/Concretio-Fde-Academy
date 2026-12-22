import { useState } from 'react';

/** A course's cover picture as learners see it. It draws nothing when the file cannot be loaded, so a broken picture never shows. */
export function CoverImg({ src, className }: { src?: string | null; className: string }) {
  const [bad, setBad] = useState(false);
  if (!src || bad) return null;
  return <div className={className}><img src={src} alt="" loading="lazy" decoding="async" onError={() => setBad(true)} /></div>;
}
