"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, Menu, X } from "lucide-react";

const links = [
  { href: "/#how-it-works", label: "How it works" },
  { href: "/#features", label: "Features" },
  { href: "/#methodology", label: "Methodology" },
  { href: "/#faq", label: "FAQ" },
];

function BrandMark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
      <path d="M4 4h24v24H4z" fill="none" stroke="currentColor" strokeWidth="1.2" />
      <path d="M9 22V10h5.2c3.5 0 5.8 1.9 5.8 5.1s-2.3 5.1-5.8 5.1H9Zm4.8-3.2c1.3 0 2.1-.6 2.1-1.8s-.8-1.8-2.1-1.8h-1.1v3.6h1.1Z" fill="currentColor" />
      <path d="M22 10v12" stroke="currentColor" strokeWidth="1.2" />
    </svg>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/" aria-label="TokenWise home" onClick={() => setOpen(false)}>
          <BrandMark />
          <span>TokenWise</span>
        </Link>
        <nav aria-label="Main navigation" className="desktop-nav">
          {links.map((link) => <Link key={link.href} href={link.href}>{link.label}</Link>)}
        </nav>
        <Link className="button header-cta" href="/calculator">
          Calculate Cost <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
        <button
          className="menu-toggle"
          type="button"
          aria-label={open ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={open}
          aria-controls="mobile-navigation"
          onClick={() => setOpen(!open)}
        >
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
      <nav id="mobile-navigation" aria-label="Mobile navigation" className={`mobile-nav${open ? " is-open" : ""}`}>
        {links.map((link) => (
          <Link key={link.href} href={link.href} onClick={() => setOpen(false)}>{link.label}</Link>
        ))}
        <Link href="/calculator" onClick={() => setOpen(false)}>Calculate Cost <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </nav>
    </header>
  );
}
