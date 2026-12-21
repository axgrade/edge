// Prices and their display, shared by server pages and browser components without loading the catalog.
export interface Price {
  amount: number;
  currency: string;
}

export function formatPrice({ amount, currency }: Price): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency }).format(
    amount,
  );
}
