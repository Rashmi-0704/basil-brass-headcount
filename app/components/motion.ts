import type gsap from "gsap";

/**
 * Content must never stay hidden behind an entrance animation. If the browser throttles
 * animation frames (background tab, slow device, headless capture), finish every finite
 * animation in this context after `ms` so the page always ends up fully visible.
 */
export function failsafe(ctx: gsap.Context | undefined, ms = 2500): () => void {
  const id = setTimeout(() => {
    const roots = new Set<gsap.core.Animation>();
    ctx?.getTweens().forEach((t: gsap.core.Animation) => {
      // detached records (no parent) are internal copies; finishing them would snap back to the start state
      if (!t.parent) return;
      // climb to the top-level animation (the one directly under the global timeline)
      let a: gsap.core.Animation = t;
      while (a.parent && a.parent.parent) a = a.parent;
      roots.add(a);
    });
    roots.forEach((a) => {
      if (a.repeat() !== -1 && a.progress() < 1) a.progress(1);
    });
  }, ms);
  return () => clearTimeout(id);
}
