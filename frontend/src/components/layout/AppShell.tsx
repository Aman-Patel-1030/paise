"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { formatNumber } from "@/lib/format";
import { useBalance } from "@/lib/hooks/useDashboardData";
import styles from "./AppShell.module.css";

/** Coin balance, always in the header, on every page. */
function BalancePill() {
  const { data: balance, isLoading } = useBalance();
  const [pulse, setPulse] = useState(false);
  const previous = useRef<number | null>(null);

  // Pulse when the number changes, including on the optimistic deduction.
  useEffect(() => {
    if (balance == null) return;
    if (previous.current !== null && previous.current !== balance.balance) {
      setPulse(true);
      const timer = window.setTimeout(() => setPulse(false), 320);
      return () => window.clearTimeout(timer);
    }
    previous.current = balance.balance;
  }, [balance]);

  return (
    <Link
      href="/rewards"
      className={[styles.balance, pulse ? styles.balancePulse : ""].filter(Boolean).join(" ")}
      aria-label={
        balance ? `${formatNumber(balance.balance)} coins. Go to rewards.` : "Loading coin balance"
      }
    >
      <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="8" cy="8" r="6.5" fill="currentColor" opacity="0.32" />
        <circle cx="8" cy="8" r="3.2" fill="currentColor" />
      </svg>
      {isLoading || !balance ? "—" : formatNumber(balance.balance)}
    </Link>
  );
}

/**
 * Theme toggle.
 *
 * The stored preference is applied by an inline script in the document head
 * (see layout.tsx) so the correct theme is painted on the very first frame;
 * doing it here would flash the light theme before hydration.
 */
function ThemeToggle() {
  const [theme, setTheme] = useState<"light" | "dark">("light");

  useEffect(() => {
    setTheme(
      (document.documentElement.getAttribute("data-theme") as "light" | "dark" | null) ?? "light",
    );
  }, []);

  function toggle() {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      window.localStorage.setItem("paise-theme", next);
    } catch {
      // Private browsing can refuse storage; the toggle should still work.
    }
  }

  return (
    <button
      type="button"
      className={styles.themeToggle}
      onClick={toggle}
      aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
    >
      {theme === "dark" ? (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <circle cx="10" cy="10" r="3.4" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M10 2.5v1.8M10 15.7v1.8M17.5 10h-1.8M4.3 10H2.5M15.3 4.7l-1.3 1.3M6 14l-1.3 1.3M15.3 15.3 14 14M6 6 4.7 4.7"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      ) : (
        <svg width="17" height="17" viewBox="0 0 20 20" fill="none" aria-hidden="true">
          <path
            d="M16.5 11.8A7 7 0 0 1 8.2 3.5a7 7 0 1 0 8.3 8.3Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      )}
    </button>
  );
}

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/rewards", label: "Rewards" },
];

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();

  return (
    <>
      <a href="#main" className="skipLink">
        Skip to content
      </a>

      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link href="/" className={styles.brand}>
            <span className={styles.logo} aria-hidden="true">
              <svg width="15" height="15" viewBox="0 0 16 16" fill="none">
                <circle cx="8" cy="8" r="5.5" stroke="currentColor" strokeWidth="1.6" />
                <path d="M8 5v6M6 7h4" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
              </svg>
            </span>
            <span className={styles.brandName}>Paise</span>
          </Link>

          <nav className={styles.nav} aria-label="Main">
            {NAV.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className={[styles.navLink, pathname === item.href ? styles.navActive : ""]
                  .filter(Boolean)
                  .join(" ")}
                aria-current={pathname === item.href ? "page" : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <span className={styles.spacer} />

          <BalancePill />
          <ThemeToggle />
        </div>
      </header>

      <main id="main" className={styles.main}>
        {children}
      </main>
    </>
  );
}

export function PageHead({ title, subtitle }: { title: string; subtitle?: string }) {
  return (
    <div className={styles.pageHead}>
      <h1 className={styles.pageTitle}>{title}</h1>
      {subtitle ? <p className={styles.pageSubtitle}>{subtitle}</p> : null}
    </div>
  );
}
