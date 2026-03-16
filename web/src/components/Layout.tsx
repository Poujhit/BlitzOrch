import React from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import {
  Home,
  Workflow,
  Package,
  User,
  LogOut,
  Menu,
  X,
  MessageSquare
} from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { cn } from '@/lib/utils';

const navigation = [
  { name: 'Dashboard', href: '/dashboard', icon: Home },
  { name: 'AI Chat', href: '/chat', icon: MessageSquare },
  { name: 'Workflows', href: '/workflows', icon: Workflow },
  { name: 'Nodes', href: '/nodes', icon: Package },
  { name: 'Dependencies', href: '/dependencies', icon: Package },
];

export function Layout() {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = React.useState(false);
  const isChatRoute = location.pathname.startsWith('/chat');

  return (
    <div className="h-screen flex overflow-hidden bg-background">
      {/* Sidebar */}
      <div className={cn(
        "fixed inset-y-0 flex flex-col z-50 w-72 bg-gradient-to-b from-card/80 to-background/95 backdrop-blur-xl border-r border-border/30 transform transition-all duration-500 ease-[cubic-bezier(0.23,1,0.32,1)] lg:translate-x-0 lg:static lg:inset-0 shadow-2xl",
        sidebarOpen ? "translate-x-0" : "-translate-x-full"
      )}>
        {/* Glow effect */}
        <div className="absolute top-0 left-0 w-full h-full overflow-hidden pointer-events-none -z-10">
          <div className="absolute -top-[10%] -left-[20%] w-[140%] h-[40%] bg-primary/10 rounded-full blur-[80px]" />
        </div>

        {/* Sidebar header */}
        <div className="flex items-center justify-between h-20 px-6 border-b border-border/20">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-primary to-accent flex items-center justify-center shadow-lg shadow-primary/20">
              <Workflow className="w-5 h-5 text-white" />
            </div>
            <h1 className="text-2xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-foreground to-foreground/70 tracking-tight">BlitzOrch</h1>
          </div>
          <button
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden text-muted-foreground hover:text-foreground transition-colors p-2 rounded-lg hover:bg-secondary/50"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="mt-8 flex-1 px-4 space-y-2 relative z-10">
          <div className="text-xs font-semibold text-muted-foreground/60 uppercase tracking-widest mb-4 px-2">
            Main Menu
          </div>
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = location.pathname.startsWith(item.href);

            return (
              <Link
                key={item.name}
                to={item.href}
                className={cn(
                  "group relative flex items-center px-4 py-3.5 text-sm font-medium rounded-xl transition-all duration-300",
                  isActive
                    ? "text-primary bg-primary/10 shadow-[inset_0_1px_1px_rgba(255,255,255,0.05),0_4px_10px_rgba(0,0,0,0.1)]"
                    : "text-muted-foreground hover:bg-secondary/50 hover:text-foreground"
                )}
                onClick={() => setSidebarOpen(false)}
              >
                {/* Active Indicator Line */}
                {isActive && (
                  <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-primary rounded-r-full shadow-[0_0_10px_theme('colors.primary.DEFAULT')]" />
                )}
                <Icon
                  className={cn(
                    "mr-3.5 h-5 w-5 flex-shrink-0 transition-transform duration-300 group-hover:scale-110",
                    isActive ? "text-primary drop-shadow-[0_0_8px_theme('colors.primary.DEFAULT/0.5')]" : "text-muted-foreground"
                  )}
                />
                <span className={cn(
                  "tracking-wide",
                  isActive ? "font-semibold" : "font-medium"
                )}>{item.name}</span>
              </Link>
            );
          })}
        </nav>

        {/* User menu */}
        <div className="p-4 relative z-10 border-t border-border/20 bg-gradient-to-b from-transparent to-background/40">
          <div className="flex items-center gap-3 p-3 rounded-2xl bg-surface/40 hover:bg-surface border border-border/20 transition-all duration-300 backdrop-blur-md group shadow-sm hover:shadow-md">
            <div className="relative flex-shrink-0">
              <div className="absolute -inset-0.5 bg-gradient-to-br from-primary to-accent rounded-full blur opacity-40 group-hover:opacity-60 transition duration-300"></div>
              <div className="relative h-11 w-11 rounded-full bg-gradient-to-br from-card to-secondary flex items-center justify-center border border-white/10">
                <User className="h-5 w-5 text-foreground/80" />
              </div>
            </div>
            <div className="flex-1 min-w-0 pr-2">
              <p className="text-sm font-semibold text-foreground truncate tracking-tight">{user?.username || 'User'}</p>
              <p className="text-xs text-muted-foreground truncate font-medium">{user?.email || 'admin@blitz.orch'}</p>
            </div>
            <button
              onClick={logout}
              className="p-2.5 text-muted-foreground hover:text-destructive hover:bg-destructive/15 rounded-xl transition-all duration-300 shadow-sm"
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
          className="fixed inset-0 bg-black/50 z-40 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      {/* Main content */}
      <div className="flex flex-col w-0 flex-1 overflow-hidden">
        {/* Mobile header */}
        <div className="lg:hidden sticky top-0 z-30">
          <div className="flex items-center justify-between h-16 px-4 bg-card/80 backdrop-blur-xl border-b border-border/30">
            <button
              onClick={() => setSidebarOpen(true)}
              className="p-2 text-muted-foreground hover:text-foreground transition-colors hover:bg-secondary/50 rounded-lg"
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className="flex items-center gap-2">
              <div className="w-6 h-6 rounded-md bg-gradient-to-br from-primary to-accent flex items-center justify-center">
                <Workflow className="w-3.5 h-3.5 text-white" />
              </div>
              <h1 className="text-lg font-bold tracking-tight text-foreground">BlitzOrch</h1>
            </div>
            <div className="w-9"></div> {/* Spacer for centering */}
          </div>
        </div>

        {/* Page content */}
        <main className="flex-1 relative overflow-y-auto focus:outline-none bg-background">
          <div className={cn(isChatRoute ? "h-full p-3 lg:p-4" : "py-6")}>
            <div className={cn(
              isChatRoute ? "h-full" : "max-w-7xl mx-auto px-4 sm:px-6 lg:px-8"
            )}>
              <Outlet />
            </div>
          </div>
        </main>
      </div>
    </div>
  );
} 
