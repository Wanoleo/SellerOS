import { TranslatedText } from "../components/translated-text";
import { useMemo, useState } from "react";
import { conversationTurns } from "../../../shared/conversation";
import { Link, useParams } from "react-router-dom";
import { ChevronRight, MessageCircle, Search } from "lucide-react";
import type {
  ConversationPage,
  ConversationView,
  MessagePage,
} from "../lib/contracts";
import { previewConversations, previewMessages } from "../lib/fixtures";
import { useSession } from "../lib/session";
import { useResource } from "../lib/resource";
import { useDirectory } from "../lib/directory";
import { handoffReasonLabel, useLanguage } from "../lib/i18n";
import {
  Avatar,
  Empty,
  PageHeader,
  Pagination,
  ResourceState,
} from "../components/common";
import { customerName } from "../components/orders-table";
import { Button } from "../components/ui/button";
import { MessageIntake } from "../components/message-intake";
import { StartConversation } from "../components/start-conversation";
import { ConversationControl } from "../components/conversation-control";
import { ProductPhotoIntake } from "../components/product-photo-intake";
import { ConversationCheckout } from "../components/conversation-checkout";

type ConversationWithHandoff = ConversationView & {
  handoff_reason?: string | null;
};

const emptyMessages: MessagePage = { items: [], next_cursor: null };
export function Conversations() {
  const { id } = useParams();
  const { session } = useSession();
  const directory = useDirectory();
  const { t, locale } = useLanguage();
  const [cursor, setCursor] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const conversations = useResource<ConversationPage>(
    `/conversations?limit=20${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    previewConversations,
  );
  const resolveCustomer = (customerId: string) =>
    session?.preview
      ? customerName(customerId, true)
      : (directory.customers[customerId] ??
        `Customer ${customerId.slice(0, 8)}`);

  const selected = conversations.data?.items.find((c) => c.id === id);
  const detail = useResource<ConversationView | null>(
    id ? `/conversations/${encodeURIComponent(id)}` : null,
    null,
  );
  const selectedFixture = useMemo(
    () => (id === "conversation-0" ? previewMessages : emptyMessages),
    [id],
  );
  const [messageCursor, setMessageCursor] = useState<string | null>(null);
  const messages = useResource<MessagePage>(
    id
      ? `/conversations/${encodeURIComponent(id)}/messages?limit=30${messageCursor ? `&cursor=${encodeURIComponent(messageCursor)}` : ""}`
      : null,
    selectedFixture,
  );

  const visibleConversations = useMemo(
    () =>
      (conversations.data?.items ?? []).filter((c) =>
        `${resolveCustomer(c.customer_id)} ${c.customer_id}`
          .toLowerCase()
          .includes(search.toLowerCase()),
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [conversations.data?.items, directory.customers, search, session?.preview],
  );

  const activeConv = (detail.data ?? selected) as
    ConversationWithHandoff | undefined;
  const activeHandoff = handoffReasonLabel(activeConv?.handoff_reason, locale);

  return (
    <div className="page">
      <PageHeader
        title={t("Conversations")}
        subtitle="Your customer conversations, in one place."
      >
        <Button asChild variant="outline">
          <Link to="/customers">{t("Customers")}</Link>
        </Button>
        <Button
          variant="outline"
          onClick={() => {
            conversations.refresh();
            messages.refresh();
            detail.refresh();
          }}
        >
          {t("Refresh")}
        </Button>
      </PageHeader>
      <StartConversation onCreated={conversations.refresh} />
      <div className="inbox-surface">
        <aside className="conversation-list">
          <label className="search-input">
            <Search size={16} />
            <span className="sr-only">{t("Search this page")}</span>
            <input
              placeholder={t("Search this page")}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <p className="page-scope">
            {t("Search and filters apply to the loaded page.")}
          </p>
          <ResourceState
            loading={conversations.loading}
            error={conversations.error}
            retry={conversations.refresh}
          >
            {visibleConversations.length ? (
              visibleConversations.map((c) => {
                const handoff = (c as ConversationWithHandoff).handoff_reason;
                const display = resolveCustomer(c.customer_id);
                return (
                  <Link
                    className={`conversation-row ${c.id === id ? "active" : ""}`}
                    key={c.id}
                    to={`/conversations/${encodeURIComponent(c.id)}`}
                    onClick={() => setMessageCursor(null)}
                  >
                    <Avatar name={display} />
                    <div>
                      <strong>{display}</strong>
                      <small>
                        <TranslatedText text={"Simulated channel ·"} />{" "}
                        {new Date(c.ts).toLocaleDateString()}
                      </small>
                      {(c.human_takeover || handoff) && (
                        <div>
                          <span className="badge badge-amber">
                            {c.human_takeover
                              ? t("Seller takeover")
                              : t("Handoff needed")}
                          </span>
                        </div>
                      )}
                    </div>
                    <ChevronRight size={16} />
                  </Link>
                );
              })
            ) : (
              <Empty text="No conversations yet" />
            )}
          </ResourceState>
          <Pagination
            next={conversations.data?.next_cursor}
            cursor={cursor}
            onChange={setCursor}
          />
        </aside>
        <section className="chat-panel">
          {id ? (
            <>
              <header className="chat-header">
                <Avatar
                  name={selected ? resolveCustomer(selected.customer_id) : id}
                />
                <div>
                  <h2>
                    {selected ? resolveCustomer(selected.customer_id) : id}
                  </h2>
                  <small>
                    <TranslatedText text={"Simulated channel ·"} trailing />
                    {t("Customer messages")} ·{" "}
                    {t("Courier and channel actions are simulated.")}
                  </small>
                  {(activeConv?.human_takeover || activeHandoff) && (
                    <div className="detail-badges">
                      {activeConv?.human_takeover && (
                        <span className="badge badge-amber">
                          {t("Seller takeover")}
                        </span>
                      )}
                      {activeHandoff && (
                        <span className="muted">{t(activeHandoff)}</span>
                      )}
                    </div>
                  )}
                </div>
              </header>
              <div className="messages">
                {!detail.data?.replies?.length && detail.data?.sales_reply && (
                  <article className="message">
                    <strong>
                      <TranslatedText text={"Sales agent · Simulated reply"} />
                    </strong>
                    <p dir="auto">{detail.data.sales_reply}</p>
                    {detail.data.sales_order_id && (
                      <Link
                        className="text-link"
                        to={`/orders/${encodeURIComponent(detail.data.sales_order_id)}`}
                      >
                        <TranslatedText text={"Open recorded order"} />
                      </Link>
                    )}
                    <p className="muted">
                      <TranslatedText
                        text={
                          "Refresh after the worker processes each customer message."
                        }
                      />
                    </p>
                  </article>
                )}
                <ResourceState
                  loading={messages.loading}
                  error={messages.error}
                  retry={messages.refresh}
                >
                  {messages.data?.items.length ||
                  detail.data?.replies?.length ? (
                    conversationTurns(
                      messages.data?.items ?? [],
                      detail.data?.replies ?? [],
                    ).map((message) => (
                      <article className="message" key={message.id}>
                        <strong>
                          {message.role === "customer"
                            ? t("Customer")
                            : message.role === "seller"
                              ? "Seller · Simulated reply"
                              : "Sales agent · Simulated reply"}
                        </strong>
                        <p dir="auto">
                          {message.text || `${message.type} attachment`}
                        </p>
                        {message.order_id && (
                          <Link
                            className="text-link"
                            to={`/orders/${encodeURIComponent(message.order_id)}`}
                          >
                            {t("Order")} <bdi>#{message.order_id}</bdi>
                          </Link>
                        )}
                        <time dateTime={message.ts}>
                          {new Date(message.ts).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </time>
                      </article>
                    ))
                  ) : (
                    <Empty />
                  )}
                </ResourceState>
                <Pagination
                  next={messages.data?.next_cursor}
                  cursor={messageCursor}
                  onChange={setMessageCursor}
                />
              </div>
              {detail.data && (
                <ConversationControl
                  key={id}
                  conversation={detail.data}
                  refresh={() => {
                    detail.refresh();
                    conversations.refresh();
                  }}
                />
              )}
              <MessageIntake
                key={id}
                conversation={id}
                onAccepted={() => {
                  messages.refresh();
                  detail.refresh();
                }}
              />
              <ProductPhotoIntake
                key={`photo-${id}`}
                conversation={id}
                refresh={() => {
                  messages.refresh();
                  detail.refresh();
                }}
              />
              {detail.data && (
                <ConversationCheckout
                  key={`checkout-${id}`}
                  customer={detail.data.customer_id}
                />
              )}
            </>
          ) : (
            <div className="chat-empty">
              <MessageCircle size={36} strokeWidth={1.2} />
              <h2>{t("Choose a conversation")}</h2>
              <p className="muted">
                <TranslatedText text={"A little context goes a long way."} />
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
