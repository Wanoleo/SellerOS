import type { CustomerView, ProductPage } from "./contracts";
import { useResource } from "./resource";
const emptyCustomers: CustomerView[] = [];
const emptyProducts: ProductPage = { items: [], next_cursor: null };
export function useDirectory() {
  const customers = useResource<CustomerView[]>(
    "/customers?limit=100",
    emptyCustomers,
  );
  const products = useResource<ProductPage>(
    "/products?limit=100",
    emptyProducts,
  );
  return {
    customers: Object.fromEntries(
      (customers.data ?? []).map((c) => [c.id, c.name]),
    ),
    products: Object.fromEntries(
      (products.data?.items ?? []).map((p) => [p.id, p.name]),
    ),
  };
}
