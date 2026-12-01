"use client";

import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { Icon } from "./components/ui";
import { failsafe } from "./components/motion";
import { Runner } from "./components/Runner";
import { Backdrop, SiteFooter, SiteNav } from "./components/SiteNav";

gsap.registerPlugin(useGSAP);

// The front page stays deliberately simple: headline, upload, results.
// Samples, the reply editor, how it works and the API live in the Demo tab.
export default function Home() {
  const page = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      mm.add("(prefers-reduced-motion: no-preference)", (ctx) => {
        gsap
          .timeline({ defaults: { ease: "power3.out" } })
          .from(".nav", { y: -16, opacity: 0, duration: 0.5 })
          .from(".hero-word", { yPercent: 110, opacity: 0, duration: 0.8, stagger: 0.06 }, "-=0.3")
          .from(".home-sub", { y: 12, opacity: 0, duration: 0.5 }, "-=0.5")
          .from(".runner", { y: 28, opacity: 0, scale: 0.985, duration: 0.7 }, "-=0.35")
          .from(".home-points li", { y: 10, opacity: 0, duration: 0.4, stagger: 0.06 }, "-=0.35");
        gsap.to(".blob-1", { x: 60, y: 40, duration: 9, repeat: -1, yoyo: true, ease: "sine.inOut" });
        gsap.to(".blob-2", { x: -50, y: 30, duration: 11, repeat: -1, yoyo: true, ease: "sine.inOut" });
        gsap.to(".blob-3", { x: 30, y: -40, duration: 13, repeat: -1, yoyo: true, ease: "sine.inOut" });
        return failsafe(ctx, 2000);
      });
      return () => mm.revert();
    },
    { scope: page },
  );

  return (
    <div ref={page} className="page" id="top">
      <Backdrop />
      <SiteNav />

      <main className="home">
        <header className="home-hero">
          <span className="eyebrow">RSVP agent</span>
          <h1>
            {["Get", "the", "headcount"].map((w) => (
              <span className="hero-mask" key={w}>
                <span className="hero-word">{w}</span>
              </span>
            ))}
            <span className="hero-mask">
              <span className="hero-word accent">right.</span>
            </span>
          </h1>
          <p className="home-sub">Upload the guest list. Get one reliable headcount and dietary summary back, with nobody chasing guests.</p>
        </header>

        <div className="home-card">
          <Runner mode="simple" />
        </div>

        <ul className="home-points" aria-label="What the agent guarantees">
          <li>
            <Icon.Crown size={15} /> VIPs first, never over capacity
          </li>
          <li>
            <Icon.Bell size={15} /> Max 2 reminders, 1 clarifying question
          </li>
          <li>
            <Icon.Shield size={15} /> Guests and host only, never the caterer
          </li>
        </ul>
      </main>

      <SiteFooter />
    </div>
  );
}
