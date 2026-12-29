"use client";

import { useQuery } from "@tanstack/react-query";
import { LogOut, Menu, Search } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { useEffect, useState } from "react";
import clsx from "clsx";
import { AssistantDock } from "@/components/assistant/AssistantDock";
import { SearchCommand, SearchTrigger } from "@/components/SearchCommand";
import { Avatar, DropdownItem, DropdownMenu, Sheet } from "@/components/ui";
import { api } from "@/lib/api";
import { isActive } from "@/lib/nav.mjs";
import { authConfigured, supabaseBrowser } from "@/lib/supabase";
import { closeGuestSession, exitGuestWorkspace, isGuestWorkspace, LOCAL_GUEST_COOKIE } from "@/lib/localGuest";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/agents", label: "Agents" },
  { href: "/insights", label: "Insights" },
  { href: "/chat", label: "Chat" },
];

function ThemeControl() {
  const { theme, setTheme } = useTheme();
  return (
    <select aria-label="Color theme" value={theme ?? "dark"}
      onChange={(event) => setTheme(event.target.value)}
      className="h-9 max-w-22 rounded-sm border border-line bg-surface px-1.5 text-xs text-ink sm:px-2">
      <option value="dark">Dark</option>
      <option value="light">Light</option>
      <option value="system">System</option>
    </select>
  );
}

function HealthDot({ compact = false }: { compact?: boolean }) {
  const { data, isError } = useQuery({
    queryKey: ["health"],
    queryFn: api.health,
    refetchInterval: 30_000,
  });
  const ok = !isError && data?.database === "ok";
  return (
    <span
      className="flex items-center gap-1.5 text-xs text-ink-2"
      title={`backend: ${ok ? "healthy" : "unreachable or degraded"}`}
    >
      <span className={clsx("size-2 shrink-0 rounded-full", ok ? "bg-gain" : "bg-loss")} />
      {!compact && (ok ? "live" : "offline")}
    </span>
  );
}

/** NSE session status + IST clock (presentational; client-side, IST has no DST). */
function MarketClock() {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <div className="h-5 w-40" />;
  const istMs = now.getTime() + 330 * 60_000;
  const ist = new Date(istMs);
  const day = ist.getUTCDay();
  const mins = ist.getUTCHours() * 60 + ist.getUTCMinutes();
  const open = day >= 1 && day <= 5 && mins >= 555 && mins < 930; // 09:15–15:30
  const time = now.toLocaleTimeString("en-IN", {
    timeZone: "Asia/Kolkata",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  });
  return (
    <span className="flex items-center gap-2 whitespace-nowrap text-xs">
      <span
        className={clsx(
          "size-2 shrink-0 rounded-full",
          open ? "bg-gain motion-safe:animate-pulse" : "bg-ink-3",
        )}
      />
      <span className="font-medium text-ink-2">{open ? "Live Market" : "Market Closed"}</span>
      <span className="tabular text-ink-3">{time} IST · NSE</span>
    </span>
  );
}

/** Account avatar and sign-out for signed-in users. */
function AccountMenu({ menuSide = "bottom" }: { menuSide?: "top" | "bottom" }) {
  const [account, setAccount] = useState<{ email: string; name: string } | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);
  useEffect(() => {
    if (!authConfigured()) return;
    supabaseBrowser()
      .auth.getUser()
      .then(({ data }) => {
        const email = data.user?.email;
        if (!email) return;
        const username = data.user?.user_metadata.username;
        setAccount({ email, name: (typeof username === "string" && username.trim()) || email });
      });
  }, []);
  if (!account) return null;
  const signOut = async () => {
    setSigningOut(true);
    setSignOutError(false);
    try {
      const { error } = await supabaseBrowser().auth.signOut();
      if (error) throw error;
    } catch {
      setSigningOut(false);
      setSignOutError(true);
      return;
    }
    // Phase 7: drop the floating-chat session so the next user starts fresh.
    try {
      localStorage.removeItem("assistant_session_id");
    } catch {
      /* localStorage unavailable — nothing to clear */
    }
    window.location.replace("/login");
  };
  return (
    <DropdownMenu
      label="Account"
      side={menuSide}
      triggerClassName="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50"
      trigger={<Avatar name={account.name} size="sm" />}
    >
      <div className="border-b border-line px-2.5 py-2">
        <div className="truncate text-sm font-medium text-ink" title={account.name}>
          {account.name}
        </div>
        <div className="truncate text-[11px] text-ink-3" title={account.email}>
          {account.name === account.email ? "Signed in" : account.email}
        </div>
      </div>
      <div className="pt-1">
        <DropdownItem onClick={(event) => { event.stopPropagation(); void signOut(); }}
          disabled={signingOut} className="hover:text-loss">
          <LogOut size={15} /> {signingOut ? "Signing out…" : "Sign out"}
        </DropdownItem>
        {signOutError && <p role="alert" className="px-2.5 py-2 text-sm text-loss">Could not sign out. Please try again.</p>}
      </div>
    </DropdownMenu>
  );
}

function NavList({ pathname, mobile = false, onNavigate }: {
  pathname: string;
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  return (
    <nav aria-label="Workspace" className={clsx(mobile ? "flex flex-col" : "flex items-stretch gap-6")}>
      {NAV.map(({ href, label }) => {
        const active = isActive(pathname, href);
        return (
          <Link key={href} href={href} onClick={onNavigate} aria-current={active ? "page" : undefined}
            className={clsx(
              "border-b-2 py-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-accent",
              mobile && "px-2",
              active ? "border-accent font-semibold text-ink" : "border-transparent text-ink-2 hover:text-ink",
            )}
          >
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

function Brand() {
  return (
    <Link href="/" aria-label="FinIntel dashboard" className="inline-flex items-center gap-2.5 text-ink">
      <span className="market-wordmark">FinIntel</span>
    </Link>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [navOpen, setNavOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [guest, setGuest] = useState(false);

  useEffect(() => {
    const activeGuest = isGuestWorkspace();
    setGuest(activeGuest);
    if (!activeGuest && !window.location.pathname.startsWith("/login") && authConfigured() &&
      document.cookie.split("; ").includes(`${LOCAL_GUEST_COOKIE}=1`)) {
      void supabaseBrowser().auth.getSession().then(({ data }) => {
        if (!data.session && !isGuestWorkspace()) window.location.replace("/login");
      });
    }
    const restartRestoredGuest = (event: PageTransitionEvent) => {
      if (event.persisted && isGuestWorkspace()) window.location.reload();
    };
    const closeGuest = () => {
      if (isGuestWorkspace()) closeGuestSession();
    };
    window.addEventListener("pageshow", restartRestoredGuest);
    window.addEventListener("pagehide", closeGuest);
    return () => {
      window.removeEventListener("pageshow", restartRestoredGuest);
      window.removeEventListener("pagehide", closeGuest);
    };
  }, [pathname]);

  useEffect(() => {
    setNavOpen(false);
    setSearchOpen(false);
  }, [pathname]);

  if (pathname.startsWith("/login")) {
    return <main className="min-h-screen">{children}</main>;
  }

  return (
    <div className="market-workspace min-h-screen min-w-0">
      <a href="#workspace-content" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-surface focus:p-3">
        Skip to content
      </a>
      <header className="sticky top-0 z-30 border-b border-line bg-surface">
        <div className="mx-auto flex h-[3.75rem] max-w-[88rem] items-center justify-between gap-3 px-4 sm:px-8">
          <div className="flex items-center gap-3">
            <button type="button" aria-label="Open menu" onClick={() => setNavOpen(true)}
              className="grid size-9 place-items-center border border-line text-ink-2 hover:bg-surface-2 lg:hidden">
              <Menu size={18} />
            </button>
            <Brand />
            <div className="ml-5 hidden xl:block"><NavList pathname={pathname} /></div>
          </div>
          <div className="flex items-center gap-3">
            <div className="hidden w-64 lg:block"><SearchTrigger className="w-full justify-start" onOpen={() => setSearchOpen(true)} /></div>
            <button type="button" aria-label="Search" onClick={() => setSearchOpen(true)}
              className="grid size-9 place-items-center border border-line text-ink-2 hover:bg-surface-2 lg:hidden">
              <Search size={17} />
            </button>
            <ThemeControl />
            {guest && (
              <DropdownMenu label="Guest workspace" trigger={<span className="text-sm text-ink-2">Guest</span>}>
                <p className="px-2.5 py-2 text-xs text-ink-2">Refreshing clears your activity.</p>
                <DropdownItem onClick={exitGuestWorkspace}>Exit guest mode</DropdownItem>
              </DropdownMenu>
            )}
            {!guest && <AccountMenu />}
          </div>
        </div>
        <div className="hidden border-t border-line lg:block xl:hidden">
          <div className="mx-auto flex max-w-[88rem] items-center justify-between gap-6 px-8">
            <NavList pathname={pathname} />
            <div className="flex items-center gap-4">
              {!guest && <HealthDot />}
              <MarketClock />
            </div>
          </div>
        </div>
      </header>

      <main id="workspace-content" className="mx-auto w-full min-w-0 max-w-[88rem] px-4 pb-20 pt-6 sm:px-8 lg:pt-9">
        {children}
      </main>
      <SearchCommand open={searchOpen} setOpen={setSearchOpen} />
      <AssistantDock />
      <Sheet open={navOpen} onClose={() => setNavOpen(false)} side="left" title={<Brand />} label="Workspace menu">
        <div className="flex h-full flex-col gap-5 p-5">
          <NavList pathname={pathname} mobile onNavigate={() => setNavOpen(false)} />
          <div className="mt-auto border-t border-line pt-4"><MarketClock /></div>
        </div>
      </Sheet>
    </div>
  );
}
