import { act, render } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import {
  SessionContextValue,
  SessionProvider,
  createSellerQueryClient,
  useSession,
} from '../src/state/sessionContext';

jest.mock('../src/auth/firebaseAuth', () => ({
  getCurrentIdToken: jest.fn(async () => 'mock-token'),
  signInWithEmulatorOrFirebase: jest.fn(async () => ({ uid: 'demo-owner', idToken: 'mock-token' })),
  signOutFirebase: jest.fn(async () => undefined),
}));

jest.mock('../src/auth/secureStorage', () => ({
  saveSessionMeta: jest.fn(async () => undefined),
  loadSessionMeta: jest.fn(async () => null),
  clearSessionMeta: jest.fn(async () => undefined),
  clearSensitiveTempFiles: jest.fn(async () => undefined),
}));

describe('tenant isolation and sign-out cache purge', () => {
  it('clears all seller-scoped React Query cache entries on seller switch and sign-out', async () => {
    const queryClient = createSellerQueryClient();
    const handleRef: { current: SessionContextValue | null } = { current: null };

    function Capture() {
      const ctx = useSession();
      handleRef.current = ctx;
      return <Text>{ctx.sellerId}</Text>;
    }

    await render(
      <SessionProvider queryClient={queryClient}>
        <Capture />
      </SessionProvider>
    );

    expect(handleRef.current).not.toBeNull();

    // Seed seller A cached data
    queryClient.setQueryData(['seller', 'seller-a', 'orders'], [{ id: 'ORD-A1' }]);
    expect(queryClient.getQueryData(['seller', 'seller-a', 'orders'])).toBeDefined();

    // Switch to seller B -> seller A cache must be purged
    await act(async () => {
      await handleRef.current?.switchSeller('seller-b');
    });
    expect(queryClient.getQueryData(['seller', 'seller-a', 'orders'])).toBeUndefined();
    expect(handleRef.current?.sellerId).toBe('seller-b');

    // Seed seller B cached data and sign out -> must purge cache and sign out
    queryClient.setQueryData(['seller', 'seller-b', 'orders'], [{ id: 'ORD-B1' }]);
    await act(async () => {
      await handleRef.current?.signOut();
    });
    expect(queryClient.getQueryData(['seller', 'seller-b', 'orders'])).toBeUndefined();
    expect(handleRef.current?.authStatus).toBe('signed_out');
  });
});
