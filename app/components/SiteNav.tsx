"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Logo } from "./ui";

const TABS = [
  { href: "/", label: "Headcount" },
  { href: "/live", label: "Live email" },
  { href: "/demo", label: "Demo" },
];

/** The one top bar shared by every page: brand on the left, three tabs on the right. */
export function SiteNav() {
  const path = usePathname() || "/";
  const active = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  return (
    <nav className="nav site-nav" aria-label="Main">
      <Link className="brand" href="/">
        <Logo size={34} />
        <span>
          <b>Basil &amp; Brass</b>
          <small>Events · Pune</small>
        </span>
      </Link>
      <div className="tabs-nav" role="tablist">
        {TABS.map((t) => (
          <Link key={t.href} href={t.href} role="tab" aria-selected={active(t.href)} className={`tab-link ${active(t.href) ? "is-active" : ""}`}>
            {t.label}
          </Link>
        ))}
      </div>
    </nav>
  );
}

export function SiteFooter() {
  return (
    <footer className="footer site-footer">
      <div className="brand">
        <Logo size={24} />
        <span>Basil &amp; Brass Events</span>
      </div>
      <span className="muted small">Talks to guests and the host only. Never the caterer.</span>
    </footer>
  );
}

export function Backdrop() {
  return (
    <div className="bg" aria-hidden>
      <div className="blob blob-1" />
      <div className="blob blob-2" />
      <div className="blob blob-3" />
      <div className="grain" />
    </div>
  );
}
