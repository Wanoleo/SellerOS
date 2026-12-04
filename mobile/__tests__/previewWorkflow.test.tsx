import { act, render } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import { PreviewStoreProvider, usePreviewStore } from '../src/preview/PreviewDataStore';

describe('end-to-end commerce & Trust Layer preview workflows', () => {
  it('executes New Order -> Receipt Hold -> Merchant Confirm -> Verify -> Human Approve -> Dispatch', async () => {
    const storeRef: { current: ReturnType<typeof usePreviewStore> | null } = { current: null };

    function Harness() {
      const ctx = usePreviewStore();
      storeRef.current = ctx;
      return <Text>{ctx.orders.length}</Text>;
    }

    await render(
      <PreviewStoreProvider>
        <Harness />
      </PreviewStoreProvider>
    );

    expect(storeRef.current).not.toBeNull();

    // 1. Create a new prepaid order
    let createdId = '';
    await act(async () => {
      const created = storeRef.current!.createOrderPreview({
        customer_id: 'cust-sara',
        items: [{ product_id: 'prod-choc-box', quantity: 1 }],
        payment_mode: 'PREPAID',
        confirmed: true,
      });
      createdId = created.id;
    });

    const afterCreate = storeRef.current!.orders.find((o) => o.id === createdId);
    expect(afterCreate?.total_paisa).toBe(500000);
    expect(afterCreate?.payment_status).toBe('AWAITING');

    // 2. Upload receipt claim -> order becomes HELD / UNVERIFIED (INV-2: screenshot never verifies)
    await act(async () => {
      storeRef.current!.attachReceiptPreview({
        orderId: createdId,
        reference: 'TXN-5000-TEST',
        amountPaisa: 500000,
        senderLast4: '4821',
      });
    });

    const afterClaim = storeRef.current!.orders.find((o) => o.id === createdId);
    expect(afterClaim?.payment_status).toBe('UNVERIFIED');
    expect(afterClaim?.status).toBe('HELD');

    // 3. Stage & confirm merchant SMS record -> reconciles held claims to VERIFIED
    let smsStmtId = '';
    await act(async () => {
      const stmt = storeRef.current!.createSmsProposalPreview({
        source: 'meezan_sms',
        reference: 'TXN-5000-TEST',
        amountPaisa: 500000,
        senderLast4: '4821',
      });
      smsStmtId = stmt.id;
    });

    await act(async () => {
      storeRef.current!.confirmStatementPreview(smsStmtId);
    });

    const afterVerify = storeRef.current!.orders.find((o) => o.id === createdId);
    expect(afterVerify?.payment_status).toBe('VERIFIED');
    expect(afterVerify?.status).toBe('READY_FOR_APPROVAL');

    // 4. Record explicit human dispatch approval -> APPROVED (not yet shipped)
    await act(async () => {
      storeRef.current!.approveDispatchPreview(createdId);
    });
    expect(storeRef.current!.orders.find((o) => o.id === createdId)?.status).toBe('APPROVED');

    // 5. Simulated dispatch -> DISPATCHED and fulfilled revenue updates
    const revBefore = storeRef.current!.metrics.fulfilled_revenue_paisa;
    await act(async () => {
      storeRef.current!.dispatchOrderPreview(createdId);
    });
    expect(storeRef.current!.orders.find((o) => o.id === createdId)?.status).toBe('DISPATCHED');
    expect(storeRef.current!.metrics.fulfilled_revenue_paisa).toBe(revBefore + 500000);
  });
});
