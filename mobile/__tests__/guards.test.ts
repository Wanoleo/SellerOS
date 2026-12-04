import { OrderView } from '../src/api/types';
import { evaluateDispatchGuard, orderNeedsPaymentReview } from '../src/domain/guards';

function makeOrder(overrides: Partial<OrderView> = {}): OrderView {
  return {
    id: 'ORD-10488',
    customer_id: 'cust-sara',
    items: [{ product_id: 'prod-1', quantity: 2, unit_price_paisa: 500000 }],
    payment_mode: 'PREPAID',
    payment_status: 'UNVERIFIED',
    status: 'HELD',
    version: 3,
    evidence_version: 2,
    total_paisa: 1000000,
    ...overrides,
  };
}

describe('dispatch and payment guards (INV-2 / INV-3)', () => {
  it('blocks dispatch approval and dispatch when prepaid payment is UNVERIFIED', () => {
    const order = makeOrder({ payment_status: 'UNVERIFIED', status: 'HELD' });
    const guard = evaluateDispatchGuard(order, { isOffline: false });
    expect(guard.canApproveDispatch).toBe(false);
    expect(guard.canDispatch).toBe(false);
    expect(guard.reasonKey).toBe('payment_unverified');
    expect(orderNeedsPaymentReview(order)).toBe(true);
  });

  it('blocks dispatch approval when payment is CONFLICT', () => {
    const order = makeOrder({ payment_status: 'CONFLICT', status: 'HELD' });
    const guard = evaluateDispatchGuard(order, { isOffline: false });
    expect(guard.canApproveDispatch).toBe(false);
    expect(guard.canDispatch).toBe(false);
  });

  it('allows explicit human approval (but not immediate dispatch) once payment is VERIFIED', () => {
    const order = makeOrder({ payment_status: 'VERIFIED', status: 'READY_FOR_APPROVAL' });
    const guard = evaluateDispatchGuard(order, { isOffline: false });
    expect(guard.canApproveDispatch).toBe(true);
    expect(guard.canDispatch).toBe(false);
  });

  it('allows simulated dispatch only after status is APPROVED and payment is VERIFIED', () => {
    const order = makeOrder({ payment_status: 'VERIFIED', status: 'APPROVED' });
    const guard = evaluateDispatchGuard(order, { isOffline: false });
    expect(guard.canApproveDispatch).toBe(false);
    expect(guard.canDispatch).toBe(true);
  });

  it('disables all financial/dispatch actions while offline', () => {
    const verifiedOrder = makeOrder({ payment_status: 'VERIFIED', status: 'READY_FOR_APPROVAL' });
    const approvedOrder = makeOrder({ payment_status: 'VERIFIED', status: 'APPROVED' });
    expect(evaluateDispatchGuard(verifiedOrder, { isOffline: true }).canApproveDispatch).toBe(false);
    expect(evaluateDispatchGuard(approvedOrder, { isOffline: true }).canDispatch).toBe(false);
  });

  it('permits COD order approval when payment_status is NOT_REQUIRED', () => {
    const cod = makeOrder({
      payment_mode: 'COD',
      payment_status: 'NOT_REQUIRED',
      status: 'CONFIRMED',
    });
    expect(evaluateDispatchGuard(cod, { isOffline: false }).canApproveDispatch).toBe(true);
  });
});
