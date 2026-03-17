import React from 'react';

// For ConversationPane, we mostly rely on ChatPage's render logic, but having it here makes it cleaner
// Actually, since ChatPage has the message rendering, we'll keep the core message logic in ChatPage or a separate messages component, but we can structure the shell here.
export function ConversationPane({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex-1 flex flex-col h-full min-h-0 min-w-0 bg-background/50 relative overflow-hidden">
      {/* Subtle background glow */}
      <div className="absolute top-0 left-1/4 w-1/2 h-64 bg-primary/5 rounded-full blur-[100px] pointer-events-none -z-10" />
      {children}
    </div>
  );
}
