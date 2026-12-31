"use client";

import { useState, type ReactNode } from "react";
import { usePhoneViewport } from "@/lib/hooks/usePhoneViewport";
import { ChevronDown } from "lucide-react";
import { LedgerSection, LedgerSectionHeader } from "@/components/student-portal/today/HomeSection";

export function StudentSettingSection({ headingId, title, status, anchor, children }: {
  headingId: string;
  title: string;
  status?: string;
  anchor?: string;
  children: ReactNode;
}) {
  const mobile = usePhoneViewport();
  const [open, setOpen] = useState(false);
  return (
    <LedgerSection labelledBy={headingId} className={open ? undefined : "max-sm:[&>:not(:first-child)]:hidden"}>
      <div id={anchor} className="scroll-mt-24">
        {mobile ? <button
          id={headingId}
          type="button"
          aria-expanded={open}
          className="flex min-h-11 w-full items-center gap-2 bg-muted px-3.5 text-ui focus-visible:ring-2 focus-visible:ring-ring sm:hidden"
          onClick={() => setOpen(!open)}
        >
          <span className="shrink-0 font-semibold">{title}</span>
          <span className="ml-auto truncate text-secondary-foreground">{status}</span>
          <ChevronDown aria-hidden="true" className={open ? "size-4 rotate-180" : "size-4"} />
        </button> : <LedgerSectionHeader id={headingId} title={title} />}
      </div>
      {children}
    </LedgerSection>
  );
}
