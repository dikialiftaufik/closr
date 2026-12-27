import { describe, expect, it, vi } from "vitest";
import { TelegramChannelAdapter } from "@/channels/telegram";

function createAdapter(webhookSecret = "test-webhook-secret") {
  return new TelegramChannelAdapter({
    botToken: "test-bot-token",
    webhookSecret,
  });
}

describe("TelegramChannelAdapter", () => {
  describe("verifyWebhook", () => {
    it("returns true when secret header matches configured secret", () => {
      const adapter = createAdapter("my-secret-token");
      const req = new Request("https://example.com/api/webhooks/telegram", {
        method: "POST",
        headers: {
          "x-telegram-bot-api-secret-token": "my-secret-token",
        },
      });

      expect(adapter.verifyWebhook(req)).toBe(true);
    });

    it("returns false when secret header is missing or does not match", () => {
      const adapter = createAdapter("my-secret-token");

      const missingHeaderReq = new Request("https://example.com/api/webhooks/telegram", {
        method: "POST",
      });
      expect(adapter.verifyWebhook(missingHeaderReq)).toBe(false);

      const wrongSameLenReq = new Request("https://example.com/api/webhooks/telegram", {
        method: "POST",
        headers: {
          "x-telegram-bot-api-secret-token": "xx-secret-token",
        },
      });
      expect(adapter.verifyWebhook(wrongSameLenReq)).toBe(false);

      const wrongDiffLenReq = new Request("https://example.com/api/webhooks/telegram", {
        method: "POST",
        headers: {
          "x-telegram-bot-api-secret-token": "wrong",
        },
      });
      expect(adapter.verifyWebhook(wrongDiffLenReq)).toBe(false);
    });
  });

  describe("parseIncoming", () => {
    it("parses a photo message with caption using the largest photo size", () => {
      const adapter = createAdapter();
      const parsed = adapter.parseIncoming({
        update_id: 1001,
        message: {
          message_id: 55,
          date: 1766448000,
          from: { id: 9001, is_bot: false },
          chat: { id: 9001 },
          caption: "BALI-012 makan siang",
          photo: [
            { file_id: "small-id", file_size: 1200, width: 90, height: 90 },
            { file_id: "large-id", file_size: 48000, width: 1280, height: 960 },
          ],
        },
      });

      expect(parsed).toEqual({
        channel: "telegram",
        providerMessageId: "tg:9001:55",
        senderId: "9001",
        chatId: "9001",
        type: "image",
        mediaId: "large-id",
        mimeType: "image/jpeg",
        fileSizeBytes: 48000,
        caption: "BALI-012 makan siang",
        replyToProviderMessageId: undefined,
        receivedAt: new Date(1766448000 * 1000).toISOString(),
      });
    });

    it("parses a document image message", () => {
      const adapter = createAdapter();
      const parsed = adapter.parseIncoming({
        update_id: 1002,
        message: {
          message_id: 56,
          date: 1766448060,
          from: { id: 9001, is_bot: false },
          chat: { id: 9001 },
          caption: "VILLA-01",
          document: {
            file_id: "doc-img-id",
            mime_type: "image/png",
            file_size: 125000,
          },
        },
      });

      expect(parsed).toMatchObject({
        channel: "telegram",
        providerMessageId: "tg:9001:56",
        type: "image",
        mediaId: "doc-img-id",
        mimeType: "image/png",
        fileSizeBytes: 125000,
        caption: "VILLA-01",
      });
    });

    it("parses a PDF document and .jpeg document with octet-stream fallback", () => {
      const adapter = createAdapter();
      const pdfParsed = adapter.parseIncoming({
        update_id: 10021,
        message: {
          message_id: 561,
          date: 1766448060,
          from: { id: 9001, is_bot: false },
          chat: { id: 9001 },
          caption: "BALI-012",
          document: {
            file_id: "doc-pdf-id",
            file_name: "nota-hotel.pdf",
            mime_type: "application/pdf",
            file_size: 245000,
          },
        },
      });
      expect(pdfParsed).toMatchObject({
        type: "document",
        mediaId: "doc-pdf-id",
        mimeType: "application/pdf",
      });

      const jpegFallback = adapter.parseIncoming({
        update_id: 10022,
        message: {
          message_id: 562,
          date: 1766448060,
          from: { id: 9001, is_bot: false },
          chat: { id: 9001 },
          document: {
            file_id: "doc-jpeg-id",
            file_name: "nota-bensin.jpeg",
            mime_type: "application/octet-stream",
            file_size: 98000,
          },
        },
      });
      expect(jpegFallback).toMatchObject({
        type: "image",
        mediaId: "doc-jpeg-id",
        mimeType: "image/jpeg",
      });
    });

    it("parses a voice note message", () => {
      const adapter = createAdapter();
      const parsed = adapter.parseIncoming({
        update_id: 1003,
        message: {
          message_id: 57,
          date: 1766448120,
          from: { id: 9001, is_bot: false },
          chat: { id: 9001 },
          voice: {
            file_id: "voice-id",
            mime_type: "audio/ogg",
            file_size: 16384,
          },
        },
      });

      expect(parsed).toMatchObject({
        channel: "telegram",
        providerMessageId: "tg:9001:57",
        type: "audio",
        mediaId: "voice-id",
        mimeType: "audio/ogg",
        fileSizeBytes: 16384,
      });
    });

    it("parses a text reply message with replyToProviderMessageId", () => {
      const adapter = createAdapter();
      const parsed = adapter.parseIncoming({
        update_id: 1004,
        message: {
          message_id: 58,
          date: 1766448180,
          from: { id: 9001, is_bot: false },
          chat: { id: 9001 },
          text: "BALI-012",
          reply_to_message: {
            message_id: 55,
          },
        },
      });

      expect(parsed).toMatchObject({
        channel: "telegram",
        providerMessageId: "tg:9001:58",
        type: "text",
        text: "BALI-012",
        replyToProviderMessageId: "tg:9001:55",
      });
    });

    it("namespaces providerMessageId by bot ID so switching bots does not collide on message_id=1", () => {
      const botA = new TelegramChannelAdapter({
        botToken: "111111:secret-a",
        webhookSecret: "sec",
      });
      const botB = new TelegramChannelAdapter({
        botToken: "222222:secret-b",
        webhookSecret: "sec",
      });

      const payload = {
        update_id: 2001,
        message: {
          message_id: 1,
          date: 1766448000,
          from: { id: 9001, is_bot: false },
          chat: { id: 9001 },
          text: "/start",
        },
      };

      const msgA = botA.parseIncoming(payload);
      const msgB = botB.parseIncoming(payload);

      expect(msgA?.providerMessageId).toBe("tg:111111:9001:1");
      expect(msgB?.providerMessageId).toBe("tg:222222:9001:1");
      expect(msgA?.providerMessageId).not.toBe(msgB?.providerMessageId);
    });

    it("ignores messages sent by bots", () => {
      const adapter = createAdapter();
      const parsed = adapter.parseIncoming({
        update_id: 1005,
        message: {
          message_id: 59,
          date: 1766448240,
          from: { id: 777, is_bot: true },
          chat: { id: 9001 },
          text: "pesan bot",
        },
      });

      expect(parsed).toBeNull();
    });
  });

  describe("fast response messaging", () => {
    it("returns sent message_id from sendText, edits in-place via editText, and sends chat action", async () => {
      const fetchMock = vi
        .fn()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({ ok: true, result: { message_id: 987 } }),
            { status: 200, headers: { "content-type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ ok: true, result: true }), {
            status: 200,
            headers: { "content-type": "application/json" },
          }),
        ) as unknown as typeof fetch;

      const adapter = new TelegramChannelAdapter({
        botToken: "111111:secret-a",
        webhookSecret: "sec",
        fetchFn: fetchMock,
      });

      const sentId = await adapter.sendText(
        "9001",
        "⏳ Nota diterima, lagi dibaca sebentar ya...",
        "tg:111111:9001:55",
      );
      expect(sentId).toBe("987");

      await adapter.editText("9001", "987", "✅ Tercatat");
      await adapter.sendChatAction("9001", "typing");

      expect(fetchMock).toHaveBeenCalledTimes(3);
      expect(String((fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[1]?.[0])).toContain(
        "/editMessageText",
      );
      expect(String((fetchMock as unknown as ReturnType<typeof vi.fn>).mock.calls[2]?.[0])).toContain(
        "/sendChatAction",
      );
    });
  });
});
