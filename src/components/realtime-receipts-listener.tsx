"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { createBrowserSupabaseClient } from "@/db/supabase-browser";

interface RealtimeReceiptsListenerProps {
  orgId: string;
}

const REFRESH_DEBOUNCE_MS = 400;

/**
 * Mendengarkan perubahan realtime pada tabel `public.receipts` untuk organisasi aktif
 * (dibatasi oleh filter `org_id` serta RLS Supabase) dan memuat ulang data halaman otomatis.
 */
export function RealtimeReceiptsListener({
  orgId,
}: RealtimeReceiptsListenerProps) {
  const router = useRouter();
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const supabase = createBrowserSupabaseClient();

    const scheduleRefresh = () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        router.refresh();
      }, REFRESH_DEBOUNCE_MS);
    };

    const channel = supabase
      .channel(`receipts-realtime-${orgId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "receipts",
          filter: `org_id=eq.${orgId}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT") {
            toast.info("Nota baru masuk. Data sudah diperbarui otomatis.");
          }
          scheduleRefresh();
        },
      )
      .subscribe();

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      void supabase.removeChannel(channel);
    };
  }, [orgId, router]);

  return null;
}
