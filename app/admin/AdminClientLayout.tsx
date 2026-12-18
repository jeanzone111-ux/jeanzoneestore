'use client';

import { useSingleFlightAction } from '@/lib/hooks/useSingleFlightAction';
import React, { useState, useEffect, Suspense, useCallback, useRef } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { toast } from 'sonner';
import { useOrderNotification } from '@/lib/hooks/useOrderNotification';
import { useSettings } from '@/lib/hooks/useSettings';
import { AdminConfirmProvider } from '@/components/admin/shared/AdminConfirmProvider';
import { getNavSections } from '@/components/admin/layout/adminNavSections';
import { AdminDesktopSidebar } from '@/components/admin/layout/AdminDesktopSidebar';
import { AdminMobileDrawer } from '@/components/admin/layout/AdminMobileDrawer';
import { AdminMobileBottomBar } from '@/components/admin/layout/AdminMobileBottomBar';
import { AdminHeader } from '@/components/admin/layout/AdminHeader';
import { AdminCommandPalette } from '@/components/admin/layout/AdminCommandPalette';
import { PullToRefresh } from '@/components/common/PullToRefresh';
import { resetBodyScrollLock } from '@/lib/hooks/useBodyScrollLock';
import { triggerPullRefresh } from '@/lib/utils/pullRefresh';
import { notifyAdminCountsChanged, subscribeAdminCountsRefresh } from '@/lib/utils/adminCountsSync';

function AdminLayoutContent({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const supabase = createClient();

  // Bumped only when a page has NO pull-to-refresh handler: remounting the
  // client subtree re-runs its `useEffect` fetches, which a bare
  // `router.refresh()` never does (server components alone would update).
  const [refreshNonce, setRefreshNonce] = useState(0);

  /**
   * Admin PWA pull-to-refresh (RULE PWA4).
   *
   * 1. Runs every page-level handler that subscribed via `usePullToRefresh`
   *    (Orders, Customers, Reviews, Messages, Leads, Abandoned Carts) — those
   *    bypass their SWR cache and hit the API directly.
   * 2. Always revalidates the server components (`router.refresh()`).
   * 3. If NO page subscribed (Products, Inventory, Dashboard, Categories,
   *    Collections…), bumps a key so the client subtree remounts and its own
   *    `useEffect` fetches run again. Without this the tray spun and the data
   *    never changed — the reported bug.
   */
  const handlePullRefresh = useCallback(async () => {
    notifyAdminCountsChanged();
    const handledByPage = await triggerPullRefresh();
    router.refresh();
    if (!handledByPage) {
      setRefreshNonce((n) => n + 1);
    }
  }, [router]);
  const mainContentRef = useRef<HTMLElement | null>(null);

  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isCommandPaletteOpen, setIsCommandPaletteOpen] = useState(false);
  const [adminEmail, setAdminEmail] = useState('');

  const { settings } = useSettings();
  const logoUrl = settings?.logo_url || settings?.favicon_url || null;
  const storeName = settings?.store_name || process.env.NEXT_PUBLIC_BRAND_NAME || 'Admin Console';

  // ⚠️ Client-only active state — avoids SSR/CSR hydration mismatch.
  const [mounted, setMounted] = useState(false);
  const [clientSearch, setClientSearch] = useState('');

  useEffect(() => {
    setMounted(true);
    setClientSearch(window.location.search || '');
    
    // 🌟 Enforce clean, high-contrast Light mode across Admin Console (Shopify/Stripe Standard)
    try {
      document.documentElement.classList.remove('dark');
      document.documentElement.classList.add('light');
      document.body.classList.remove('dark');
      document.body.classList.add('admin-shell', 'light');
    } catch (e) {
      // ignore
    }

    // Restore sidebar collapse state (default to collapsed on tablet 768-1023px)
    try {
      const savedCollapsed = localStorage.getItem('admin_sidebar_collapsed');
      if (savedCollapsed !== null) {
        setIsSidebarCollapsed(savedCollapsed === 'true');
      } else if (window.innerWidth >= 768 && window.innerWidth < 1024) {
        setIsSidebarCollapsed(true);
      }
    } catch (e) {
      // ignore local storage errors
    }

    return () => {
      document.body.classList.remove('admin-shell');
    };
  }, [pathname, searchParams]);

  // Global shortcut: Cmd+K / Ctrl+K opens Command Palette
  useEffect(() => {
    const handleGlobalKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleGlobalKeyDown);
    return () => window.removeEventListener('keydown', handleGlobalKeyDown);
  }, []);

  // Auto-close mobile drawer on route change
  useEffect(() => {
    setIsMobileMenuOpen(false);
  }, [pathname]);

  // Reset admin content scroll position to top on page or tab changes
  useEffect(() => {
    const mainEl = document.getElementById('admin-main-content');
    if (mainEl) {
      mainEl.scrollTop = 0;
    }
  }, [pathname, searchParams]);

  // 🔔 Real-time order notifications (sound + browser notification)
  useOrderNotification();

  // Ensure manifest is set to /admin-manifest.json for PWA install
  useEffect(() => {
    const existing = document.querySelector('link[rel="manifest"]');
    if (existing) {
      if (existing.getAttribute('href') !== '/admin-manifest.json') {
        existing.setAttribute('href', '/admin-manifest.json');
        existing.id = 'admin-manifest';
      }
    } else {
      const adminLink = document.createElement('link');
      adminLink.rel = 'manifest';
      adminLink.href = '/admin-manifest.json';
      adminLink.id = 'admin-manifest';
      document.head.appendChild(adminLink);
    }

    return () => {
      // On navigating back to storefront, restore /manifest.json
      const current = document.querySelector('link[rel="manifest"]');
      if (current && window.location.pathname && !window.location.pathname.startsWith('/admin')) {
        current.setAttribute('href', '/manifest.json');
      }
    };
  }, []);

  // 📊 Live Today's counts + admin profile email via same-origin /api/admin/counts
  const [todayCounts, setTodayCounts] = useState<Record<string, number>>({});
  const [aiEnabled, setAiEnabled] = useState(false);

  const fetchTodayCounts = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/counts', {
        cache: 'no-store',
        credentials: 'same-origin',
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data?.counts) {
        setTodayCounts(data.counts);
      }
      if (typeof data?.ai_enabled === 'boolean') {
        setAiEnabled(data.ai_enabled);
      }
      if (data?.adminEmail) {
        setAdminEmail((prev) => prev || data.adminEmail);
      }
    } catch (err) {
      console.warn(
        'Network issue while fetching admin badges (connection closed or blocked). Retrying next time...',
        err
      );
    }
  }, []);

  // Re-fetch on route navigation (e.g. /admin/orders <-> /admin/trash) and initial mount
  useEffect(() => {
    if (
      pathname?.startsWith('/admin/login') ||
      pathname?.startsWith('/admin/forgot-password') ||
      pathname?.startsWith('/admin/reset-password')
    ) {
      return;
    }
    fetchTodayCounts();
  }, [fetchTodayCounts, pathname]);

  // Keep header/sidebar badges live across mutations (delete/trash/restore/status) & realtime DB events
  useEffect(() => {
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefresh = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        fetchTodayCounts();
      }, 150);
    };

    const unsubEvents = subscribeAdminCountsRefresh(() => {
      fetchTodayCounts();
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        scheduleRefresh();
      }
    };
    window.addEventListener('focus', scheduleRefresh);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);

    const sb = createClient();
    const channel = sb
      .channel('admin-live-counts')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'abandoned_carts' }, scheduleRefresh)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'whatsapp_subscribers' }, scheduleRefresh)
      .subscribe();

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      unsubEvents();
      window.removeEventListener('focus', scheduleRefresh);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      sb.removeChannel(channel);
    };
  }, [fetchTodayCounts]);

  const { isPending: isLogoutPending, run: runLogout } = useSingleFlightAction();
  const isLoggingOut = isLogoutPending('logout');

  const handleLogout = async () => {
    await runLogout('logout', async () => {
      try {
        const { error } = await supabase.auth.signOut();
        if (error) throw error;
        toast.success('Logged out successfully');
        router.refresh();
        router.push('/admin/login');
      } catch (err) {
        toast.error('Logout failed');
      }
    });
  };

  const [expandedSections, setExpandedSections] = useState<Record<string, boolean>>({
    dashboard: true,
    catalog: true,
    orders: true,
    customers: true,
    analytics: true,
    reviews: true,
    store: true,
  });

  // Restore expanded sections from localStorage
  useEffect(() => {
    try {
      const saved = localStorage.getItem('admin_nav_expanded_sections');
      if (saved) {
        const parsed = JSON.parse(saved);
        setExpandedSections((prev) => ({ ...prev, ...parsed }));
      }
    } catch (e) {
      // ignore
    }
  }, []);

  const toggleSection = (key: string) => {
    setExpandedSections((prev) => {
      const next = { ...prev, [key]: !prev[key] };
      try {
        localStorage.setItem('admin_nav_expanded_sections', JSON.stringify(next));
      } catch (e) {
        // ignore
      }
      return next;
    });
  };

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem('admin_sidebar_collapsed', String(next));
      } catch (e) {
        // ignore
      }
      return next;
    });
  };

  const navSections = getNavSections(aiEnabled, settings?.meta_sync_enabled);

  const isItemActive = useCallback(
    (href: string) => {
      if (!mounted) return false;
      const [basePath, searchQuery] = href.split('?');
      if (searchQuery) {
        return pathname === basePath && clientSearch === `?${searchQuery}`;
      }
      if (href === '/admin/dashboard') {
        return pathname === '/admin/dashboard' || pathname === '/admin';
      }
      if (href === '/admin/settings') {
        return pathname === '/admin/settings';
      }
      return pathname === href || pathname?.startsWith(href + '/');
    },
    [mounted, pathname, clientSearch]
  );

  // Auto-expand group containing active route
  useEffect(() => {
    if (!mounted) return;
    for (const section of navSections) {
      if (section.items.some((item) => isItemActive(item.href))) {
        setExpandedSections((prev) => {
          if (prev[section.key]) return prev;
          const next = { ...prev, [section.key]: true };
          try {
            localStorage.setItem('admin_nav_expanded_sections', JSON.stringify(next));
          } catch (e) {
            // ignore
          }
          return next;
        });
        break;
      }
    }
  }, [pathname, mounted, navSections, isItemActive]);

  useEffect(() => {
    // Safety: ensure background body scroll lock is not orphaned on navigation if no modal is open
    if (typeof document !== 'undefined') {
      const activeModal = document.querySelector('[role="dialog"], [aria-modal="true"], .modal-overlay');
      if (!activeModal) {
        resetBodyScrollLock();
      }
    }
  }, [pathname]);

  // Window focus safety: recover scroll if an overlay abruptly vanished
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const checkOrphanedLock = () => {
      const activeModal = document.querySelector('[role="dialog"], [aria-modal="true"], .modal-overlay');
      if (!activeModal && (document.body.style.position === 'fixed' || document.body.style.overflow === 'hidden')) {
        resetBodyScrollLock();
      }
    };
    window.addEventListener('focus', checkOrphanedLock);
    return () => window.removeEventListener('focus', checkOrphanedLock);
  }, []);

  const getPageTitle = () => {
    if (!mounted) return 'Console';
    for (const section of navSections) {
      for (const item of section.items) {
        if (isItemActive(item.href)) return item.label;
      }
    }
    return 'Console';
  };

  const cleanPathname = pathname?.replace(/\/$/, '') || '';
  if (
    cleanPathname === '/admin/login' ||
    cleanPathname === '/admin/settings/customizer/preview' ||
    cleanPathname === '/admin/settings/customizer'
  ) {
    return <>{children}</>;
  }

  return (
    <div className="admin-shell light flex h-[100dvh] w-full max-w-full flex-col md:flex-row bg-slate-50 overflow-hidden text-[13px] font-sans antialiased text-gray-900" style={{ isolation: 'isolate' }}>
      {/* 📱 Mobile & Tablet Off-Canvas Navigation Drawer */}
      <AdminMobileDrawer
        isMobileMenuOpen={isMobileMenuOpen}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        logoUrl={logoUrl}
        storeName={storeName}
        navSections={navSections}
        expandedSections={expandedSections}
        toggleSection={toggleSection}
        isItemActive={isItemActive}
        handleLogout={handleLogout}
        isLoggingOut={isLoggingOut}
        todayCounts={todayCounts}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        adminEmail={adminEmail}
      />

      {/* 💻 Desktop & Tablet Navigation Sidebar (280px / 76px rail) */}
      <AdminDesktopSidebar
        logoUrl={logoUrl}
        storeName={storeName}
        navSections={navSections}
        expandedSections={expandedSections}
        toggleSection={toggleSection}
        isItemActive={isItemActive}
        todayCounts={todayCounts}
        handleLogout={handleLogout}
        isLoggingOut={isLoggingOut}
        isCollapsed={isSidebarCollapsed}
        toggleCollapse={toggleSidebarCollapse}
        onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
        adminEmail={adminEmail}
      />

      {/* Main Content Area (Automatically adjusts width as sidebar expands/collapses) */}
      <div className="admin-layout-wrapper flex-1 min-h-0 flex flex-col min-w-0 max-w-full overflow-hidden relative">
        <AdminHeader
          pageTitle={getPageTitle()}
          setIsMobileMenuOpen={setIsMobileMenuOpen}
          onOpenCommandPalette={() => setIsCommandPaletteOpen(true)}
          pendingOrdersCount={todayCounts.pending}
        />

        <main
          ref={mainContentRef}
          id="admin-main-content"
          className="flex-1 min-h-0 w-full max-w-full px-3 sm:px-4 md:px-5 pt-3 sm:pt-4 pb-[calc(4.5rem+env(safe-area-inset-bottom,0px))] md:pb-8 overflow-y-auto overflow-x-clip overscroll-y-none bg-slate-50 text-gray-900 transition-colors duration-200"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          <PullToRefresh
            scrollContainerRef={mainContentRef}
            onRefresh={handlePullRefresh}
          />
          <React.Fragment key={`${pathname}-${refreshNonce}`}>
            {children}
          </React.Fragment>
        </main>
      </div>

      {/* 📱 Mobile Bottom Tab Bar (5 tabs: Dashboard, Orders, Products, Customers, More) */}
      <AdminMobileBottomBar
        pathname={pathname}
        todayCounts={todayCounts}
        onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
      />

      {/* ⚡ Command Palette / Quick Search Modal (Cmd+K) */}
      <AdminCommandPalette
        isOpen={isCommandPaletteOpen}
        onClose={() => setIsCommandPaletteOpen(false)}
        navSections={navSections}
        todayCounts={todayCounts}
      />
    </div>
  );
}

export default function AdminClientLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex h-screen w-screen bg-slate-50 animate-pulse">
          <div className="hidden md:block w-64 bg-slate-200 h-full" />
          <div className="flex-1 flex flex-col">
            <div className="h-16 bg-white border-b border-gray-200" />
            <div className="flex-1 p-6 md:p-8 bg-slate-50" />
          </div>
        </div>
      }
    >
      <AdminConfirmProvider>
        <AdminLayoutContent>{children}</AdminLayoutContent>
      </AdminConfirmProvider>
    </Suspense>
  );
}
