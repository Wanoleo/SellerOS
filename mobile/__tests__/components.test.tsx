import { fireEvent, render } from '@testing-library/react-native';
import React from 'react';
import { OrderView } from '../src/api/types';
import { ApprovalSheet } from '../src/components/ApprovalSheet';
import { OrderTrustStepper } from '../src/components/OrderTrustStepper';
import { OverviewCharts } from '../src/components/OverviewCharts';
import { ErrorCard } from '../src/components/StateViews';
import { StatusPill } from '../src/components/StatusPill';
import { I18nProvider } from '../src/i18n/context';

const sampleOrder: OrderView = {
  id: 'ORD-10487',
  customer_id: 'cust-ali',
  items: [{ product_id: 'prod-vanilla-cake', quantity: 1, unit_price_paisa: 450000 }],
  payment_mode: 'PREPAID',
  payment_status: 'VERIFIED',
  status: 'READY_FOR_APPROVAL',
  version: 4,
  evidence_version: 3,
  total_paisa: 450000,
};

const heldOrder: OrderView = {
  ...sampleOrder,
  id: 'ORD-10488',
  payment_status: 'UNVERIFIED',
  status: 'HELD',
};

describe('UI components, Trust Stepper, and Urdu RTL support', () => {
  it('renders StatusPill with text label', async () => {
    const { getByText } = await render(<StatusPill label="Verified" tone="emerald" />);
    expect(getByText('Verified')).toBeTruthy();
  });

  it('renders OverviewCharts from real order counts and switches to PKR Value view', async () => {
    const onSelectFilter = jest.fn();
    const { getByText } = await render(
      <I18nProvider initialLocale="en">
        <OverviewCharts
          orders={[sampleOrder, heldOrder]}
          onSelectFilter={onSelectFilter}
        />
      </I18nProvider>
    );
    expect(getByText('Live Flow')).toBeTruthy();
    await fireEvent.press(getByText('Held for match'));
    expect(onSelectFilter).toHaveBeenCalledWith('held');

    await fireEvent.press(getByText('PKR Value'));
    expect(getByText(/ORD-10488.*UNVERIFIED/)).toBeTruthy();
  });

  it('renders OrderTrustStepper separating payment match from human approval', async () => {
    const verifiedRender = await render(
      <I18nProvider initialLocale="en">
        <OrderTrustStepper order={sampleOrder} />
      </I18nProvider>
    );
    expect(verifiedRender.getByText('Confirmed')).toBeTruthy();
    expect(verifiedRender.getByText('Matched')).toBeTruthy();
    expect(verifiedRender.getByText('Approved')).toBeTruthy();
    expect(verifiedRender.getByText('Dispatched')).toBeTruthy();

    const heldRender = await render(
      <I18nProvider initialLocale="en">
        <OrderTrustStepper order={heldOrder} />
      </I18nProvider>
    );
    expect(heldRender.getByText('Needs match')).toBeTruthy();
  });

  it('renders ErrorCard with request ID and triggers retry callback', async () => {
    const onRetry = jest.fn();
    const { getByText } = await render(
      <I18nProvider initialLocale="en">
        <ErrorCard message="Server timeout" requestId="req-991" onRetry={onRetry} />
      </I18nProvider>
    );
    expect(getByText('Server timeout')).toBeTruthy();
    expect(getByText(/req-991/)).toBeTruthy();
    await fireEvent.press(getByText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders ApprovalSheet in English and Urdu RTL and confirms explicit human action', async () => {
    const onConfirm = jest.fn();
    const onCancel = jest.fn();

    const { getByText } = await render(
      <I18nProvider initialLocale="en">
        <ApprovalSheet
          visible
          kind="approve_dispatch"
          order={sampleOrder}
          submitting={false}
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </I18nProvider>
    );

    expect(getByText('Confirm dispatch approval')).toBeTruthy();
    await fireEvent.press(getByText('Record human approval'));
    expect(onConfirm).toHaveBeenCalledTimes(1);

    const urRender = await render(
      <I18nProvider initialLocale="ur">
        <ApprovalSheet
          visible
          kind="approve_dispatch"
          order={sampleOrder}
          submitting={false}
          onCancel={onCancel}
          onConfirm={onConfirm}
        />
      </I18nProvider>
    );
    expect(urRender.getByText('ڈسپیچ منظوری کی تصدیق')).toBeTruthy();
  });
});
