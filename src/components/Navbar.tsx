"use client";
import RepmarkBrand from "@/components/RepmarkBrand";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

const links = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/form-coach", label: "AI Form Trainer" },
  { href: "/nutrition", label: "Nutrition" },
  { href: "/coach", label: "Coach" },
];

export default function Navbar() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <header className="sticky top-0 z-40 w-full bg-gradient-to-b from-black/85 via-black/65 backdrop-blur-md border-b border-white/10">
      <nav
        className="max-w-[1100px] mx-auto flex items-center justify-between px-4 py-3 gap-3"
        aria-label="Main navigation"
      >
        {/* Brand */}
        <RepmarkBrand className="w-36"/>

        {/* Desktop links */}
        <div className="hidden md:flex gap-2 items-center">
          {links.map((l) => {
            const isActive = pathname?.startsWith(l.href);
            return (
              <Link
                key={l.href}
                href={l.href}
                className={`px-3 py-2 rounded-md text-sm font-medium transition-all duration-200 ${
                  isActive
                    ? "bg-white text-black shadow-lg"
                    : "text-white/90 hover:text-white hover:bg-white/10"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </div>

        {/* Mobile menu button */}
        <button
          onClick={() => setOpen((s) => !s)}
          aria-label="Toggle menu"
          className="md:hidden w-9 h-9 rounded-md bg-white/10 border border-white/20 flex items-center justify-center text-white hover:bg-white/20 transition"
        >
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            {open ? (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M6 18L18 6M6 6l12 12"
              />
            ) : (
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M4 6h16M4 12h16M4 18h16"
              />
            )}
          </svg>
        </button>
      </nav>

      {/* Mobile menu drawer */}
      <div
        className={`md:hidden bg-black/80 backdrop-blur-md overflow-hidden transition-max-height duration-200 ${
          open ? "max-h-64" : "max-h-0"
        }`}
      >
        <nav className="flex flex-col px-4 py-3 space-y-2">
          {links.map((l) => {
            const isActive = pathname?.startsWith(l.href);
            return (
              <Link
                key={l.href + "-mobile"}
                href={l.href}
                onClick={() => setOpen(false)}
                className={`block px-3 py-2 rounded-md text-sm font-medium transition-colors ${
                  isActive
                    ? "bg-white text-black"
                    : "text-white/90 hover:text-white hover:bg-white/10"
                }`}
              >
                {l.label}
              </Link>
            );
          })}
        </nav>
      </div>
    </header>
  );
}

