import { useQuery } from "@tanstack/react-query";
import { usePreviewStore } from "../preview/PreviewDataStore";
import { useSession } from "./sessionContext";

/** Bounded, tenant-scoped directories; API mode never substitutes preview people. */
export function useDisplayNames() {
  const { mode, sellerId, apiClient, isOffline } = useSession();
  const preview = usePreviewStore();
  const customers = useQuery({
    queryKey: ["seller", sellerId, "directory", "customers"],
    queryFn: () => apiClient.listCustomers({ limit: 100 }),
    enabled: mode === "api" && !isOffline,
    staleTime: 60_000,
  });
  const products = useQuery({
    queryKey: ["seller", sellerId, "directory", "products"],
    queryFn: () => apiClient.listProducts({ limit: 100 }),
    enabled: mode === "api" && !isOffline,
    staleTime: 60_000,
  });
  const customerNames: Record<string, string> =
    mode === "preview"
      ? preview.customerNames
      : Object.fromEntries((customers.data ?? []).map((c) => [c.id, c.name]));
  const productNames: Record<string, string> =
    mode === "preview"
      ? preview.productNames
      : Object.fromEntries(
          (products.data?.items ?? []).map((p) => [p.id, p.name]),
        );
  return { customerNames, productNames };
}
