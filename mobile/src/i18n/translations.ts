export type Locale = 'en' | 'ur';

export interface TranslationDict {
  appName: string;
  demoPreviewBadge: string;
  simulatedBanner: string;
  courierSimulatedNote: string;
  offlineBanner: string;
  staleBanner: string;
  retry: string;
  refresh: string;
  cancel: string;
  confirm: string;
  close: string;
  loading: string;
  lastUpdated: string;
  requestIdLabel: string;

  // Tabs
  tabToday: string;
  tabInbox: string;
  tabOrders: string;
  tabMore: string;

  // Today
  goodMorning: string;
  todaySubtitle: string;
  metricNewOrders: string;
  metricPaymentReviews: string;
  metricReadyToPack: string;
  metricFulfilledSales: string;
  focusForToday: string;
  actionReviewPayments: string;
  actionPackOrders: string;
  actionReplyCustomers: string;
  recentOrders: string;
  noRecentOrders: string;

  // Inbox
  inboxTitle: string;
  searchConversations: string;
  filterAll: string;
  filterUnread: string;
  filterNeedsReview: string;
  noConversations: string;
  simulatedChannelTag: string;
  chatPlaceholder: string;
  send: string;
  viewOrder: string;
  voiceUnavailableTitle: string;
  voiceUnavailableBody: string;
  uploadReceipt: string;

  // Orders
  ordersTitle: string;
  searchOrders: string;
  filterHeld: string;
  filterReady: string;
  filterDispatched: string;
  noOrders: string;
  loadMore: string;

  // Order Detail & Trust Layer
  orderHeader: string;
  customerLabel: string;
  paymentEvidenceTitle: string;
  merchantMatchRequiredTitle: string;
  merchantMatchRequiredBody: string;
  verifiedAgainstRecordsTitle: string;
  verifiedAgainstRecordsBody: string;
  conflictDetectedTitle: string;
  conflictDetectedBody: string;
  receiptUploaded: string;
  viewReceipt: string;
  noReceiptYet: string;
  nextSafeAction: string;
  importOrConfirmHint: string;
  reviewMerchantRecords: string;
  reviewPaymentDetails: string;
  approveDispatch: string;
  dispatchPaymentRequired: string;
  dispatchOrder: string;
  markDelivered: string;
  versionLabel: string;
  evidenceVersionLabel: string;
  timelineTitle: string;
  itemsTitle: string;
  totalLabel: string;
  shipmentTitle: string;
  conflictRefreshBanner: string;

  // Payment Review
  paymentReviewTitle: string;
  evidenceFindingsTitle: string;
  relationshipListTitle: string;
  noFindingsYet: string;
  reinvestigateClaim: string;
  ownerOverrideTitle: string;
  ownerOverrideHint: string;
  overrideReasonPlaceholder: string;
  submitOverride: string;

  // Approval Sheet
  approvalSheetTitle: string;
  approvalConsequenceTitle: string;
  approvalConsequenceBody: string;
  approvalEvidenceSummary: string;
  approvalConfirmCta: string;
  dispatchSheetTitle: string;
  dispatchConsequenceBody: string;
  dispatchConfirmCta: string;

  // Payment & Order Statuses
  paymentVerified: string;
  paymentNeedsReview: string;
  paymentConflict: string;
  paymentAwaiting: string;
  paymentNotRequired: string;
  paymentRejected: string;
  dispatchOnHold: string;
  dispatchReadyForApproval: string;
  dispatchApproved: string;
  dispatchDispatched: string;
  dispatchDelivered: string;
  dispatchCancelled: string;

  // More & Modules
  moreTitle: string;
  moreInventory: string;
  moreInventorySub: string;
  moreMerchantRecords: string;
  moreMerchantRecordsSub: string;
  moreActivity: string;
  moreActivitySub: string;
  moreCopilot: string;
  moreCopilotSub: string;
  moreSettings: string;
  moreSettingsSub: string;
  languageToggleLabel: string;
  modeSwitchLabel: string;
  signOut: string;
  signInTitle: string;
  signInSubtitle: string;
  emailLabel: string;
  passwordLabel: string;
  sellerIdLabel: string;
  signInCta: string;
  continuePreviewCta: string;
  sessionExpiredTitle: string;
  sessionExpiredBody: string;
  forbiddenTitle: string;
  forbiddenBody: string;
}

export const en: TranslationDict = {
  appName: 'SellerOS',
  demoPreviewBadge: 'Demo preview',
  simulatedBanner: 'Simulated channel & courier · Synthetic preview data',
  courierSimulatedNote: 'Courier actions are simulated',
  offlineBanner: 'Offline · Approvals and financial actions are disabled until reconnected',
  staleBanner: 'Showing cached data · Pull to refresh for latest server state',
  retry: 'Retry',
  refresh: 'Refresh',
  cancel: 'Cancel',
  confirm: 'Confirm',
  close: 'Close',
  loading: 'Loading…',
  lastUpdated: 'Last updated',
  requestIdLabel: 'Request ID',

  tabToday: 'Overview',
  tabInbox: 'Inbox',
  tabOrders: 'Orders',
  tabMore: 'Profile',

  goodMorning: 'Good morning',
  todaySubtitle: "Here's what needs your attention.",
  metricNewOrders: 'Active orders',
  metricPaymentReviews: 'Payment reviews',
  metricReadyToPack: 'Ready to pack',
  metricFulfilledSales: 'Fulfilled sales',
  focusForToday: 'Focus for today',
  actionReviewPayments: 'Review payments',
  actionPackOrders: 'Pack approved orders',
  actionReplyCustomers: 'Reply to customers',
  recentOrders: 'Recent orders',
  noRecentOrders: 'No recent orders yet.',

  inboxTitle: 'Inbox',
  searchConversations: 'Search conversations',
  filterAll: 'All',
  filterUnread: 'Active',
  filterNeedsReview: 'Needs review',
  noConversations: 'No conversations match your filter.',
  simulatedChannelTag: 'Simulated channel',
  chatPlaceholder: 'Write a reply (English / Roman Urdu)…',
  send: 'Send',
  viewOrder: 'View order',
  voiceUnavailableTitle: 'Voice upload unavailable on this build',
  voiceUnavailableBody:
    'Voice intake requires mono 16-bit 16 kHz PCM WAV (<=30s, <=1 MiB). Native PCM WAV conversion is not enabled in this local build.',
  uploadReceipt: 'Upload receipt',

  ordersTitle: 'Orders',
  searchOrders: 'Search orders or customers',
  filterHeld: 'Needs review',
  filterReady: 'Ready to pack',
  filterDispatched: 'Dispatched',
  noOrders: 'No orders match this filter.',
  loadMore: 'Load more',

  orderHeader: 'Order',
  customerLabel: 'Customer',
  paymentEvidenceTitle: 'Payment evidence',
  merchantMatchRequiredTitle: 'Merchant match required',
  merchantMatchRequiredBody: 'A receipt alone cannot verify payment.',
  verifiedAgainstRecordsTitle: 'Verified against merchant records',
  verifiedAgainstRecordsBody: 'Matched to a confirmed merchant record with committed allocation.',
  conflictDetectedTitle: 'Conflict detected — order held',
  conflictDetectedBody: 'Shared or conflicting payment evidence requires human review before dispatch.',
  receiptUploaded: 'Receipt uploaded',
  viewReceipt: 'View receipt',
  noReceiptYet: 'No receipt uploaded yet',
  nextSafeAction: 'Next safe action',
  importOrConfirmHint: 'Import or confirm a merchant record to continue.',
  reviewMerchantRecords: 'Review merchant records',
  reviewPaymentDetails: 'Review payment evidence',
  approveDispatch: 'Approve dispatch',
  dispatchPaymentRequired: 'Payment verification required',
  dispatchOrder: 'Dispatch order (simulated)',
  markDelivered: 'Mark delivered (simulated)',
  versionLabel: 'Order version',
  evidenceVersionLabel: 'Evidence version',
  timelineTitle: 'Timeline & audit',
  itemsTitle: 'Order items',
  totalLabel: 'Order total',
  shipmentTitle: 'Shipment (Simulated)',
  conflictRefreshBanner: 'Order changed on the server (409). State was refreshed — review before acting again.',

  paymentReviewTitle: 'Payment review',
  evidenceFindingsTitle: 'Deterministic findings',
  relationshipListTitle: 'Evidence relationships',
  noFindingsYet: 'No findings recorded yet.',
  reinvestigateClaim: 'Re-investigate against records',
  ownerOverrideTitle: 'Owner payment reconsideration',
  ownerOverrideHint: 'Owner-only action. Requires an explicit reason and writes an immutable audit entry.',
  overrideReasonPlaceholder: 'Explain why payment is being reconsidered…',
  submitOverride: 'Submit reconsideration',

  approvalSheetTitle: 'Confirm dispatch approval',
  approvalConsequenceTitle: 'What happens next',
  approvalConsequenceBody:
    'Records your human approval against this exact order and evidence version. Goods are not dispatched until you confirm shipment.',
  approvalEvidenceSummary: 'Verified against merchant records',
  approvalConfirmCta: 'Record human approval',
  dispatchSheetTitle: 'Confirm simulated dispatch',
  dispatchConsequenceBody:
    'Creates a simulated courier shipment record. No real courier API is called in this build.',
  dispatchConfirmCta: 'Dispatch (Simulated)',

  paymentVerified: 'Payment verified',
  paymentNeedsReview: 'Needs merchant match',
  paymentConflict: 'Payment conflict',
  paymentAwaiting: 'Awaiting payment',
  paymentNotRequired: 'COD',
  paymentRejected: 'Rejected',
  dispatchOnHold: 'On hold',
  dispatchReadyForApproval: 'Awaiting seller approval',
  dispatchApproved: 'Approved for dispatch',
  dispatchDispatched: 'Dispatched',
  dispatchDelivered: 'Delivered',
  dispatchCancelled: 'Cancelled',

  moreTitle: 'Profile',
  moreInventory: 'Inventory',
  moreInventorySub: 'Catalog stock, reservations & low-stock alerts',
  moreMerchantRecords: 'Merchant records',
  moreMerchantRecordsSub: 'Import CSV statements & confirm SMS proposals',
  moreActivity: 'Activity & audit',
  moreActivitySub: 'Append-only timeline of human & agent actions',
  moreCopilot: 'SellerOS Copilot',
  moreCopilotSub: 'Read-only deterministic business Q&A with citations',
  moreSettings: 'Business settings',
  moreSettingsSub: 'Owner-only match window, discounts & reservation TTL',
  languageToggleLabel: 'Language / زبان',
  modeSwitchLabel: 'Data source',
  signOut: 'Sign out',
  signInTitle: 'Sign in to SellerOS',
  signInSubtitle: 'Connect to your local SellerOS backend and Firebase Auth emulator, or explore the labeled preview.',
  emailLabel: 'Email',
  passwordLabel: 'Password',
  sellerIdLabel: 'Seller ID',
  signInCta: 'Sign in',
  continuePreviewCta: 'Open labeled demo preview',
  sessionExpiredTitle: 'Session expired',
  sessionExpiredBody: 'Your authentication token expired or was revoked. Please sign in again.',
  forbiddenTitle: 'Permission required',
  forbiddenBody: 'Your account does not have permission for this action on the selected seller.',
};

export const ur: TranslationDict = {
  appName: 'SellerOS',
  demoPreviewBadge: 'ڈیمو جھلک',
  simulatedBanner: 'نقلی چینل اور کوریئر · فرضی ڈیمو ڈیٹا',
  courierSimulatedNote: 'کوریئر کارروائیاں نقلی (سمولیٹڈ) ہیں',
  offlineBanner: 'آف لائن · رابطہ بحال ہونے تک مالی اور ڈسپیچ منظوری بند ہے',
  staleBanner: 'محفوظ شدہ ڈیٹا دکھایا جا رہا ہے · تازہ حالت کے لیے ریفریش کریں',
  retry: 'دوبارہ کوشش کریں',
  refresh: 'تازہ کریں',
  cancel: 'منسوخ کریں',
  confirm: 'تصدیق کریں',
  close: 'بند کریں',
  loading: 'لوڈ ہو رہا ہے…',
  lastUpdated: 'آخری اپ ڈیٹ',
  requestIdLabel: 'درخواست آئی ڈی',

  tabToday: 'جائزہ',
  tabInbox: 'ان باکس',
  tabOrders: 'آرڈرز',
  tabMore: 'پروفائل',

  goodMorning: 'خوش آمدید',
  todaySubtitle: 'آج آپ کی توجہ کے منتظر کام۔',
  metricNewOrders: 'فعال آرڈرز',
  metricPaymentReviews: 'ادائیگی کا جائزہ',
  metricReadyToPack: 'پیکنگ کے لیے تیار',
  metricFulfilledSales: 'مکمل فروخت',
  focusForToday: 'آج کی ترجیحات',
  actionReviewPayments: 'ادائیگیوں کا جائزہ لیں',
  actionPackOrders: 'منظور شدہ آرڈرز پیک کریں',
  actionReplyCustomers: 'گاہکوں کو جواب دیں',
  recentOrders: 'حالیہ آرڈرز',
  noRecentOrders: 'ابھی کوئی حالیہ آرڈر نہیں۔',

  inboxTitle: 'ان باکس',
  searchConversations: 'گفتگو تلاش کریں',
  filterAll: 'سب',
  filterUnread: 'فعال',
  filterNeedsReview: 'جائزہ درکار',
  noConversations: 'کوئی گفتگو نہیں ملی۔',
  simulatedChannelTag: 'نقلی چینل',
  chatPlaceholder: 'جواب لکھیں (اردو / رومن اردو)…',
  send: 'بھیجیں',
  viewOrder: 'آرڈر دیکھیں',
  voiceUnavailableTitle: 'اس بلڈ میں وائس اپ لوڈ دستیاب نہیں',
  voiceUnavailableBody:
    'وائس ان پٹ کے لیے 16-bit 16 kHz mono PCM WAV درکار ہے (زیادہ سے زیادہ 30 سیکنڈ، 1 MiB)۔',
  uploadReceipt: 'رسید اپ لوڈ کریں',

  ordersTitle: 'آرڈرز',
  searchOrders: 'آرڈر یا گاہک تلاش کریں',
  filterHeld: 'جائزہ درکار',
  filterReady: 'پیکنگ کے لیے تیار',
  filterDispatched: 'روانہ شدہ',
  noOrders: 'اس فلٹر میں کوئی آرڈر نہیں۔',
  loadMore: 'مزید لوڈ کریں',

  orderHeader: 'آرڈر',
  customerLabel: 'گاہک',
  paymentEvidenceTitle: 'ادائیگی کے شواہد',
  merchantMatchRequiredTitle: 'مرچنٹ ریکارڈ سے مطابقت درکار ہے',
  merchantMatchRequiredBody: 'صرف رسید ادائیگی کی تصدیق نہیں کر سکتی۔',
  verifiedAgainstRecordsTitle: 'مرچنٹ ریکارڈ سے تصدیق شدہ',
  verifiedAgainstRecordsBody: 'تصدیق شدہ مرچنٹ ریکارڈ اور مختص رقم سے مطابقت مکمل ہے۔',
  conflictDetectedTitle: 'تضاد پایا گیا — آرڈر روک دیا گیا',
  conflictDetectedBody: 'مشترکہ یا متضاد رسید کے لیے ڈسپیچ سے پہلے انسانی جائزہ ضروری ہے۔',
  receiptUploaded: 'رسید اپ لوڈ ہو چکی ہے',
  viewReceipt: 'رسید دیکھیں',
  noReceiptYet: 'ابھی کوئی رسید اپ لوڈ نہیں ہوئی',
  nextSafeAction: 'اگلا محفوظ قدم',
  importOrConfirmHint: 'جاری رکھنے کے لیے مرچنٹ ریکارڈ امپورٹ یا تصدیق کریں۔',
  reviewMerchantRecords: 'مرچنٹ ریکارڈز کا جائزہ لیں',
  reviewPaymentDetails: 'ادائیگی کے شواہد دیکھیں',
  approveDispatch: 'ڈسپیچ کی منظوری دیں',
  dispatchPaymentRequired: 'ادائیگی کی تصدیق درکار ہے',
  dispatchOrder: 'آرڈر روانہ کریں (نقلی)',
  markDelivered: 'ڈیلیور شدہ نشان زد کریں (نقلی)',
  versionLabel: 'آرڈر ورژن',
  evidenceVersionLabel: 'شواہد ورژن',
  timelineTitle: 'ٹائم لائن اور آڈٹ',
  itemsTitle: 'آرڈر آئٹمز',
  totalLabel: 'کل رقم',
  shipmentTitle: 'شپمنٹ (نقلی)',
  conflictRefreshBanner: 'سرور پر آرڈر تبدیل ہو چکا ہے (409)۔ تازہ حالت لوڈ کر دی گئی ہے، دوبارہ جائزہ لیں۔',

  paymentReviewTitle: 'ادائیگی کا جائزہ',
  evidenceFindingsTitle: 'تفتیشی نتائج',
  relationshipListTitle: 'شواہد کے روابط',
  noFindingsYet: 'ابھی کوئی نتائج درج نہیں۔',
  reinvestigateClaim: 'ریکارڈز سے دوبارہ جانچ کریں',
  ownerOverrideTitle: 'مالک کی جانب سے نظرثانی',
  ownerOverrideHint: 'صرف مالک کے لیے۔ واضح وجہ درکار ہے اور آڈٹ لاگ میں درج ہوگی۔',
  overrideReasonPlaceholder: 'ادائیگی پر نظرثانی کی وجہ لکھیں…',
  submitOverride: 'نظرثانی جمع کروائیں',

  approvalSheetTitle: 'ڈسپیچ منظوری کی تصدیق',
  approvalConsequenceTitle: 'اگلا مرحلہ',
  approvalConsequenceBody:
    'یہ عمل اس آرڈر اور شواہد کے ورژن پر آپ کی انسانی منظوری درج کرتا ہے۔ شپمنٹ الگ سے تصدیق ہوگی۔',
  approvalEvidenceSummary: 'مرچنٹ ریکارڈ سے تصدیق شدہ',
  approvalConfirmCta: 'انسانی منظوری درج کریں',
  dispatchSheetTitle: 'نقلی ڈسپیچ کی تصدیق',
  dispatchConsequenceBody: 'ایک نقلی کوریئر شپمنٹ ریکارڈ بنے گا۔ کوئی حقیقی کوریئر API کال نہیں ہوگی۔',
  dispatchConfirmCta: 'روانہ کریں (نقلی)',

  paymentVerified: 'ادائیگی تصدیق شدہ',
  paymentNeedsReview: 'مرچنٹ ریکارڈ درکار',
  paymentConflict: 'ادائیگی میں تضاد',
  paymentAwaiting: 'ادائیگی کا انتظار',
  paymentNotRequired: 'کیش آن ڈیلیوری',
  paymentRejected: 'مسترد',
  dispatchOnHold: 'رکا ہوا',
  dispatchReadyForApproval: 'سیلر منظوری کا انتظار',
  dispatchApproved: 'ڈسپیچ کے لیے منظور',
  dispatchDispatched: 'روانہ شدہ',
  dispatchDelivered: 'ڈیلیور شدہ',
  dispatchCancelled: 'منسوخ',

  moreTitle: 'پروفائل',
  moreInventory: 'انوینٹری',
  moreInventorySub: 'اسٹاک، ریزرویشنز اور کم اسٹاک الرٹس',
  moreMerchantRecords: 'مرچنٹ ریکارڈز',
  moreMerchantRecordsSub: 'CSV اسٹیٹمنٹ امپورٹ اور SMS تصدیق',
  moreActivity: 'سرگرمی اور آڈٹ',
  moreActivitySub: 'انسانی اور ایجنٹ کارروائیوں کا مستقل ریکارڈ',
  moreCopilot: 'SellerOS کوپائلٹ',
  moreCopilotSub: 'حوالہ جات کے ساتھ صرف پڑھنے والا کاروباری معاون',
  moreSettings: 'کاروباری ترتیبات',
  moreSettingsSub: 'صرف مالک: میچ ونڈو، ڈسکاؤنٹ اور ریزرویشن وقت',
  languageToggleLabel: 'زبان / Language',
  modeSwitchLabel: 'ڈیٹا سورس',
  signOut: 'سائن آؤٹ',
  signInTitle: 'SellerOS میں سائن ان کریں',
  signInSubtitle: 'مقامی SellerOS بیک اینڈ اور Firebase ایمولیٹر سے جڑیں، یا ڈیمو جھلک دیکھیں۔',
  emailLabel: 'ای میل',
  passwordLabel: 'پاس ورڈ',
  sellerIdLabel: 'سیلر آئی ڈی',
  signInCta: 'سائن ان کریں',
  continuePreviewCta: 'ڈیمو جھلک کھولیں',
  sessionExpiredTitle: 'سیشن ختم ہو گیا',
  sessionExpiredBody: 'آپ کا ٹوکن ختم یا منسوخ ہو چکا ہے۔ براہ کرم دوبارہ سائن ان کریں۔',
  forbiddenTitle: 'اجازت درکار ہے',
  forbiddenBody: 'آپ کے اکاؤنٹ کو منتخب سیلر پر اس کارروائی کی اجازت نہیں ہے۔',
};

export const translations: Record<Locale, TranslationDict> = { en, ur };
