"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { NAV_GROUPS } from "./nav-config";

export function CommandPalette() {
  const router = useRouter();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setOpen((prev) => !prev);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function navigate(href: string) {
    setOpen(false);
    router.push(href);
  }

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => setOpen(true)}
        className="h-8 gap-2 rounded-lg border-border bg-muted/40 px-2.5 text-xs font-normal text-muted-foreground hover:bg-muted hover:text-foreground"
        aria-label="Buka pencarian cepat (Ctrl+K)"
      >
        <Search className="size-3.5" aria-hidden="true" />
        <span className="hidden sm:inline">Cari halaman…</span>
        <kbd className="pointer-events-none hidden rounded border border-border bg-card px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground sm:inline-block">
          Ctrl K
        </kbd>
      </Button>

      <CommandDialog
        open={open}
        onOpenChange={setOpen}
        title="Navigasi Cepat"
        description="Lompat langsung ke halaman Closr"
      >
        <CommandInput placeholder="Ketik nama halaman (mis. Antrean, Anggaran, Laporan)..." />
        <CommandList>
          <CommandEmpty>Halaman tidak ditemukan.</CommandEmpty>
          {NAV_GROUPS.map((group) => (
            <CommandGroup key={group.id} heading={group.label}>
              {group.items.map(({ key, href, label, description, Icon }) => (
                <CommandItem
                  key={key}
                  value={`${label} ${description}`}
                  onSelect={() => navigate(href)}
                  className="gap-2.5 py-2"
                >
                  <Icon className="size-4 text-muted-foreground" aria-hidden="true" />
                  <div className="flex flex-col">
                    <span className="text-sm font-medium text-foreground">
                      {label}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {description}
                    </span>
                  </div>
                </CommandItem>
              ))}
            </CommandGroup>
          ))}
        </CommandList>
      </CommandDialog>
    </>
  );
}
