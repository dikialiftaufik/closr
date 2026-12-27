import { after, NextResponse } from "next/server";
import { TelegramChannelAdapter } from "@/channels/telegram";
import { processIncomingMessage } from "@/db/receipt-pipeline";
import { createAdminSupabaseClient } from "@/db/supabase-admin";

export const maxDuration = 300;

export async function POST(request: Request): Promise<NextResponse> {
  const adapter = new TelegramChannelAdapter();

  if (!adapter.verifyWebhook(request)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const incoming = adapter.parseIncoming(payload);
  if (!incoming) {
    return NextResponse.json({ ok: true, ignored: true });
  }

  after(async () => {
    try {
      // Langsung tampilkan status "sedang mengetik..." (<200ms) selagi pipeline bekerja
      void adapter.sendChatAction(incoming.chatId, "typing");
      const supabase = createAdminSupabaseClient();
      await processIncomingMessage({ supabase, adapter }, incoming);
    } catch (err) {
      console.error("[telegram-webhook] Gagal memproses pesan:", err);
    }
  });

  return NextResponse.json({ ok: true });
}
