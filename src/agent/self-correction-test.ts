function calculateTotal(price: number, quantity: number): number {
  return price * quantity;
}

const total: number = calculateTotal(100, 2);
console.log(total);