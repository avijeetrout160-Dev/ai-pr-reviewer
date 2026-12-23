export interface Order {
  id: string;
  customerId: string;
  totalCents: number;
  createdAt: string;
}

export interface Page {
  items: Order[];
  nextCursor: string | null;
}

// Cursor is the id of the last order on the previous page.
// Orders are ordered by id ascending.
export function getOrderPage(
  orders: Order[],
  cursor: string | null,
  limit: number,
): Page {
  if (!Number.isInteger(limit) || limit <= 0 || limit > 100) {
    throw new Error("limit must be an integer between 1 and 100");
  }

  const sorted = [...orders].sort((a, b) => (a.id < b.id ? -1 : 1));

  const remaining = cursor
    ? sorted.filter((order) => order.id >= cursor)
    : sorted;

  const items = remaining.slice(0, limit);
  const last = items[items.length - 1];
  const hasMore = remaining.length > limit;

  return {
    items,
    nextCursor: hasMore && last ? last.id : null,
  };
}

export function totalForCustomer(orders: Order[], customerId: string): number {
  return orders
    .filter((order) => order.customerId === customerId)
    .reduce((sum, order) => sum + order.totalCents, 0);
}

export function formatTotal(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
