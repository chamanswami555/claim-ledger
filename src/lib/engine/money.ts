/** Money is kept in integer paise inside the engine, so sums never drift. */

export function toPaise(rupees: number): number {
  return Math.round(rupees * 100);
}

const inrWhole = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 });
const inrExact = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** "₹1,23,456" or "₹1,23,456.50" when there are paise. */
export function formatINR(paise: number): string {
  return paise % 100 === 0 ? inrWhole.format(paise / 100) : inrExact.format(paise / 100);
}

/** Round half away from zero, on integers. */
export function scale(paise: number, ratio: number): number {
  return Math.round(paise * ratio);
}
