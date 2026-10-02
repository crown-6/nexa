// The one select used to read messages, so every read, including quoted
// replies, goes through the same RLS read policy on messages.
export const MESSAGE_SELECT = '*, message_attachments(*)'
