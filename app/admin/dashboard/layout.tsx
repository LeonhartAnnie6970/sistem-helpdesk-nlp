"use client"

export const dynamic = 'force-dynamic'

import { useEffect, useState, Suspense } from "react"
import { useRouter, usePathname } from "next/navigation"
import { Sidebar } from "@/components/dashboard-sidebar"
import { ThemeProvider } from "@/components/theme-provider"
import { UserProfileModal } from "@/components/user-profile-modal"
import { AdminNotificationsPanel } from "@/components/admin-notifications-panel"
import { cn } from "@/lib/utils"
import { useSession } from "@/hooks/useSession"
import { AdminDashboardContext } from "./dashboard-context"

const HEADER_COPY: Record<string, { title: string; description: string }> = {
  "/admin/dashboard/analytics": {
    title: "Dashboard Admin",
    description: "Monitoring & pengelolaan tiket divisi",
  },
  "/admin/dashboard/tickets": {
    title: "Kelola Tiket",
    description: "Kelola dan proses ticket dari user",
  },
  "/admin/dashboard/create-ticket": {
    title: "Buat Tiket Baru",
    description: "Buat tiket atas nama admin",
  },
}

function AdminDashboardShell({ children }: { children: React.ReactNode }) {
  const router = useRouter()
  const pathname = usePathname()
  const { getSessionData, logout, checkSession, updateActivity } = useSession()

  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [isProfileOpen, setIsProfileOpen] = useState(false)
  const [showNotifications, setShowNotifications] = useState(false)
  const [token, setToken] = useState("")
  const [userDivision, setUserDivision] = useState("")
  const [notificationCount, setNotificationCount] = useState(0)
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false)
  const [refreshTrigger, setRefreshTrigger] = useState(0)

  useEffect(() => {
    const session = getSessionData()

    if (!session.isAuthenticated) {
      if (session.isExpired) {
        logout("Sesi Anda telah berakhir. Silakan login kembali.")
      } else {
        router.replace("/login")
      }
      return
    }

    const storedToken = session.token!
    setToken(storedToken)

    window.history.replaceState(null, '', window.location.href)

fetch("/api/user/profile", {
  headers: { Authorization: `Bearer ${storedToken}` },
})
  .then(res => {
    if (!res.ok) throw new Error("Session invalid")
    return res.json()
  })
      .then(data => {
        if (data.role !== "admin") {
          if (data.role === "super_admin") {
            router.replace("/super-admin/dashboard")
          } else {
            router.replace("/dashboard")
          }
          return
        }

        setIsAuthenticated(true)
        setUserDivision(data.division || "")
        updateActivity()
        fetchNotificationCount(storedToken)

        const interval = setInterval(() => {
          if (checkSession()) {
            fetchNotificationCount(storedToken)
          }
        }, 30000)

        return () => clearInterval(interval)
      })
      .catch(() => {
        logout()
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router, getSessionData, logout, checkSession, updateActivity])

  const fetchNotificationCount = async (authToken: string) => {
    try {
      const res = await fetch("/api/admin/notifications", {
        headers: { Authorization: `Bearer ${authToken}` },
      })
      const data = await res.json()
      setNotificationCount(data.unreadCount || 0)
    } catch (err) {
      console.error("Failed to fetch notifications", err)
    }
  }

  const handleLogout = () => {
    logout()
  }

  const handleTicketClick = (ticketId?: number | string | null) => {
    if (!ticketId) return
    const id = Number(ticketId)
    if (Number.isNaN(id)) return

    setShowNotifications(false)
    router.push(`/admin/dashboard/tickets?ticketId=${id}`)
  }

  const bumpRefresh = () => setRefreshTrigger((prev) => prev + 1)

  if (!isAuthenticated) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        Loading...
      </div>
    )
  }

  const headerCopy = HEADER_COPY[pathname] || HEADER_COPY["/admin/dashboard/analytics"]
  const headerTitle = pathname === "/admin/dashboard/analytics"
    ? `Dashboard Admin ${userDivision}`
    : headerCopy.title

  return (
    <div className="flex h-screen bg-white dark:bg-black">
      {/* SIDEBAR */}
      <Sidebar
        role="admin"
        onLogout={handleLogout}
        onOpenProfile={() => setIsProfileOpen(true)}
        onOpenNotifications={() => setShowNotifications(!showNotifications)}
        notificationCount={notificationCount}
        collapsed={sidebarCollapsed}
        onCollapsedChange={setSidebarCollapsed}
      />

      {/* MAIN CONTENT */}
      <main className={cn(
        "flex-1 overflow-y-auto transition-all duration-300 bg-white dark:bg-black",
        sidebarCollapsed ? "ml-16" : "ml-64"
      )}>
        <header className="sticky top-0 z-30 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-black">
          <div className="flex items-center justify-between px-6 py-4">
            <div>
              <h1 className="text-2xl font-bold text-black dark:text-white">
                {headerTitle}
              </h1>
              <p className="text-sm text-gray-600 dark:text-gray-300">
                {headerCopy.description}
              </p>
            </div>
          </div>
        </header>

        <div className="p-6 space-y-6 bg-white dark:bg-black">
          <AdminDashboardContext.Provider value={{ token, userDivision, refreshTrigger, bumpRefresh }}>
            {children}
          </AdminDashboardContext.Provider>
        </div>
      </main>

      {/* NOTIFICATION PANEL */}
      {showNotifications && (
        <div className="fixed inset-0 bg-black/20 z-50" onClick={() => setShowNotifications(false)}>
          <div
            className={cn(
              "fixed top-16 w-96 max-h-[calc(100vh-80px)] bg-white dark:bg-black border border-gray-200 dark:border-gray-700 rounded-lg shadow-lg overflow-hidden transition-all duration-300",
              sidebarCollapsed ? "left-16" : "left-64"
            )}
            onClick={(e) => e.stopPropagation()}
          >
            <AdminNotificationsPanel
              token={token}
              isOpen={showNotifications}
              onClose={() => setShowNotifications(false)}
              onUnreadCountChange={(count) => setNotificationCount(count)}
              onTicketClick={handleTicketClick}
            />
          </div>
        </div>
      )}

      {/* PROFILE MODAL */}
      <UserProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        token={token}
      />
    </div>
  )
}

export default function AdminDashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <Suspense fallback={<div className="flex items-center justify-center min-h-screen">Loading...</div>}>
        <AdminDashboardShell>{children}</AdminDashboardShell>
      </Suspense>
    </ThemeProvider>
  )
}
