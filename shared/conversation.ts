type CustomerMessage = {
  id: string;
  text: string;
  ts: string;
  role: string;
  type: string;
  sequence: number;
  order_id?: string | null;
  evidence_id?: string | null;
};
type Reply = {
  id: string;
  text: string;
  ts: string;
  source: string;
  source_message_id: string;
  order_id?: string | null;
};
export type ConversationTurn = {
  id: string;
  text: string;
  ts: string;
  role: string;
  type: string;
  order_id?: string | null;
  evidence_id?: string | null;
};

/** Preserve source-message order when timestamps tie, including fixed-clock fixtures. */
export function conversationTurns(
  messages: CustomerMessage[],
  replies: Reply[],
): ConversationTurn[] {
  const sequence = new Map(
    messages.map((message) => [message.id, message.sequence]),
  );
  const turns = [
    ...messages.map((message) => ({
      ...message,
      id: `message:${message.id}`,
      rank: message.sequence,
    })),
    ...replies.map((reply) => ({
      id: `reply:${reply.id}`,
      text: reply.text,
      ts: reply.ts,
      role: reply.source === "human" ? "seller" : "assistant",
      type: "text",
      order_id: reply.order_id,
      evidence_id: null,
      rank:
        (sequence.get(reply.source_message_id) ?? Number.MAX_SAFE_INTEGER - 1) +
        0.5,
    })),
  ];
  return turns.sort(
    (a, b) =>
      Date.parse(a.ts) - Date.parse(b.ts) ||
      a.rank - b.rank ||
      a.id.localeCompare(b.id),
  );
}
