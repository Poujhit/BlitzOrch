import React from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import {
  Home,
  Workflow,
  Play,
  Package,
  User,
  LogOut,
  Menu,
  X
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: Home },
  { name: 'Workflows', href: '/workflows', icon: Workflow },
  { name: 'Instances', href: '/instances', icon: Play },
  { name: 'Dependencies', href: '/dependencies', icon: Package },
];

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);

  return (
    <div className="h-screen flex overflow-hidden bg-background">
      {/* Sidebar */}
      <div className={cn(
        "fixed inset-y-0 flex flex-col z-50 w-64 bg-gradient-to-b from-card via-card to-surface shadow-2xl border-r border-border/40 backdrop-blur-xl transform transition-all duration-300 ease-in-out lg:translate-x-0 lg:static lg:inset-0",
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        {/* Sidebar header */}
        <div className="flex items-center justify-between h-16 px-4 bg-gradient-to-r from-blue-600 via-indigo-600 to-purple-600 border-b border-border/40 relative overflow-hidden">
          <div className="absolute inset-0 bg-gradient-to-r from-blue-500/30 via-indigo-500/30 to-purple-500/30 animate-pulse"></div>
          <h1 className="text-xl font-bold bg-gradient-to-r from-blue-100 via-indigo-200 to-purple-200 bg-clip-text text-transparent relative z-10 tracking-wide drop-shadow-md">BlitzOrch</h1>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-white/90 hover:text-white transition-colors relative z-10"
          >
            <X className="h-6 w-6" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="mt-6 flex-1 px-3 space-y-1">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname.startsWith(item.href);

            return (
              <Link
                key={item.name}
                to={item.href}
                className={cn(
                  "group flex items-center px-3 py-3 text-sm font-medium rounded-xl transition-all duration-200 ease-in-out relative overflow-hidden",
                  isActive
                    ? "bg-gradient-to-r from-primary/20 via-accent/10 to-primary/20 text-foreground shadow-lg border border-primary/20 backdrop-blur-sm"
                    : "text-muted-foreground hover:bg-gradient-to-r hover:from-secondary/50 hover:to-accent/10 hover:text-foreground hover:shadow-md"
                )}
                onClick={() => setSidebarOpen(false)}
              >
                {isActive && (
                  <div className="absolute inset-0 bg-gradient-to-r from-primary/10 via-accent/5 to-primary/10 animate-pulse"></div>
                )}
                <Icon
                  className={cn(
                    "mr-3 h-5 w-5 flex-shrink-0 transition-all duration-200 relative z-10",
                    isActive
                      ? "text-primary drop-shadow-sm"
                      : "text-muted-foreground group-hover:text-accent group-hover:scale-110"
                  )}
                />
                <span className="relative z-10">{item.name}</span>
                {isActive && (
                  <div className="absolute right-2 w-2 h-2 bg-accent rounded-full shadow-lg shadow-accent/50"></div>
                )}
              </Link>
            );
          })}
        </nav>

        {/* User menu */}
        <div className="border-t border-border/40 p-4 bg-gradient-to-r from-surface/50 to-muted/30 backdrop-blur-sm">
          <div className="flex items-center space-x-3 p-2 rounded-xl bg-gradient-to-r from-card/50 to-surface/50 border border-border/20">
            <div className="flex-shrink-0">
              <div className="h-10 w-10 rounded-full bg-gradient-to-br from-primary via-accent to-info flex items-center justify-center ring-2 ring-accent/30 shadow-lg">
                <User className="h-5 w-5 text-white" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-foreground truncate">{user?.username}</p>
              <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
            </div>
            <button
              onClick={logout}
              className="p-2 text-muted-foreground hover:text-destructive hover:bg-destructive/10 rounded-lg transition-all duration-200 hover:scale-105"
              title="Logout"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Mobile sidebar overlay */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 bg-background/90 backdrop-blur-md z-40 lg:hidden animate-fade-in"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main content */}
      <div className="flex flex-col w-0 flex-1 overflow-hidden">
        {/* Mobile header */}
        <div className="lg:hidden">
          <div className="flex items-center justify-between h-16 px-4 bg-gradient-to-r from-card to-surface shadow-lg border-b border-border/40 backdrop-blur-xl">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 text-muted-foreground hover:text-foreground transition-colors hover:bg-secondary/50 rounded-lg"
            >
              <Menu className="h-6 w-6" />
            </button>
            <h1 className="text-lg font-semibold bg-gradient-to-r from-teal-400 via-blue-400 to-indigo-400 bg-clip-text text-transparent drop-shadow-md">BlitzOrch</h1>
            <div className="w-10"></div>
          </div>
        </div>

        {/* Page content */}
        <main className="flex-1 relative overflow-y-auto focus:outline-none bg-gradient-to-br from-background via-background to-surface/30">
          <div className="py-6 animate-slide-up">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
              <Outlet />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
} 