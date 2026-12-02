"use client";

import { useEffect, useState, type ReactNode } from "react";
import { Sidebar } from "./Sidebar";
import { Header } from "./Header";

export interface HeaderNotification {
  code: string;
  kind: "flagged" | "pending" | "completed";
  count: number;
  date: string;
}

export function AppShell({
  children,
  notifications = [],
}: {
  children: ReactNode;
  notifications?: HeaderNotification[];
}) {
  const [open, setOpen] = useState(false);

  // Lock body scroll while the mobile drawer is open.
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  return (
    <div className="min-h-dvh">
      <div className="print:hidden">
        <Sidebar open={open} onClose={() => setOpen(false)} />
      </div>
      <div className="flex min-h-dvh flex-col lg:pl-[264px] print:pl-0">
        <div className="contents print:hidden">
          <Header onMenu={() => setOpen(true)} notifications={notifications} />
        </div>
        <main className="flex-1 px-4 py-6 sm:px-6 sm:py-8 lg:px-10 print:p-0">
          <div className="mx-auto w-full max-w-[1200px] print:max-w-none">{children}</div>
        </main>
      </div>
    </div>
  );
}
