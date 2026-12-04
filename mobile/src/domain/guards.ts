import { OrderView, PaymentStatus } from '../api/types';

/**
 * Client-side UI guard helpers mirroring SellerOS invariants INV-2 and INV-3.
 *
 * IMPORTANT: These guards only guide UI state and prevent accidental clicks.
 * Server-side authorization and dispatch guards remain strictly authoritative.
 */

export interface DispatchGuardResult {
  canApproveDispatch: boolean;
  canDispatch: boolean;
  canDeliver: boolean;
  reasonKey:
    | 'ok'
    | 'offline'
    | 'payment_unverified'
    | 'already_approved'
    | 'approval_required'
    | 'terminal_status';
}

export function isPaymentVerifiedOrNotRequired(order: OrderView): boolean {
  if (order.payment_mode === 'COD') {
    return order.payment_status === 'NOT_REQUIRED' || order.payment_status === 'VERIFIED';
  }
  return order.payment_status === 'VERIFIED';
}

export function evaluateDispatchGuard(
  order: OrderView,
  options: { isOffline: boolean }
): DispatchGuardResult {
  if (options.isOffline) {
    return {
      canApproveDispatch: false,
      canDispatch: false,
      canDeliver: false,
      reasonKey: 'offline',
    };
  }

  if (
    order.status === 'DELIVERED' ||
    order.status === 'CANCELLED' ||
    order.status === 'EXPIRED'
  ) {
    return {
      canApproveDispatch: false,
      canDispatch: false,
      canDeliver: false,
      reasonKey: 'terminal_status',
    };
  }

  if (order.status === 'DISPATCHED') {
    return {
      canApproveDispatch: false,
      canDispatch: false,
      canDeliver: true,
      reasonKey: 'ok',
    };
  }

  if (!isPaymentVerifiedOrNotRequired(order)) {
    return {
      canApproveDispatch: false,
      canDispatch: false,
      canDeliver: false,
      reasonKey: 'payment_unverified',
    };
  }

  if (order.status === 'APPROVED') {
    return {
      canApproveDispatch: false,
      canDispatch: true,
      canDeliver: false,
      reasonKey: 'already_approved',
    };
  }

  return {
    canApproveDispatch: true,
    canDispatch: false,
    canDeliver: false,
    reasonKey: 'ok',
  };
}

export function paymentStatusTone(
  status: PaymentStatus
): 'emerald' | 'amber' | 'red' | 'neutral' {
  switch (status) {
    case 'VERIFIED':
      return 'emerald';
    case 'CONFLICT':
    case 'REJECTED':
      return 'red';
    case 'AWAITING':
    case 'CLAIMED':
    case 'UNVERIFIED':
      return 'amber';
    case 'NOT_REQUIRED':
    default:
      return 'neutral';
  }
}

export function orderNeedsPaymentReview(order: OrderView): boolean {
  return (
    order.payment_status === 'CLAIMED' ||
    order.payment_status === 'UNVERIFIED' ||
    order.payment_status === 'CONFLICT' ||
    order.status === 'HELD'
  );
}
