import { timingSafeEqual } from "crypto";
import { z } from "zod";
import { getTelegramEnv } from "@/lib/env";
import type { ChannelAdapter, DownloadedMedia, IncomingMessage } from "./types";

const telegramPhotoSizeSchema = z.object({
  file_id: z.string().min(1),
  file_size: z.number().int().nonnegative().optional(),
  width: z.number().int().optional(),
  height: z.number().int().optional(),
});

const telegramDocumentSchema = z.object({
  file_id: z.string().min(1),
  file_name: z.string().optional(),
  mime_type: z.string().optional(),
  file_size: z.number().int().nonnegative().optional(),
});

const telegramVoiceSchema = z.object({
  file_id: z.string().min(1),
  mime_type: z.string().optional(),
  file_size: z.number().int().nonnegative().optional(),
});

const telegramUserSchema = z.object({
  id: z.number().int(),
  is_bot: z.boolean().optional(),
});

const telegramChatSchema = z.object({
  id: z.number().int(),
});

const telegramBaseMessageSchema = z.object({
  message_id: z.number().int(),
  date: z.number().int(),
  from: telegramUserSchema.optional(),
  chat: telegramChatSchema,
  caption: z.string().optional(),
  text: z.string().optional(),
  photo: z.array(telegramPhotoSizeSchema).optional(),
  document: telegramDocumentSchema.optional(),
  voice: telegramVoiceSchema.optional(),
  audio: telegramVoiceSchema.optional(),
  reply_to_message: z
    .object({
      message_id: z.number().int(),
    })
    .optional(),
});

const telegramUpdateSchema = z.object({
  update_id: z.number().int(),
  message: telegramBaseMessageSchema.optional(),
});

const telegramGetFileResponseSchema = z.object({
  ok: z.boolean(),
  result: z
    .object({
      file_id: z.string(),
      file_path: z.string().optional(),
      file_size: z.number().optional(),
    })
    .optional(),
  description: z.string().optional(),
});

function safeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

function guessMimeTypeFromPath(filePath: string): string {
  const lower = filePath.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".ogg") || lower.endsWith(".oga")) return "audio/ogg";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  return "application/octet-stream";
}

function normalizeTelegramMimeType(
  mimeType: string | undefined,
  fileName?: string,
): string {
  const raw = mimeType?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (raw === "image/jpg" || raw === "image/pjpeg") return "image/jpeg";
  if (raw && raw !== "application/octet-stream") return raw;
  if (fileName) {
    return guessMimeTypeFromPath(fileName);
  }
  return raw || "application/octet-stream";
}

export const TELEGRAM_BOT_COMMANDS = [
  { command: "help", description: "Daftar menu & bantuan" },
  { command: "trip", description: "Lihat kode trip/vila aktif" },
  { command: "status", description: "Cek status 5 nota terakhir" },
  { command: "summary", description: "Ringkasan pengeluaran & nota" },
  { command: "voice", description: "Catat lewat voice note atau teks" },
  { command: "tips", description: "Tips biar nota langsung kebaca" },
  { command: "invoice", description: "Cek status invoice (Tim Keuangan)" },
  { command: "report", description: "Info laporan keuangan (Tim Keuangan)" },
  { command: "close", description: "Cek status tutup buku (Tim Keuangan)" },
] as const;

function extractTelegramBotId(botToken: string): string | null {
  const match = /^(\d+):/.exec(botToken.trim());
  return match?.[1] ?? null;
}

export class TelegramChannelAdapter implements ChannelAdapter {
  readonly channel = "telegram" as const;
  private readonly botToken: string;
  private readonly botId: string | null;
  private readonly webhookSecret?: string;
  private readonly fetchFn: typeof fetch;

  constructor(options?: {
    botToken?: string;
    webhookSecret?: string;
    fetchFn?: typeof fetch;
  }) {
    const env = options?.botToken ? null : getTelegramEnv();
    this.botToken = options?.botToken ?? env!.TELEGRAM_BOT_TOKEN;
    this.botId = extractTelegramBotId(this.botToken);
    this.webhookSecret = options?.webhookSecret ?? env?.TELEGRAM_WEBHOOK_SECRET;
    this.fetchFn = options?.fetchFn ?? fetch;
  }

  verifyWebhook(request: Request): boolean {
    if (!this.webhookSecret) {
      return process.env.NODE_ENV !== "production";
    }
    const header = request.headers.get("x-telegram-bot-api-secret-token");
    if (!header) return false;
    return safeEqualString(header, this.webhookSecret);
  }

  parseIncoming(payload: unknown): IncomingMessage | null {
    const parsed = telegramUpdateSchema.safeParse(payload);
    if (!parsed.success || !parsed.data.message) return null;

    const msg = parsed.data.message;
    if (msg.from?.is_bot) return null;

    const senderId = String(msg.from?.id ?? msg.chat.id);
    const chatId = String(msg.chat.id);
    const idPrefix = this.botId ? `tg:${this.botId}:${chatId}` : `tg:${chatId}`;
    const providerMessageId = `${idPrefix}:${msg.message_id}`;
    const replyToProviderMessageId = msg.reply_to_message
      ? `${idPrefix}:${msg.reply_to_message.message_id}`
      : undefined;
    const receivedAt = new Date(msg.date * 1000).toISOString();

    if (msg.photo && msg.photo.length > 0) {
      const largest = msg.photo[msg.photo.length - 1]!;
      return {
        channel: "telegram",
        providerMessageId,
        senderId,
        chatId,
        type: "image",
        mediaId: largest.file_id,
        mimeType: "image/jpeg",
        fileSizeBytes: largest.file_size,
        caption: msg.caption,
        replyToProviderMessageId,
        receivedAt,
      };
    }

    if (msg.document) {
      const effectiveMime = normalizeTelegramMimeType(
        msg.document.mime_type,
        msg.document.file_name,
      );
      const isImage = effectiveMime.startsWith("image/");
      return {
        channel: "telegram",
        providerMessageId,
        senderId,
        chatId,
        type: isImage ? "image" : "document",
        mediaId: msg.document.file_id,
        mimeType: effectiveMime,
        fileSizeBytes: msg.document.file_size,
        caption: msg.caption,
        replyToProviderMessageId,
        receivedAt,
      };
    }

    const audio = msg.voice ?? msg.audio;
    if (audio) {
      return {
        channel: "telegram",
        providerMessageId,
        senderId,
        chatId,
        type: "audio",
        mediaId: audio.file_id,
        mimeType: audio.mime_type ?? "audio/ogg",
        fileSizeBytes: audio.file_size,
        caption: msg.caption,
        replyToProviderMessageId,
        receivedAt,
      };
    }

    if (msg.text) {
      return {
        channel: "telegram",
        providerMessageId,
        senderId,
        chatId,
        type: "text",
        text: msg.text,
        replyToProviderMessageId,
        receivedAt,
      };
    }

    return {
      channel: "telegram",
      providerMessageId,
      senderId,
      chatId,
      type: "unknown",
      receivedAt,
    };
  }

  async downloadMedia(mediaId: string): Promise<DownloadedMedia> {
    const metaUrl = `https://api.telegram.org/bot${this.botToken}/getFile?file_id=${encodeURIComponent(mediaId)}`;
    const metaRes = await this.fetchFn(metaUrl);
    if (!metaRes.ok) {
      throw new Error(`Telegram getFile gagal (${metaRes.status})`);
    }

    const metaJson = telegramGetFileResponseSchema.parse(await metaRes.json());
    if (!metaJson.ok || !metaJson.result?.file_path) {
      throw new Error(metaJson.description ?? "Telegram file_path tidak tersedia");
    }

    const fileUrl = `https://api.telegram.org/file/bot${this.botToken}/${metaJson.result.file_path}`;
    const fileRes = await this.fetchFn(fileUrl);
    if (!fileRes.ok) {
      throw new Error(`Telegram unduh file gagal (${fileRes.status})`);
    }

    const arrayBuffer = await fileRes.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);
    const headerMime = fileRes.headers.get("content-type")?.split(";")[0]?.trim();
    const mimeType = normalizeTelegramMimeType(
      headerMime,
      metaJson.result.file_path,
    );

    return {
      buffer,
      mimeType,
      sizeBytes: buffer.byteLength,
    };
  }

  async sendText(
    chatId: string,
    text: string,
    replyToMessageId?: string,
  ): Promise<string | undefined> {
    const numericReplyId = replyToMessageId?.startsWith("tg:")
      ? Number(replyToMessageId.split(":").at(-1))
      : undefined;

    const res = await this.fetchFn(
      `https://api.telegram.org/bot${this.botToken}/sendMessage`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          ...(numericReplyId && Number.isFinite(numericReplyId)
            ? { reply_parameters: { message_id: numericReplyId } }
            : {}),
        }),
      },
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(`Telegram sendMessage gagal (${res.status}): ${detail}`);
    }

    const body = (await res.json().catch(() => null)) as {
      ok?: boolean;
      result?: { message_id?: number };
    } | null;
    const sentId = body?.result?.message_id;
    return typeof sentId === "number" && Number.isFinite(sentId)
      ? String(sentId)
      : undefined;
  }

  async editText(
    chatId: string,
    messageId: string,
    text: string,
  ): Promise<void> {
    const numericMessageId = Number(messageId);
    if (!Number.isFinite(numericMessageId)) {
      throw new Error(`Telegram editMessageText message_id tidak valid: ${messageId}`);
    }

    const res = await this.fetchFn(
      `https://api.telegram.org/bot${this.botToken}/editMessageText`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          message_id: numericMessageId,
          text,
        }),
      },
    );

    if (!res.ok) {
      const detail = await res.text().catch(() => "");
      throw new Error(
        `Telegram editMessageText gagal (${res.status}): ${detail}`,
      );
    }
  }

  async sendChatAction(
    chatId: string,
    action: "typing" | "upload_photo",
  ): Promise<void> {
    try {
      await this.fetchFn(
        `https://api.telegram.org/bot${this.botToken}/sendChatAction`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            chat_id: chatId,
            action,
          }),
          signal: AbortSignal.timeout(2_500),
        },
      );
    } catch {
      // Indikator mengetik bersifat best-effort agar tidak menghambat respons utama.
    }
  }
}
