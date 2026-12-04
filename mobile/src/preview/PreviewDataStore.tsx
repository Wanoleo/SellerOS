import React, { createContext, useCallback, useContext, useMemo, useState } from 'react';
import {
  AuditView,
  BusinessSettings,
  ClaimFinding,
  ClarificationDraft,
  CustomerUpdateRequest,
  CustomerView,
  GraphView,
  MessageView,
  MetricsView,
  OrderCreateRequest,
  OrderView,
  PaymentClaim,
  PrivacyPolicyView,
  ProductCreateRequest,
  ProductUpdateRequest,
  ProductView,
  ReservationSettingsView,
  StatementImportView,
} from '../api/types';
import { orderNeedsPaymentReview } from '../domain/guards';
import {
  PREVIEW_AUDIT,
  PREVIEW_CLAIMS,
  PREVIEW_CONVERSATIONS,
  PREVIEW_CUSTOMERS,
  PREVIEW_DRAFTS,
  PREVIEW_FINDINGS,
  PREVIEW_GRAPHS,
  PREVIEW_MESSAGES,
  PREVIEW_ORDERS,
  PREVIEW_PRIVACY_POLICY,
  PREVIEW_PRODUCTS,
  PREVIEW_RESERVATION_SETTINGS,
  PREVIEW_SETTINGS,
  PREVIEW_STATEMENTS,
  PreviewConversationItem,
} from '../preview/fixtures';
import { formatPkr, multiplyIntegerPaisa } from '../utils/money';

interface PreviewStoreValue {
  orders: OrderView[];
  products: ProductView[];
  customers: CustomerView[];
  customerNames: Record<string, string>;
  productNames: Record<string, string>;
  conversations: PreviewConversationItem[];
  messagesByConv: Record<string, MessageView[]>;
  claimsByOrder: Record<string, PaymentClaim>;
  findingsByClaim: Record<string, ClaimFinding[]>;
  graphsByOrder: Record<string, GraphView>;
  drafts: ClarificationDraft[];
  statements: StatementImportView[];
  audit: AuditView[];
  settings: BusinessSettings;
  reservationSettings: ReservationSettingsView;
  privacyPolicy: PrivacyPolicyView;
  metrics: MetricsView;

  createOrderPreview: (payload: OrderCreateRequest) => OrderView;
  cancelOrderPreview: (orderId: string) => void;
  approveDispatchPreview: (orderId: string) => void;
  dispatchOrderPreview: (orderId: string) => void;
  deliverOrderPreview: (orderId: string) => void;
  sendMessagePreview: (conversationId: string, text: string) => void;
  attachReceiptPreview: (params: {
    orderId: string;
    reference: string;
    amountPaisa: number;
    senderLast4: string;
    conversationId?: string;
  }) => PaymentClaim;
  reinvestigateOrderPreview: (orderId: string) => boolean;
  importCsvPreview: (source: string, csvText: string) => StatementImportView;
  createSmsProposalPreview: (params: {
    source: string;
    reference: string;
    amountPaisa: number;
    senderLast4: string;
  }) => StatementImportView;
  confirmStatementPreview: (statementId: string) => void;
  createProductPreview: (payload: ProductCreateRequest) => ProductView;
  updateProductPreview: (productId: string, payload: ProductUpdateRequest) => void;
  upsertCustomerPreview: (customerId: string, payload: CustomerUpdateRequest) => CustomerView;
  approveDraftPreview: (draftId: string) => void;
  updateSettingsPreview: (next: BusinessSettings) => void;
  updateReservationSettingsPreview: (ttlSeconds: number | null) => void;
  updatePrivacyPolicyPreview: (evidenceDays: number, chatDays: number) => void;
  launchScenarioPreview: (name: string) => string;
}

const PreviewStoreContext = createContext<PreviewStoreValue | null>(null);

export function PreviewStoreProvider({ children }: { children: React.ReactNode }) {
  const [orders, setOrders] = useState<OrderView[]>(PREVIEW_ORDERS);
  const [products, setProducts] = useState<ProductView[]>(PREVIEW_PRODUCTS);
  const [customers, setCustomers] = useState<CustomerView[]>(PREVIEW_CUSTOMERS);
  const [conversations, setConversations] =
    useState<PreviewConversationItem[]>(PREVIEW_CONVERSATIONS);
  const [messagesByConv, setMessagesByConv] =
    useState<Record<string, MessageView[]>>(PREVIEW_MESSAGES);
  const [claimsByOrder, setClaimsByOrder] =
    useState<Record<string, PaymentClaim>>(PREVIEW_CLAIMS);
  const [findingsByClaim, setFindingsByClaim] =
    useState<Record<string, ClaimFinding[]>>(PREVIEW_FINDINGS);
  const [graphsByOrder, setGraphsByOrder] =
    useState<Record<string, GraphView>>(PREVIEW_GRAPHS);
  const [drafts, setDrafts] = useState<ClarificationDraft[]>(PREVIEW_DRAFTS);
  const [statements, setStatements] = useState<StatementImportView[]>(PREVIEW_STATEMENTS);
  const [audit, setAudit] = useState<AuditView[]>(PREVIEW_AUDIT);
  const [settings, setSettings] = useState<BusinessSettings>(PREVIEW_SETTINGS);
  const [reservationSettings, setReservationSettings] = useState<ReservationSettingsView>(
    PREVIEW_RESERVATION_SETTINGS
  );
  const [privacyPolicy, setPrivacyPolicy] =
    useState<PrivacyPolicyView>(PREVIEW_PRIVACY_POLICY);

  const customerNames = useMemo(
    () => Object.fromEntries(customers.map((c) => [c.id, c.name])),
    [customers]
  );

  const productNames = useMemo(
    () => Object.fromEntries(products.map((p) => [p.id, p.name])),
    [products]
  );

  const metrics: MetricsView = useMemo(() => {
    const counts: Record<string, number> = {};
    let heldCount = 0;
    let heldPaisa = 0;
    let pendingCount = 0;
    let pendingPaisa = 0;
    let fulfilledPaisa = 1950000; // Base completed earlier today in synthetic demo

    for (const o of orders) {
      counts[o.status] = (counts[o.status] ?? 0) + 1;
      if (orderNeedsPaymentReview(o)) {
        heldCount += 1;
        heldPaisa += o.total_paisa;
      }
      if (o.payment_status !== 'VERIFIED' && o.payment_status !== 'NOT_REQUIRED') {
        pendingCount += 1;
        pendingPaisa += o.total_paisa;
      }
      if (o.status === 'DISPATCHED' || o.status === 'DELIVERED') {
        fulfilledPaisa += o.total_paisa;
      }
    }

    return {
      order_count: orders.filter((o) => o.status !== 'CANCELLED').length,
      pending_payment_count: pendingCount,
      pending_payment_paisa: pendingPaisa,
      held_count: heldCount,
      held_value_paisa: heldPaisa,
      fulfilled_revenue_paisa: fulfilledPaisa,
      profit_paisa: null,
      profit_note: 'Gross margin excludes delivery fees and refunds (synthetic preview).',
      counts_by_status: counts,
      best_sellers: [],
      citations: ['orders:live-preview', 'statements:demo-preview'],
      from_utc: '2026-12-02T00:00:00Z',
      to_utc: new Date().toISOString(),
      unclassified_legacy_orders: 0,
    };
  }, [orders]);

  const appendAudit = useCallback((action: string, targetId: string) => {
    setAudit((prev) => [
      {
        id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        actor_id: 'preview-owner',
        action,
        target_id: targetId,
        created_at: new Date().toISOString(),
        sequence: (prev[0]?.sequence ?? 100) + 1,
        request_id: `req-preview-${Date.now().toString(36)}`,
      },
      ...prev,
    ]);
  }, []);

  const createOrderPreview = useCallback(
    (payload: OrderCreateRequest): OrderView => {
      const id = `ORD-${10489 + orders.length}`;
      const lines = payload.items.map((line) => {
        const prod = products.find((p) => p.id === line.product_id);
        const unitPrice = prod?.price_paisa ?? 100000;
        return {
          product_id: line.product_id,
          quantity: line.quantity,
          unit_price_paisa: unitPrice,
          unit_cost_paisa: prod?.unit_cost_paisa ?? null,
        };
      });
      const totalPaisa = lines.reduce(
        (sum, l) => sum + multiplyIntegerPaisa(l.unit_price_paisa, l.quantity),
        0
      );
      const isCod = payload.payment_mode === 'COD';
      const newOrder: OrderView = {
        id,
        customer_id: payload.customer_id,
        items: lines,
        payment_mode: payload.payment_mode,
        payment_status: isCod ? 'NOT_REQUIRED' : 'AWAITING',
        status: isCod ? 'READY_FOR_APPROVAL' : 'CONFIRMED',
        version: 1,
        evidence_version: 1,
        total_paisa: totalPaisa,
        confirmed_at: new Date().toISOString(),
        reservation_expires_at: isCod
          ? null
          : new Date(Date.now() + 6 * 3600 * 1000).toISOString(),
      };

      setOrders((prev) => [newOrder, ...prev]);
      setProducts((prev) =>
        prev.map((p) => {
          const line = payload.items.find((i) => i.product_id === p.id);
          if (!line) return p;
          const nextReserved = p.reserved + line.quantity;
          const nextAvail = Math.max(0, p.stock - nextReserved);
          return {
            ...p,
            reserved: nextReserved,
            available_stock: nextAvail,
            low_stock: nextAvail <= (p.low_stock_threshold ?? 3),
            version: p.version + 1,
          };
        })
      );
      appendAudit('order.confirmed', id);
      return newOrder;
    },
    [orders.length, products, appendAudit]
  );

  const cancelOrderPreview = useCallback(
    (orderId: string) => {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId && o.status !== 'DISPATCHED' && o.status !== 'DELIVERED'
            ? { ...o, status: 'CANCELLED', version: o.version + 1 }
            : o
        )
      );
      appendAudit('order.cancelled', orderId);
    },
    [appendAudit]
  );

  const approveDispatchPreview = useCallback(
    (orderId: string) => {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId &&
          (o.payment_status === 'VERIFIED' ||
            (o.payment_mode === 'COD' && o.payment_status === 'NOT_REQUIRED'))
            ? { ...o, status: 'APPROVED', version: o.version + 1 }
            : o
        )
      );
      appendAudit('dispatch.human_approved', orderId);
    },
    [appendAudit]
  );

  const dispatchOrderPreview = useCallback(
    (orderId: string) => {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId && o.status === 'APPROVED'
            ? { ...o, status: 'DISPATCHED', version: o.version + 1 }
            : o
        )
      );
      appendAudit('shipment.simulated_dispatched', orderId);
    },
    [appendAudit]
  );

  const deliverOrderPreview = useCallback(
    (orderId: string) => {
      setOrders((prev) =>
        prev.map((o) =>
          o.id === orderId && o.status === 'DISPATCHED'
            ? { ...o, status: 'DELIVERED', version: o.version + 1 }
            : o
        )
      );
      appendAudit('shipment.simulated_delivered', orderId);
    },
    [appendAudit]
  );

  const sendMessagePreview = useCallback((conversationId: string, text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    const now = new Date().toISOString();
    setMessagesByConv((prev) => {
      const existing = prev[conversationId] ?? [];
      const nextMsg: MessageView = {
        id: `m-preview-${Date.now()}`,
        conversation_id: conversationId,
        client_message_id: `cm-${Date.now()}`,
        text: trimmed,
        ts: now,
        sequence: existing.length + 1,
        run_id: `run-preview-${Date.now()}`,
        role: 'seller',
        type: 'text',
        version: 1,
      };
      return { ...prev, [conversationId]: [...existing, nextMsg] };
    });
    setConversations((prev) =>
      prev.map((c) =>
        c.conversation.id === conversationId
          ? { ...c, previewText: trimmed, timeLabel: 'Just now', unread: false }
          : c
      )
    );
  }, []);

  const attachReceiptPreview = useCallback(
    (params: {
      orderId: string;
      reference: string;
      amountPaisa: number;
      senderLast4: string;
      conversationId?: string;
    }): PaymentClaim => {
      const evId = `ev-${Date.now().toString(36)}`;
      const claimId = `claim-${params.orderId.toLowerCase()}-${Date.now().toString(36)}`;
      const claim: PaymentClaim = {
        id: claimId,
        order_id: params.orderId,
        reference_digest: `ref-hmac-${params.reference.slice(0, 6).toLowerCase()}`,
        amount_paisa: params.amountPaisa,
        ts: new Date().toISOString(),
        evidence_id: evId,
        evidence_sha256: `sha256-${evId}`,
        sender_last4: params.senderLast4 || null,
        advisory_hold: false,
        evidence_version: 2,
        status: 'UNVERIFIED',
        version: 1,
        sender_confidence_bps: 9400,
        sender_source: 'receipt_extraction',
      };
      setClaimsByOrder((prev) => ({ ...prev, [params.orderId]: claim }));
      setFindingsByClaim((prev) => ({
        ...prev,
        [claimId]: [
          {
            rule: 'R1_MERCHANT_RECORD_REQUIRED',
            severity: 'hold',
            message: `Receipt uploaded (${formatPkr(params.amountPaisa, { isolateLtr: false })}). Confirm a matching merchant record to verify.`,
          },
        ],
      }));
      setOrders((prev) =>
        prev.map((o) =>
          o.id === params.orderId
            ? {
                ...o,
                payment_status: 'UNVERIFIED',
                status: 'HELD',
                version: o.version + 1,
                evidence_version: o.evidence_version + 1,
              }
            : o
        )
      );
      if (params.conversationId) {
        const cid = params.conversationId;
        setMessagesByConv((prev) => {
          const existing = prev[cid] ?? [];
          return {
            ...prev,
            [cid]: [
              ...existing,
              {
                id: `m-ev-${Date.now()}`,
                conversation_id: cid,
                client_message_id: `cm-ev-${Date.now()}`,
                text: `Receipt uploaded (${formatPkr(params.amountPaisa, { isolateLtr: false })})`,
                ts: new Date().toISOString(),
                sequence: existing.length + 1,
                run_id: `run-ev-${Date.now()}`,
                role: 'customer',
                type: 'image',
                version: 1,
                evidence_id: evId,
                order_id: params.orderId,
              },
            ],
          };
        });
      }
      appendAudit('claim.submitted_held', params.orderId);
      return claim;
    },
    [appendAudit]
  );

  const reconcileConfirmedRecords = useCallback(
    (targetOrderId?: string, confirmedList?: StatementImportView[]): boolean => {
      const list = confirmedList ?? statements;
      const hasConfirmedAny = list.some((s) => s.status === 'confirmed' && s.id !== 'stmt-2026-12-02-am');
      if (!hasConfirmedAny) {
        return false;
      }

      let matched = false;
      setOrders((prev) =>
        prev.map((o) => {
          if (targetOrderId && o.id !== targetOrderId) return o;
          if (o.payment_status === 'UNVERIFIED' || o.payment_status === 'CLAIMED') {
            matched = true;
            return {
              ...o,
              payment_status: 'VERIFIED',
              status: 'READY_FOR_APPROVAL',
              version: o.version + 1,
            };
          }
          return o;
        })
      );

      if (matched) {
        const oid = targetOrderId ?? 'ORD-10488';
        setClaimsByOrder((prev) => {
          const existing = prev[oid];
          if (!existing) return prev;
          setFindingsByClaim((fPrev) => ({
            ...fPrev,
            [existing.id]: [
              {
                rule: 'R3_EXACT_PAISA_MATCH',
                severity: 'verified',
                message: 'Matched confirmed merchant record with conserved allocation.',
              },
            ],
          }));
          return {
            ...prev,
            [oid]: { ...existing, status: 'VERIFIED', version: (existing.version ?? 1) + 1 },
          };
        });
        setGraphsByOrder((gPrev) => {
          const cur = gPrev[oid];
          if (!cur) return gPrev;
          return {
            ...gPrev,
            [oid]: {
              ...cur,
              states: { merchant_match: 'verified', dispatch_guard: 'awaiting_human_approval' },
              explanations: [
                'Payment is verified against confirmed merchant record with committed allocation. Human dispatch approval is now enabled.',
              ],
            },
          };
        });
        setConversations((cPrev) =>
          cPrev.map((c) =>
            c.linkedOrderId === oid ? { ...c, needsReview: false, verified: true } : c
          )
        );
        appendAudit('payment.verified_allocated', oid);
      }
      return matched;
    },
    [statements, appendAudit]
  );

  const reinvestigateOrderPreview = useCallback(
    (orderId: string): boolean => {
      return reconcileConfirmedRecords(orderId);
    },
    [reconcileConfirmedRecords]
  );

  const importCsvPreview = useCallback(
    (source: string, csvText: string): StatementImportView => {
      const lines = csvText
        .trim()
        .split('\n')
        .filter((l) => l.trim().length > 0);
      const created: StatementImportView = {
        id: `stmt-csv-${Date.now().toString(36)}`,
        source: source.trim() || 'Bank Statement CSV (Preview)',
        status: 'pending_confirmation',
        row_count: lines.length,
        imported_rows: lines.length,
        duplicate_rows: 0,
        row_errors: [],
        version: 1,
      };
      setStatements((prev) => [created, ...prev]);
      appendAudit('statement.csv_imported', created.id);
      return created;
    },
    [appendAudit]
  );

  const createSmsProposalPreview = useCallback(
    (params: {
      source: string;
      reference: string;
      amountPaisa: number;
      senderLast4: string;
    }): StatementImportView => {
      const created: StatementImportView = {
        id: `stmt-sms-${Date.now().toString(36)}`,
        source: `${params.source} · ${formatPkr(params.amountPaisa, { isolateLtr: false })} (****${params.senderLast4 || '0000'})`,
        status: 'pending_confirmation',
        row_count: 1,
        imported_rows: 1,
        duplicate_rows: 0,
        row_errors: [],
        version: 1,
      };
      setStatements((prev) => [created, ...prev]);
      appendAudit('statement.sms_proposed', created.id);
      return created;
    },
    [appendAudit]
  );

  const confirmStatementPreview = useCallback(
    (statementId: string) => {
      setStatements((prev) => {
        const updated = prev.map((s) =>
          s.id === statementId ? { ...s, status: 'confirmed', version: s.version + 1 } : s
        );
        reconcileConfirmedRecords(undefined, updated);
        return updated;
      });
      appendAudit('statement.confirmed', statementId);
    },
    [appendAudit, reconcileConfirmedRecords]
  );

  const createProductPreview = useCallback(
    (payload: ProductCreateRequest): ProductView => {
      const threshold = payload.low_stock_threshold ?? 3;
      const created: ProductView = {
        id: `prod-${Date.now().toString(36)}`,
        name: payload.name.trim(),
        price_paisa: payload.price_paisa,
        floor_price_paisa: payload.floor_price_paisa,
        stock: payload.stock,
        reserved: 0,
        available_stock: payload.stock,
        low_stock: payload.stock <= threshold,
        low_stock_threshold: threshold,
        unit_cost_paisa: payload.unit_cost_paisa ?? null,
        version: 1,
      };
      setProducts((prev) => [created, ...prev]);
      appendAudit('product.created', created.id);
      return created;
    },
    [appendAudit]
  );

  const updateProductPreview = useCallback(
    (productId: string, payload: ProductUpdateRequest) => {
      setProducts((prev) =>
        prev
          .map((p) => {
            if (p.id !== productId) return p;
            const avail = Math.max(0, payload.stock - p.reserved);
            const threshold = payload.low_stock_threshold ?? p.low_stock_threshold ?? 3;
            return {
              ...p,
              name: payload.name.trim(),
              price_paisa: payload.price_paisa,
              floor_price_paisa: payload.floor_price_paisa,
              stock: payload.stock,
              available_stock: avail,
              low_stock: avail <= threshold,
              low_stock_threshold: threshold,
              archived: payload.archived,
              version: p.version + 1,
            };
          })
          .filter((p) => !p.archived)
      );
      appendAudit(payload.archived ? 'product.archived' : 'product.updated', productId);
    },
    [appendAudit]
  );

  const upsertCustomerPreview = useCallback(
    (customerId: string, payload: CustomerUpdateRequest): CustomerView => {
      const updated: CustomerView = {
        id: customerId,
        name: payload.name.trim(),
        phone: payload.phone ?? '',
        address: payload.address ?? '',
        preferences: payload.preferences ?? '',
        language: payload.language ?? 'en',
        version: payload.expected_version + 1,
      };
      setCustomers((prev) => {
        const exists = prev.some((c) => c.id === customerId);
        return exists
          ? prev.map((c) => (c.id === customerId ? updated : c))
          : [updated, ...prev];
      });
      appendAudit('customer.upserted', customerId);
      return updated;
    },
    [appendAudit]
  );

  const approveDraftPreview = useCallback(
    (draftId: string) => {
      setDrafts((prev) =>
        prev.map((d) =>
          d.id === draftId
            ? {
                ...d,
                status: 'sent_simulated',
                sent_at: new Date().toISOString(),
                version: (d.version ?? 1) + 1,
              }
            : d
        )
      );
      appendAudit('draft.human_approved_simulated', draftId);
    },
    [appendAudit]
  );

  const updateSettingsPreview = useCallback(
    (next: BusinessSettings) => {
      setSettings((prev) => ({
        ...prev,
        ...next,
        version: (prev.version ?? 1) + 1,
      }));
      appendAudit('settings.updated', 'business');
    },
    [appendAudit]
  );

  const updateReservationSettingsPreview = useCallback(
    (ttlSeconds: number | null) => {
      setReservationSettings((prev) => ({
        reservation_ttl_seconds: ttlSeconds,
        version: prev.version + 1,
      }));
      appendAudit('settings.reservation_updated', 'reservation');
    },
    [appendAudit]
  );

  const updatePrivacyPolicyPreview = useCallback(
    (evidenceDays: number, chatDays: number) => {
      setPrivacyPolicy((prev) => ({
        ...prev,
        evidence_days: evidenceDays,
        chat_days: chatDays,
        version: prev.version + 1,
      }));
      appendAudit('privacy.policy_updated', 'privacy');
    },
    [appendAudit]
  );

  const launchScenarioPreview = useCallback(
    (name: string): string => {
      const id = `ORD-${10490 + orders.length}`;
      if (name === 'duplicate_receipt') {
        const conflictOrder: OrderView = {
          id,
          customer_id: 'cust-bilal',
          items: [{ product_id: 'prod-brownies', quantity: 1, unit_price_paisa: 350000 }],
          payment_mode: 'PREPAID',
          payment_status: 'CONFLICT',
          status: 'HELD',
          version: 1,
          evidence_version: 1,
          total_paisa: 350000,
          confirmed_at: new Date().toISOString(),
        };
        setOrders((prev) => [conflictOrder, ...prev]);
        appendAudit('simulator.duplicate_receipt_launched', id);
        return `Simulated scenario "${name}" created held conflict order #${id}.`;
      }
      const goldenOrder: OrderView = {
        id,
        customer_id: 'cust-sara',
        items: [{ product_id: 'prod-vanilla-cake', quantity: 1, unit_price_paisa: 450000 }],
        payment_mode: 'PREPAID',
        payment_status: 'UNVERIFIED',
        status: 'HELD',
        version: 1,
        evidence_version: 1,
        total_paisa: 450000,
        confirmed_at: new Date().toISOString(),
      };
      setOrders((prev) => [goldenOrder, ...prev]);
      appendAudit('simulator.golden_path_launched', id);
      return `Simulated scenario "${name}" created held order #${id} (confirm statement to verify).`;
    },
    [orders.length, appendAudit]
  );

  const value = useMemo<PreviewStoreValue>(
    () => ({
      orders,
      products,
      customers,
      customerNames,
      productNames,
      conversations,
      messagesByConv,
      claimsByOrder,
      findingsByClaim,
      graphsByOrder,
      drafts,
      statements,
      audit,
      settings,
      reservationSettings,
      privacyPolicy,
      metrics,
      createOrderPreview,
      cancelOrderPreview,
      approveDispatchPreview,
      dispatchOrderPreview,
      deliverOrderPreview,
      sendMessagePreview,
      attachReceiptPreview,
      reinvestigateOrderPreview,
      importCsvPreview,
      createSmsProposalPreview,
      confirmStatementPreview,
      createProductPreview,
      updateProductPreview,
      upsertCustomerPreview,
      approveDraftPreview,
      updateSettingsPreview,
      updateReservationSettingsPreview,
      updatePrivacyPolicyPreview,
      launchScenarioPreview,
    }),
    [
      orders,
      products,
      customers,
      customerNames,
      productNames,
      conversations,
      messagesByConv,
      claimsByOrder,
      findingsByClaim,
      graphsByOrder,
      drafts,
      statements,
      audit,
      settings,
      reservationSettings,
      privacyPolicy,
      metrics,
      createOrderPreview,
      cancelOrderPreview,
      approveDispatchPreview,
      dispatchOrderPreview,
      deliverOrderPreview,
      sendMessagePreview,
      attachReceiptPreview,
      reinvestigateOrderPreview,
      importCsvPreview,
      createSmsProposalPreview,
      confirmStatementPreview,
      createProductPreview,
      updateProductPreview,
      upsertCustomerPreview,
      approveDraftPreview,
      updateSettingsPreview,
      updateReservationSettingsPreview,
      updatePrivacyPolicyPreview,
      launchScenarioPreview,
    ]
  );

  return <PreviewStoreContext.Provider value={value}>{children}</PreviewStoreContext.Provider>;
}

export function usePreviewStore(): PreviewStoreValue {
  const ctx = useContext(PreviewStoreContext);
  if (!ctx) {
    throw new Error('usePreviewStore must be used within PreviewStoreProvider');
  }
  return ctx;
}
