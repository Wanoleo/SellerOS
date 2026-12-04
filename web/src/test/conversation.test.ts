import { expect, it } from "vitest";
import { conversationTurns } from "../../../shared/conversation";

it("interleaves persisted replies with source messages and preserves order links", () => {
  const ts = "2026-12-04T00:00:00Z";
  const messages = [1, 2].map((sequence) => ({
    id: `m${sequence}`,
    sequence,
    text: `Customer ${sequence}`,
    role: "customer",
    type: "text",
    ts,
  }));
  const replies = [
    {
      id: "r2",
      source_message_id: "m2",
      text: "Order recorded",
      source: "agent",
      ts,
      order_id: "order-2",
    },
    { id: "r1", source_message_id: "m1", text: "Quote", source: "agent", ts },
  ];
  const turns = conversationTurns(messages, replies);
  expect(turns.map((turn) => turn.text)).toEqual([
    "Customer 1",
    "Quote",
    "Customer 2",
    "Order recorded",
  ]);
  expect(turns[3]?.order_id).toBe("order-2");
  expect(messages[0]?.id).toBe("m1");
});
