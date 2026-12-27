export type MessagingChannel = "whatsapp" | "telegram";

export type IncomingMessageType = "image" | "audio" | "text" | "document" | "unknown";

export interface IncomingMessage {
  channel: MessagingChannel;
  providerMessageId: string;
  senderId: string;
  chatId: string;
  type: IncomingMessageType;
  mediaId?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  caption?: string;
  text?: string;
  replyToProviderMessageId?: string;
  receivedAt: string;
}

export interface DownloadedMedia {
  buffer: Buffer;
  mimeType: string;
  sizeBytes: number;
}

export interface ChannelAdapter {
  readonly channel: MessagingChannel;
  verifyWebhook(request: Request, rawBody: string): Promise<boolean> | boolean;
  parseIncoming(payload: unknown): IncomingMessage | null;
  downloadMedia(mediaId: string): Promise<DownloadedMedia>;
  sendText(
    chatId: string,
    text: string,
    replyToMessageId?: string,
  ): Promise<string | void>;
  editText?(chatId: string, messageId: string, text: string): Promise<void>;
  sendChatAction?(
    chatId: string,
    action: "typing" | "upload_photo",
  ): Promise<void>;
}
