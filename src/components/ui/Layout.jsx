import React, { useState, useEffect, useRef } from 'react'
import { NavLink, Outlet, useNavigate, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  PlusCircle,
  Search,
  Shirt,
  CalendarCheck,
  Globe,
  Images,
  Tags,
  Settings,
  MessageSquare,
  Star,
  LogOut,
  Menu,
  X,
  PanelLeftClose,
  PanelLeftOpen,
} from 'lucide-react'
import { useAuth } from '../../lib/AuthContext'
import { api } from '../../lib/api'
import { useAnimatedPresence } from '../../lib/motion'
import { useFocusAndSyncRefresh } from '../../lib/sync'
import { useToast } from '../../lib/ToastContext'
import { SHOP_CONFIG } from '../../config/shop'

const SIDEBAR_MONOGRAM_SRC = '/brand/monogram-beige.svg'

const SIDEBAR_ROUTE_PREFETCH = {
  '/admin/dashboard': () => import('../../pages/DashboardPage'),
  '/admin/new-entry': () => import('../../pages/NewEntryPage'),
  '/admin/find-entry': () => import('../../pages/FindEntryPage'),
  '/admin/inventory': () => import('../../pages/InventoryListPage'),
  '/admin/bookings': () => import('../../pages/BookingsListPage'),
  '/admin/website/hero': () => import('../../pages/WebsiteHeroPage'),
  '/admin/website/categories': () => import('../../pages/WebsiteCategoriesPage'),
  '/admin/website/settings': () => import('../../pages/WebsiteSettingsPage'),
  '/admin/website/enquiries': () => import('../../pages/WebsiteEnquiriesPage'),
  '/admin/website/reviews': () => import('../../pages/WebsiteReviewsPage'),
}

function prefetchRoute(path) {
  const loader = SIDEBAR_ROUTE_PREFETCH[path]
  if (loader) {
    loader().catch(() => {})
  }
}

export default function Layout() {
  const toast = useToast()
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [newEnquiryCount, setNewEnquiryCount] = useState(0)
  const [pendingReviewCount, setPendingReviewCount] = useState(0)
  const [loggingOut, setLoggingOut] = useState(false)
  const { shouldRender: drawerRendered, isVisible: drawerVisible } = useAnimatedPresence(
    mobileMenuOpen,
    200
  )
  const drawerPanelRef = useRef(null)
  const mobileMenuBtnRef = useRef(null)
  const { logout } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const navItems = [
    { label: 'Dashboard', path: '/admin/dashboard', icon: LayoutDashboard },
    { label: 'New Entry', path: '/admin/new-entry', icon: PlusCircle },
    { label: 'Find Entry', path: '/admin/find-entry', icon: Search },
    { label: 'Inventory', path: '/admin/inventory', icon: Shirt },
    { label: 'Sales', path: '/admin/bookings', icon: CalendarCheck },
  ]

  const websiteItems = [
    { label: 'Hero Banners', path: '/admin/website/hero', icon: Images },
    { label: 'Categories', path: '/admin/website/categories', icon: Tags },
    { label: 'Site Settings', path: '/admin/website/settings', icon: Settings },
    { label: 'Enquiries', path: '/admin/website/enquiries', icon: MessageSquare, badge: newEnquiryCount },
    { label: 'Reviews', path: '/admin/website/reviews', icon: Star, badge: pendingReviewCount },
  ]

  const totalWebsiteBadge = newEnquiryCount + pendingReviewCount

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => !prev)
  }

  const loadBadgeCounts = React.useCallback(async (signal) => {
    try {
      const [enqCount, revCount] = await Promise.all([
        api.getNewEnquiriesCount({ signal }),
        api.getPendingReviewsCount({ signal }),
      ])
      setNewEnquiryCount(enqCount)
      setPendingReviewCount(revCount)
    } catch {
      // Non-blocking badge count
    }
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    loadBadgeCounts(controller.signal)

    const handleRefreshCount = () => loadBadgeCounts()
    window.addEventListener('enquiries:updated', handleRefreshCount)
    window.addEventListener('reviews:updated', handleRefreshCount)
    return () => {
      controller.abort()
      window.removeEventListener('enquiries:updated', handleRefreshCount)
      window.removeEventListener('reviews:updated', handleRefreshCount)
    }
  }, [loadBadgeCounts])

  useFocusAndSyncRefresh(() => {
    loadBadgeCounts()
  })

  useEffect(() => {
    setMobileMenuOpen(false)
  }, [location.pathname, location.search])

  useEffect(() => {
    if (!drawerRendered) return undefined
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setMobileMenuOpen(false)
        return
      }
      if (e.key === 'Tab' && drawerPanelRef.current) {
        const focusables = drawerPanelRef.current.querySelectorAll(
          'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
        if (focusables.length === 0) return
        const first = focusables[0]
        const last = focusables[focusables.length - 1]
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault()
          first.focus()
        }
      }
    }
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    document.addEventListener('keydown', handleKeyDown)
    const focusTimer = window.setTimeout(() => {
      const closeBtn = drawerPanelRef.current?.querySelector('button[aria-label="Close navigation menu"]')
      closeBtn?.focus({ preventScroll: true })
    }, 20)
    return () => {
      window.clearTimeout(focusTimer)
      document.removeEventListener('keydown', handleKeyDown)
      document.body.style.overflow = prevOverflow
      if (!mobileMenuOpen && mobileMenuBtnRef.current) {
        mobileMenuBtnRef.current.focus({ preventScroll: true })
      }
    }
  }, [drawerRendered, mobileMenuOpen])

  const handleLogout = async () => {
    setMobileMenuOpen(false)
    setLoggingOut(true)
    try {
      await logout()
      toast.info('Signed out.')
      navigate('/admin/login', { replace: true })
    } finally {
      setLoggingOut(false)
    }
  }

  const renderSidebarInner = ({ collapsed = false, isMobile = false } = {}) => (
    <div className="flex flex-col h-full bg-[#3A2418] text-cream select-none">
      {/* Compact Branded Sidebar Header with Desktop Collapse Control */}
      <div
        className={`border-b border-beige/20 shrink-0 ${
          collapsed
            ? 'flex flex-col items-center justify-center py-3 px-2 gap-2'
            : 'min-h-[72px] py-3 pl-[22px] pr-2.5 flex items-center justify-between gap-2'
        }`}
      >
        <NavLink
          to="/admin/dashboard"
          onClick={() => isMobile && setMobileMenuOpen(false)}
          title={`${SHOP_CONFIG.name} — Admin Portal`}
          className={`flex items-center min-w-0 group rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418] ${
            collapsed ? 'justify-center' : 'gap-2.5'
          }`}
        >
          {!collapsed ? (
            <>
              <img
                src={SIDEBAR_MONOGRAM_SRC}
                width={44}
                height={44}
                alt=""
                loading="eager"
                decoding="sync"
                className="h-[44px] w-[44px] object-contain shrink-0"
              />
              <div className="flex flex-col min-w-0">
                <span className="font-brand text-[18px] font-semibold tracking-[0.08em] leading-tight text-cream whitespace-nowrap">
                  BJ RENTAL
                </span>
                <span className="text-[10px] font-medium uppercase tracking-[0.2em] leading-tight text-[#C9A877] mt-0.5 whitespace-nowrap">
                  ADMIN PANEL
                </span>
              </div>
              <span className="sr-only">{SHOP_CONFIG.name} Admin Portal</span>
            </>
          ) : (
            <>
              <img
                src={SIDEBAR_MONOGRAM_SRC}
                width={36}
                height={36}
                alt={`${SHOP_CONFIG.name} logo`}
                loading="eager"
                decoding="sync"
                className="h-9 w-9 object-contain shrink-0"
              />
              <span className="sr-only">{SHOP_CONFIG.name} Admin Portal</span>
            </>
          )}
        </NavLink>

        {isMobile ? (
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="p-2 min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg text-cream hover:bg-[#4A2E1F] transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418]"
          >
            <X className="w-5 h-5" />
          </button>
        ) : (
          <button
            type="button"
            onClick={toggleSidebarCollapse}
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className="p-1.5 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg text-cream hover:bg-[#4A2E1F] transition-colors cursor-pointer shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418]"
          >
            {collapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
      </div>

      {/* Scrollable Navigation Links */}
      <nav
        aria-label={isMobile ? 'Mobile Admin Navigation' : 'Admin Sidebar Navigation'}
        className="flex-1 overflow-y-auto overflow-x-hidden py-4 px-2.5 space-y-5"
      >
        {/* Main Operational Links */}
        <ul className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  onMouseEnter={() => prefetchRoute(item.path)}
                  onFocus={() => prefetchRoute(item.path)}
                  onClick={() => isMobile && setMobileMenuOpen(false)}
                  title={collapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `group flex items-center rounded-lg text-sm font-medium transition-colors min-h-[42px] focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418] ${
                      collapsed ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2'
                    } ${
                      isActive
                        ? 'bg-beige text-ink font-semibold shadow-xs'
                        : 'text-cream hover:bg-[#4A2E1F]'
                    }`
                  }
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  {!collapsed && <span className="truncate">{item.label}</span>}
                </NavLink>
              </li>
            )
          })}
        </ul>

        {/* Website Management Group */}
        <div className="pt-3 border-t border-beige/20 space-y-1">
          {!collapsed ? (
            <div className="px-3 pb-1.5 flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.14em] text-beige">
              <Globe className="w-3.5 h-3.5 shrink-0" />
              <span>Website</span>
            </div>
          ) : (
            <div className="flex justify-center pb-1" title="Website">
              <Globe className="w-3.5 h-3.5 text-beige" />
            </div>
          )}

          <ul className="space-y-1">
            {websiteItems.map((sub) => {
              const SubIcon = sub.icon
              return (
                <li key={sub.path}>
                  <NavLink
                    to={sub.path}
                    onMouseEnter={() => prefetchRoute(sub.path)}
                    onFocus={() => prefetchRoute(sub.path)}
                    onClick={() => isMobile && setMobileMenuOpen(false)}
                    title={collapsed ? sub.label : undefined}
                    className={({ isActive }) =>
                      `group relative flex items-center rounded-lg text-sm font-medium transition-colors min-h-[40px] focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418] ${
                        collapsed ? 'justify-center px-2 py-2' : 'justify-between px-3 py-2'
                      } ${
                        isActive
                          ? 'bg-beige text-ink font-semibold shadow-xs'
                          : 'text-cream hover:bg-[#4A2E1F]'
                      }`
                    }
                  >
                    {({ isActive }) => (
                      <>
                        <span className={`flex items-center min-w-0 ${collapsed ? '' : 'gap-3'}`}>
                          <SubIcon className="w-4 h-4 shrink-0" />
                          {!collapsed && <span className="truncate">{sub.label}</span>}
                        </span>

                        {!collapsed && sub.badge > 0 && (
                          <span
                            className={`ml-2 px-1.5 py-0.5 text-[10px] font-bold rounded-full leading-none shrink-0 ${
                              isActive ? 'bg-[#3A2418] text-cream' : 'bg-beige text-ink'
                            }`}
                          >
                            {sub.badge}
                          </span>
                        )}

                        {collapsed && sub.badge > 0 && (
                          <span
                            className={`absolute top-1.5 right-1.5 w-2 h-2 rounded-full ${
                              isActive ? 'bg-[#3A2418]' : 'bg-beige'
                            }`}
                            aria-label={`${sub.badge} pending`}
                          />
                        )}
                      </>
                    )}
                  </NavLink>
                </li>
              )
            })}
          </ul>
        </div>
      </nav>

      {/* Bottom Logout */}
      <div className="border-t border-beige/20 p-2.5 shrink-0">
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          title={collapsed ? 'Logout' : 'Log out of Owner Portal'}
          className={`w-full flex items-center rounded-lg text-sm font-medium text-cream hover:bg-[#4A2E1F] transition-colors min-h-[42px] disabled:opacity-50 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418] ${
            collapsed ? 'justify-center px-2 py-2' : 'gap-3 px-3 py-2'
          }`}
        >
          <LogOut className="w-4 h-4 shrink-0" />
          {!collapsed && <span>{loggingOut ? 'Logging out...' : 'Logout'}</span>}
        </button>
      </div>
    </div>
  )

  return (
    <div className="admin-shell min-h-[100dvh] bg-cream text-ink flex flex-col md:flex-row">
      {/* Desktop / Tablet Persistent Vertical Sidebar */}
      <aside
        aria-label="Admin Sidebar"
        className={`hidden md:flex flex-col shrink-0 sticky top-0 h-[100dvh] z-30 bg-[#3A2418] border-r border-beige/20 transition-[width] duration-200 ease-out ${
          sidebarCollapsed ? 'w-[72px]' : 'w-64'
        }`}
      >
        {renderSidebarInner({ collapsed: sidebarCollapsed, isMobile: false })}
      </aside>

      {/* Mobile Compact Header Bar */}
      <header className="md:hidden sticky top-0 z-30 h-16 bg-[#3A2418] text-cream border-b border-beige/20 px-4 flex items-center justify-between gap-3 shadow-xs">
        <NavLink
          to="/admin/dashboard"
          onClick={() => setMobileMenuOpen(false)}
          className="flex items-center gap-2.5 min-w-0 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418]"
        >
          <img
            src={SIDEBAR_MONOGRAM_SRC}
            width={40}
            height={40}
            alt=""
            loading="eager"
            decoding="sync"
            className="h-10 w-10 object-contain shrink-0"
          />
          <div className="flex flex-col min-w-0">
            <span className="font-brand text-[17px] font-semibold tracking-[0.08em] leading-tight text-cream whitespace-nowrap">
              BJ RENTAL
            </span>
            <span className="text-[10px] font-medium uppercase tracking-[0.2em] leading-tight text-[#C9A877] mt-0.5 whitespace-nowrap">
              ADMIN PANEL
            </span>
          </div>
          <span className="sr-only">{SHOP_CONFIG.name}</span>
        </NavLink>

        <button
          ref={mobileMenuBtnRef}
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-label="Toggle navigation menu"
          aria-expanded={mobileMenuOpen}
          className="relative p-2 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-cream hover:bg-[#4A2E1F] transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-beige focus-visible:ring-offset-2 focus-visible:ring-offset-[#3A2418]"
        >
          {mobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
          {!mobileMenuOpen && totalWebsiteBadge > 0 && (
            <span className="absolute top-2 right-2 w-2 h-2 rounded-full bg-beige" />
          )}
        </button>
      </header>

      {/* Mobile Full-Height Slide-Over Drawer */}
      {drawerRendered && (
        <div
          className="md:hidden fixed inset-0 z-50 flex"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation Drawer"
        >
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className={`admin-modal-backdrop fixed inset-0 bg-ink/40 backdrop-blur-[2px] ${
              drawerVisible ? 'opacity-100' : 'opacity-0 pointer-events-none'
            }`}
          />
          <div
            ref={drawerPanelRef}
            className={`admin-drawer-panel relative z-10 w-72 max-w-[85vw] h-full bg-[#3A2418] shadow-2xl border-r border-beige/20 ${
              drawerVisible ? 'translate-x-0 opacity-100' : '-translate-x-full opacity-0'
            }`}
          >
            {renderSidebarInner({ collapsed: false, isMobile: true })}
          </div>
        </div>
      )}

      {/* Main Content + Footer */}
      <div className="flex-1 min-w-0 flex flex-col min-h-[100dvh]">
        <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          <div key={location.pathname} className="admin-page-enter">
            <Outlet />
          </div>
        </main>

        <footer className="border-t border-beige bg-surface/80 py-4 px-4 text-center text-xs text-ink-muted">
          <span className="font-display font-bold text-brown text-sm">{SHOP_CONFIG.name}</span>
          <span> · {SHOP_CONFIG.city}</span>
          {SHOP_CONFIG.instagram && <span> · {SHOP_CONFIG.instagram}</span>}
          {SHOP_CONFIG.phone && <span> · {SHOP_CONFIG.phone}</span>}
          {SHOP_CONFIG.address && <span> · {SHOP_CONFIG.address}</span>}
          {SHOP_CONFIG.gstin && <span> · GSTIN: {SHOP_CONFIG.gstin}</span>}
        </footer>
      </div>
    </div>
  )
}
