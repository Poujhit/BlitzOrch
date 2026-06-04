import React, { useState } from 'react';
import { Menu, X } from 'lucide-react';
import { cn } from '@/lib/utils';

interface ChatWorkspaceLayoutProps {
  leftRail: React.ReactNode;
  centerPane: React.ReactNode;
  rightPane: React.ReactNode;
}

export function ChatWorkspaceLayout({ leftRail, centerPane, rightPane }: ChatWorkspaceLayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <div className="h-screen w-full flex overflow-hidden bg-background">
      {/* Mobile Toggle & Header (Visible only on small screens) */}
      <div className="lg:hidden absolute top-0 left-0 right-0 h-16 bg-surface-container border-b border-outline z-30 flex items-center px-4 justify-between">
        <button
          onClick={() => setMobileMenuOpen(true)}
          className="p-2 text-on-surface-variant hover:text-on-surface transition-colors hover:bg-secondary/50"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="font-bold tracking-tight text-on-surface uppercase font-mono text-sm">BlitzOrch AI</div>
        <div className="w-9" /> {/* Spacer */}
      </div>

      {/* Left Rail (Desktop + Mobile Drawer) */}
      <div
        className={cn(
          "fixed inset-y-0 left-0 z-40 w-[280px] xl:w-[300px] flex flex-col bg-surface-container border-r border-outline transform transition-transform duration-300 lg:relative lg:translate-x-0",
          mobileMenuOpen ? "translate-x-0" : "-translate-x-full"
        )}
      >
        <div className="lg:hidden absolute top-4 right-4 z-50">
          <button
            onClick={() => setMobileMenuOpen(false)}
            className="p-2 text-muted-foreground hover:text-foreground bg-background/50 rounded-lg cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex-1 overflow-hidden flex flex-col h-full">
          {leftRail}
        </div>
      </div>

      {/* Mobile Overlay */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-30 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Center Pane (Conversation) */}
      <div className="flex-1 flex flex-col min-w-0 bg-background relative z-0 lg:mt-0 mt-16 transition-all duration-300">
        {centerPane}
      </div>

      {/* Right Pane (Context) */}
      <div className="hidden lg:flex w-[300px] xl:w-[340px] shrink-0 flex-col border-l border-outline bg-surface-container-high z-10 transition-all duration-300 overflow-hidden relative">
        {rightPane}
      </div>
    </div>
  );
}
