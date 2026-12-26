import { getMessagingChannel } from "@/lib/env";
import { TelegramChannelAdapter } from "./telegram";
import type { ChannelAdapter, MessagingChannel } from "./types";

export function getChannelAdapter(channel?: MessagingChannel): ChannelAdapter {
  const active = channel ?? getMessagingChannel();
  if (active === "telegram") {
    return new TelegramChannelAdapter();
  }
  throw new Error(
    "Adaptor WhatsApp belum diaktifkan. Set MESSAGING_CHANNEL=telegram untuk tahap ini.",
  );
}

export * from "./types";
export * from "./messages";
export * from "./telegram";
