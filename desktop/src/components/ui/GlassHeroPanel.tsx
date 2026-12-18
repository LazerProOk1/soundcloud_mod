import type React from 'react';
import { memo } from 'react';

interface GlassHeroPanelProps {
  className?: string;
  children: React.ReactNode;
}

/**
 * Hero block for profile / artist / album pages. Flat on the page (no glass card,
 * frame or glow), with a shared listening-surface inset.
 */
function GlassHeroPanelImpl({ className, children }: GlassHeroPanelProps) {
  return <div className={`studio-entity-identity relative ${className ?? ''}`}>{children}</div>;
}

export const GlassHeroPanel = memo(GlassHeroPanelImpl);
