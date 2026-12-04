import {
  AuditView,
  BusinessSettings,
  ClaimFinding,
  ClarificationDraft,
  ConversationView,
  CopilotAnswer,
  CustomerView,
  GraphView,
  InventoryRecommendationView,
  MessageView,
  MetricsView,
  OrderView,
  PaymentClaim,
  PrivacyPolicyView,
  ProductView,
  ReservationSettingsView,
  StatementImportView,
} from '../api/types';

export interface PreviewConversationItem {
  conversation: ConversationView;
  customerName: string;
  initials: string;
  previewText: string;
  timeLabel: string;
  unread: boolean;
  needsReview: boolean;
  verified: boolean;
  linkedOrderId: string | null;
}

export const PREVIEW_BUSINESS = {
  sellerId: 'demo-bakery',
  businessName: "Amina's Bakery",
  ownerName: 'Amina',
  ownerInitial: 'A',
};

export const PREVIEW_PRODUCTS: ProductView[] = [
  {
    id: 'prod-choc-box',
    name: 'Chocolate Box',
    price_paisa: 500000,
    floor_price_paisa: 470000,
    stock: 14,
    reserved: 3,
    available_stock: 11,
    low_stock: false,
    low_stock_threshold: 4,
    version: 3,
    unit_cost_paisa: 310000,
  },
  {
    id: 'prod-brownies',
    name: 'Fudge Brownies (Box of 6)',
    price_paisa: 350000,
    floor_price_paisa: 320000,
    stock: 5,
    reserved: 2,
    available_stock: 3,
    low_stock: true,
    low_stock_threshold: 4,
    version: 2,
    unit_cost_paisa: 195000,
  },
  {
    id: 'prod-vanilla-cake',
    name: 'Vanilla Cake (1 kg)',
    price_paisa: 450000,
    floor_price_paisa: 420000,
    stock: 6,
    reserved: 1,
    available_stock: 5,
    low_stock: false,
    low_stock_threshold: 2,
    version: 4,
    unit_cost_paisa: 260000,
  },
  {
    id: 'prod-cupcakes',
    name: 'Cupcakes (6 pcs)',
    price_paisa: 180000,
    floor_price_paisa: 160000,
    stock: 12,
    reserved: 1,
    available_stock: 11,
    low_stock: false,
    low_stock_threshold: 3,
    version: 1,
    unit_cost_paisa: 90000,
  },
];

export const PREVIEW_CUSTOMERS: CustomerView[] = [
  {
    id: 'cust-sara',
    name: 'Sara Khan',
    phone: '+92-300-0000101',
    address: 'Block 4, Clifton, Karachi (Synthetic)',
    preferences: 'Gift ribbon, evening delivery',
    language: 'roman_ur',
    version: 2,
  },
  {
    id: 'cust-ali',
    name: 'Ali Ahmed',
    phone: '+92-300-0000102',
    address: 'DHA Phase 6, Lahore (Synthetic)',
    preferences: 'Less sugar frosting',
    language: 'en',
    version: 2,
  },
  {
    id: 'cust-hira',
    name: 'Hira Malik',
    phone: '+92-300-0000103',
    address: 'F-7/2, Islamabad (Synthetic)',
    preferences: 'Eggless preference noted',
    language: 'roman_ur',
    version: 1,
  },
  {
    id: 'cust-bilal',
    name: 'Bilal Raza',
    phone: '+92-300-0000104',
    address: 'PECHS Block 2, Karachi (Synthetic)',
    preferences: 'Self pickup around 5 PM',
    language: 'en',
    version: 1,
  },
  {
    id: 'cust-ayesha',
    name: 'Ayesha Qureshi',
    phone: '+92-300-0000105',
    address: 'Gulberg III, Lahore (Synthetic)',
    preferences: 'Include birthday card',
    language: 'ur',
    version: 1,
  },
];

export const PREVIEW_CUSTOMER_NAMES: Record<string, string> = Object.fromEntries(
  PREVIEW_CUSTOMERS.map((c) => [c.id, c.name])
);

export const PREVIEW_PRODUCT_NAMES: Record<string, string> = Object.fromEntries(
  PREVIEW_PRODUCTS.map((p) => [p.id, p.name])
);

export const PREVIEW_RECOMMENDATIONS: InventoryRecommendationView[] = [
  {
    product_id: 'prod-brownies',
    name: 'Fudge Brownies (Box of 6)',
    available_stock: 3,
    recommended_order_qty: 12,
    reason: 'Available stock (3) is below low-stock threshold (4) for 7-day restock window.',
  },
];

export const PREVIEW_DRAFTS: ClarificationDraft[] = [
  {
    id: 'draft-10488',
    order_id: 'ORD-10488',
    evidence_version: 2,
    language: 'roman_ur',
    text: 'Assalam o Alaikum Sara! Aap ki Rs 10,000 ki receipt mil gayi hai. Bank statement update hote hi hum aap ka order confirm kar ke dispatch kar dein ge.',
    ts: '2026-12-02T05:26:00Z',
    status: 'pending',
    version: 1,
    simulated: true,
  },
  {
    id: 'draft-10486',
    order_id: 'ORD-10486',
    evidence_version: 2,
    language: 'en',
    text: 'Hello Ayesha, the uploaded payment reference matches an earlier order record. Could you share the transaction reference for Order #ORD-10486 so we can verify it promptly?',
    ts: '2026-12-02T04:00:00Z',
    status: 'pending',
    version: 1,
    simulated: true,
  },
];

export const PREVIEW_PRIVACY_POLICY: PrivacyPolicyView = {
  id: 'privacy',
  evidence_days: 30,
  chat_days: 90,
  version: 1,
};

export const PREVIEW_ORDERS: OrderView[] = [
  {
    id: 'ORD-10488',
    customer_id: 'cust-sara',
    items: [
      {
        product_id: 'prod-choc-box',
        quantity: 2,
        unit_price_paisa: 500000,
        unit_cost_paisa: 310000,
      },
    ],
    payment_mode: 'PREPAID',
    payment_status: 'UNVERIFIED',
    status: 'HELD',
    version: 3,
    evidence_version: 2,
    total_paisa: 1000000,
    confirmed_at: '2026-12-02T05:18:00Z',
    reservation_expires_at: '2026-12-02T11:18:00Z',
  },
  {
    id: 'ORD-10487',
    customer_id: 'cust-ali',
    items: [
      {
        product_id: 'prod-vanilla-cake',
        quantity: 1,
        unit_price_paisa: 450000,
        unit_cost_paisa: 260000,
      },
    ],
    payment_mode: 'PREPAID',
    payment_status: 'VERIFIED',
    status: 'READY_FOR_APPROVAL',
    version: 4,
    evidence_version: 3,
    total_paisa: 450000,
    confirmed_at: '2026-12-02T04:30:00Z',
    reservation_expires_at: null,
  },
  {
    id: 'ORD-10486',
    customer_id: 'cust-ayesha',
    items: [
      {
        product_id: 'prod-brownies',
        quantity: 1,
        unit_price_paisa: 350000,
        unit_cost_paisa: 195000,
      },
    ],
    payment_mode: 'PREPAID',
    payment_status: 'CONFLICT',
    status: 'HELD',
    version: 2,
    evidence_version: 2,
    total_paisa: 350000,
    confirmed_at: '2026-12-02T03:55:00Z',
    reservation_expires_at: '2026-12-02T09:55:00Z',
  },
  {
    id: 'ORD-10485',
    customer_id: 'cust-hira',
    items: [
      {
        product_id: 'prod-cupcakes',
        quantity: 2,
        unit_price_paisa: 180000,
        unit_cost_paisa: 90000,
      },
    ],
    payment_mode: 'PREPAID',
    payment_status: 'VERIFIED',
    status: 'APPROVED',
    version: 5,
    evidence_version: 2,
    total_paisa: 360000,
    confirmed_at: '2026-12-02T03:10:00Z',
    reservation_expires_at: null,
  },
  {
    id: 'ORD-10484',
    customer_id: 'cust-bilal',
    items: [
      {
        product_id: 'prod-choc-box',
        quantity: 1,
        unit_price_paisa: 500000,
        unit_cost_paisa: 310000,
      },
    ],
    payment_mode: 'PREPAID',
    payment_status: 'VERIFIED',
    status: 'DISPATCHED',
    version: 6,
    evidence_version: 2,
    total_paisa: 500000,
    confirmed_at: '2026-12-01T14:20:00Z',
    reservation_expires_at: null,
  },
];

export const PREVIEW_METRICS: MetricsView = {
  order_count: 12,
  pending_payment_count: 3,
  pending_payment_paisa: 1700000,
  held_count: 3,
  held_value_paisa: 1700000,
  fulfilled_revenue_paisa: 2450000,
  profit_paisa: 980000,
  profit_note: 'Gross margin excludes delivery fees and refunds (synthetic preview).',
  counts_by_status: {
    CONFIRMED: 2,
    HELD: 3,
    READY_FOR_APPROVAL: 2,
    APPROVED: 2,
    DISPATCHED: 3,
  },
  best_sellers: [],
  citations: ['orders:2026-12-02', 'statements:demo-preview'],
  from_utc: '2026-12-02T00:00:00Z',
  to_utc: '2026-12-02T12:00:00Z',
  unclassified_legacy_orders: 0,
};

export const PREVIEW_CONVERSATIONS: PreviewConversationItem[] = [
  {
    conversation: {
      id: 'conv-sara',
      customer_id: 'cust-sara',
      ts: '2026-12-02T05:24:00Z',
      channel: 'whatsapp_simulated',
      simulated: true,
      version: 4,
    },
    customerName: 'Sara Khan',
    initials: 'SK',
    previewText: 'Payment receipt sent',
    timeLabel: '10:24 AM',
    unread: false,
    needsReview: true,
    verified: false,
    linkedOrderId: 'ORD-10488',
  },
  {
    conversation: {
      id: 'conv-ali',
      customer_id: 'cust-ali',
      ts: '2026-12-02T04:36:00Z',
      channel: 'whatsapp_simulated',
      simulated: true,
      version: 3,
    },
    customerName: 'Ali Ahmed',
    initials: 'AA',
    previewText: 'Thank you!',
    timeLabel: '9:36 AM',
    unread: false,
    needsReview: false,
    verified: true,
    linkedOrderId: 'ORD-10487',
  },
  {
    conversation: {
      id: 'conv-hira',
      customer_id: 'cust-hira',
      ts: '2026-12-02T04:18:00Z',
      channel: 'whatsapp_simulated',
      simulated: true,
      version: 2,
    },
    customerName: 'Hira Malik',
    initials: 'HM',
    previewText: 'Chocolate box available hai?',
    timeLabel: '9:18 AM',
    unread: true,
    needsReview: false,
    verified: false,
    linkedOrderId: 'ORD-10485',
  },
  {
    conversation: {
      id: 'conv-bilal',
      customer_id: 'cust-bilal',
      ts: '2026-12-02T03:47:00Z',
      channel: 'whatsapp_simulated',
      simulated: true,
      version: 2,
    },
    customerName: 'Bilal Raza',
    initials: 'BR',
    previewText: 'Can I collect at 5?',
    timeLabel: '8:47 AM',
    unread: false,
    needsReview: false,
    verified: false,
    linkedOrderId: 'ORD-10484',
  },
];

export const PREVIEW_MESSAGES: Record<string, MessageView[]> = {
  'conv-sara': [
    {
      id: 'm1',
      conversation_id: 'conv-sara',
      client_message_id: 'cm-1',
      text: 'Assalam o Alaikum, 2 Chocolate Box order karne hain aaj sham ke liye.',
      ts: '2026-12-02T05:15:00Z',
      sequence: 1,
      run_id: 'run-1',
      role: 'customer',
      type: 'text',
      version: 1,
      order_id: 'ORD-10488',
    },
    {
      id: 'm2',
      conversation_id: 'conv-sara',
      client_message_id: 'cm-2',
      text: 'Wa Alaikum Assalam Sara! Order #ORD-10488 confirm ho gaya hai (Rs 10,000). Payment transfer ke baad receipt share kar dein.',
      ts: '2026-12-02T05:18:00Z',
      sequence: 2,
      run_id: 'run-2',
      role: 'seller',
      type: 'text',
      version: 1,
      order_id: 'ORD-10488',
    },
    {
      id: 'm3',
      conversation_id: 'conv-sara',
      client_message_id: 'cm-3',
      text: 'Payment receipt sent (Rs 10,000 transfer screenshot)',
      ts: '2026-12-02T05:24:00Z',
      sequence: 3,
      run_id: 'run-3',
      role: 'customer',
      type: 'image',
      version: 1,
      evidence_id: 'ev-sara-10488',
      order_id: 'ORD-10488',
    },
  ],
  'conv-ali': [
    {
      id: 'm4',
      conversation_id: 'conv-ali',
      client_message_id: 'cm-4',
      text: '1 kg Vanilla Cake ki payment transfer kar di hai.',
      ts: '2026-12-02T04:28:00Z',
      sequence: 1,
      run_id: 'run-4',
      role: 'customer',
      type: 'text',
      version: 1,
      order_id: 'ORD-10487',
    },
    {
      id: 'm5',
      conversation_id: 'conv-ali',
      client_message_id: 'cm-5',
      text: 'Shukriya Ali! Aap ki payment merchant record se verify ho gayi hai.',
      ts: '2026-12-02T04:34:00Z',
      sequence: 2,
      run_id: 'run-5',
      role: 'seller',
      type: 'text',
      version: 1,
      order_id: 'ORD-10487',
    },
    {
      id: 'm6',
      conversation_id: 'conv-ali',
      client_message_id: 'cm-6',
      text: 'Thank you!',
      ts: '2026-12-02T04:36:00Z',
      sequence: 3,
      run_id: 'run-6',
      role: 'customer',
      type: 'text',
      version: 1,
      order_id: 'ORD-10487',
    },
  ],
  'conv-hira': [
    {
      id: 'm7',
      conversation_id: 'conv-hira',
      client_message_id: 'cm-7',
      text: 'Chocolate box available hai?',
      ts: '2026-12-02T04:18:00Z',
      sequence: 1,
      run_id: 'run-7',
      role: 'customer',
      type: 'text',
      version: 1,
      order_id: 'ORD-10485',
    },
  ],
  'conv-bilal': [
    {
      id: 'm8',
      conversation_id: 'conv-bilal',
      client_message_id: 'cm-8',
      text: 'Can I collect at 5?',
      ts: '2026-12-02T03:47:00Z',
      sequence: 1,
      run_id: 'run-8',
      role: 'customer',
      type: 'text',
      version: 1,
      order_id: 'ORD-10484',
    },
  ],
};

export const PREVIEW_CLAIMS: Record<string, PaymentClaim> = {
  'ORD-10488': {
    id: 'claim-10488',
    order_id: 'ORD-10488',
    reference_digest: 'ref-hmac-9f4a...c201',
    amount_paisa: 1000000,
    ts: '2026-12-02T05:24:00Z',
    evidence_id: 'ev-sara-10488',
    evidence_sha256: 'sha256-synthetic-10488',
    sender_last4: '4821',
    advisory_hold: false,
    evidence_version: 2,
    status: 'UNVERIFIED',
    version: 2,
    sender_confidence_bps: 9200,
    sender_source: 'receipt_extraction',
  },
  'ORD-10487': {
    id: 'claim-10487',
    order_id: 'ORD-10487',
    reference_digest: 'ref-hmac-4b11...e891',
    amount_paisa: 450000,
    ts: '2026-12-02T04:28:00Z',
    evidence_id: 'ev-ali-10487',
    evidence_sha256: 'sha256-synthetic-10487',
    sender_last4: '7710',
    advisory_hold: false,
    evidence_version: 3,
    status: 'VERIFIED',
    version: 3,
    sender_confidence_bps: 9800,
    sender_source: 'merchant_statement',
  },
  'ORD-10486': {
    id: 'claim-10486',
    order_id: 'ORD-10486',
    reference_digest: 'ref-hmac-shared-7782',
    amount_paisa: 350000,
    ts: '2026-12-02T03:56:00Z',
    evidence_id: 'ev-ayesha-10486',
    evidence_sha256: 'sha256-synthetic-shared',
    sender_last4: '1904',
    advisory_hold: true,
    evidence_version: 2,
    status: 'CONFLICT',
    version: 2,
    sender_confidence_bps: 8100,
    sender_source: 'receipt_extraction',
  },
};

export const PREVIEW_FINDINGS: Record<string, ClaimFinding[]> = {
  'claim-10488': [
    {
      rule: 'R1_MERCHANT_RECORD_REQUIRED',
      severity: 'hold',
      message: 'No confirmed merchant statement or SMS row matches Rs 10,000 yet.',
    },
    {
      rule: 'R2_SCREENSHOT_NOT_PROOF',
      severity: 'info',
      message: 'Receipt uploaded (ev-sara-10488). Import or confirm a merchant record to verify.',
    },
  ],
  'claim-10487': [
    {
      rule: 'R3_EXACT_PAISA_MATCH',
      severity: 'verified',
      message: 'Matched confirmed merchant CSV row (Rs 4,500) with conserved allocation.',
    },
  ],
  'claim-10486': [
    {
      rule: 'R6_DUPLICATE_RECEIPT_HOLD',
      severity: 'conflict',
      message: 'Receipt fingerprint matches another active order. Both orders held for review.',
    },
  ],
};

export const PREVIEW_GRAPHS: Record<string, GraphView> = {
  'ORD-10488': {
    order_id: 'ORD-10488',
    reference_fingerprint: 'ref-hmac-9f4a...c201',
    nodes: [
      {
        id: 'n-ord-10488',
        kind: 'order',
        ref_id: 'ORD-10488',
        source: 'orders',
        ts: '2026-12-02T05:18:00Z',
        label: 'Order #ORD-10488 · Rs 10,000',
        data: { status: 'HELD', payment_status: 'UNVERIFIED' },
      },
      {
        id: 'n-ev-10488',
        kind: 'evidence',
        ref_id: 'ev-sara-10488',
        source: 'customer_upload',
        ts: '2026-12-02T05:24:00Z',
        label: 'Receipt image · sender ****4821',
        data: { status: 'ready' },
      },
    ],
    edges: [
      {
        id: 'e-1',
        order_id: 'ORD-10488',
        related_order_id: null,
        from_id: 'n-ev-10488',
        to_id: 'n-ord-10488',
        kind: 'SUBMITTED_FOR',
        basis: 'customer_claim',
        reference_digest: 'ref-hmac-9f4a...c201',
        source: 'claims',
        ts: '2026-12-02T05:24:00Z',
      },
    ],
    states: { merchant_match: 'missing', dispatch_guard: 'blocked' },
    explanations: [
      'A receipt screenshot was uploaded for Rs 10,000, but no confirmed merchant bank statement or SMS record matches it yet.',
    ],
    backfill_required: false,
  },
  'ORD-10487': {
    order_id: 'ORD-10487',
    reference_fingerprint: 'ref-hmac-4b11...e891',
    nodes: [
      {
        id: 'n-ord-10487',
        kind: 'order',
        ref_id: 'ORD-10487',
        source: 'orders',
        ts: '2026-12-02T04:30:00Z',
        label: 'Order #ORD-10487 · Rs 4,500',
        data: { status: 'READY_FOR_APPROVAL', payment_status: 'VERIFIED' },
      },
      {
        id: 'n-txn-10487',
        kind: 'merchant_txn',
        ref_id: 'stmt-row-884',
        source: 'confirmed_csv',
        ts: '2026-12-02T04:32:00Z',
        label: 'Merchant CSV record · Rs 4,500',
        data: { allocated: true },
      },
    ],
    edges: [
      {
        id: 'e-2',
        order_id: 'ORD-10487',
        related_order_id: null,
        from_id: 'n-txn-10487',
        to_id: 'n-ord-10487',
        kind: 'ALLOCATED_TO',
        basis: 'exact_paisa_and_reference',
        reference_digest: 'ref-hmac-4b11...e891',
        source: 'trust_engine',
        ts: '2026-12-02T04:32:00Z',
      },
    ],
    states: { merchant_match: 'verified', dispatch_guard: 'awaiting_human_approval' },
    explanations: [
      'Payment of Rs 4,500 is verified against confirmed merchant CSV record stmt-row-884. Human dispatch approval is still required before shipping.',
    ],
    backfill_required: false,
  },
};

export const PREVIEW_STATEMENTS: StatementImportView[] = [
  {
    id: 'stmt-sms-2026-12-02',
    source: 'Meezan SMS · Rs 10,000 (****4821)',
    status: 'pending_confirmation',
    row_count: 1,
    imported_rows: 1,
    duplicate_rows: 0,
    row_errors: [],
    version: 1,
  },
  {
    id: 'stmt-2026-12-02-am',
    source: 'Meezan Bank CSV (Synthetic)',
    status: 'confirmed',
    row_count: 14,
    imported_rows: 14,
    duplicate_rows: 0,
    row_errors: [],
    version: 2,
  },
];

export const PREVIEW_AUDIT: AuditView[] = [
  {
    id: 'aud-101',
    actor_id: 'trust-engine',
    action: 'payment.held_unverified',
    target_id: 'ORD-10488',
    created_at: '2026-12-02T05:24:12Z',
    sequence: 101,
    request_id: 'req-demo-101',
  },
  {
    id: 'aud-100',
    actor_id: 'trust-engine',
    action: 'payment.verified_allocated',
    target_id: 'ORD-10487',
    created_at: '2026-12-02T04:32:05Z',
    sequence: 100,
    request_id: 'req-demo-100',
  },
  {
    id: 'aud-099',
    actor_id: 'demo-owner',
    action: 'dispatch.human_approved',
    target_id: 'ORD-10485',
    created_at: '2026-12-02T03:40:00Z',
    sequence: 99,
    request_id: 'req-demo-099',
  },
  {
    id: 'aud-098',
    actor_id: 'demo-owner',
    action: 'shipment.simulated_dispatched',
    target_id: 'ORD-10484',
    created_at: '2026-12-01T15:05:00Z',
    sequence: 98,
    request_id: 'req-demo-098',
  },
];

export const PREVIEW_SETTINGS: BusinessSettings = {
  id: 'default',
  version: 2,
  language: 'en',
  match_window_seconds: 86400,
  max_discount_bps: 500,
  phash_distance: 8,
  restock_days: 7,
};

export const PREVIEW_RESERVATION_SETTINGS: ReservationSettingsView = {
  reservation_ttl_seconds: 21600,
  version: 1,
};

export const PREVIEW_COPILOT_SAMPLE: CopilotAnswer = {
  mode: 'deterministic_readonly',
  intent: 'payment_holds_summary',
  answer:
    '2 orders currently need payment review totaling Rs 13,500 (synthetic preview). ORD-10488 (Rs 10,000) has a pending Meezan SMS record ready to confirm, and ORD-10486 (Rs 3,500) is held due to a duplicate receipt fingerprint.',
  citations: ['orders:ORD-10488', 'orders:ORD-10486', 'statements:stmt-sms-2026-12-02'],
  numbers: {
    held_count: 2,
    held_value_paisa: 1350000,
  },
};
