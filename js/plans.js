// js/plans.js
// Single source of truth for pricing. Change prices here only.
// All amounts are in Pakistani Rupees (PKR).

export const BILLING_CYCLES = [
  { id: 'weekly', label: 'Weekly', short: 'wk', period: '/week', note: 'Billed every week' },
  { id: 'monthly', label: 'Monthly', short: 'mo', period: '/month', note: 'Billed every month' },
  { id: 'yearly', label: 'Yearly', short: 'yr', period: '/year', note: 'Billed once a year' },
  { id: 'lifetime', label: 'Lifetime', short: 'once', period: '', note: 'One-time payment, access forever' }
];

export const PLANS = [
  {
    id: 'starter',
    name: 'Starter',
    tagline: 'For trying daily food tracking.',
    popular: false,
    prices: { weekly: 49, monthly: 149, yearly: 1199, lifetime: 2499 },
    features: [
      '30 AI food scans per month',
      'Food diary and daily totals',
      'Calories and macro breakdown',
      '30-day scan history'
    ]
  },
  {
    id: 'plus',
    name: 'Plus',
    tagline: 'For everyday tracking and meal planning.',
    popular: true,
    prices: { weekly: 79, monthly: 299, yearly: 2399, lifetime: 4999 },
    features: [
      'Unlimited AI food scans',
      'Full nutrient breakdown',
      'Multi-item meal scans',
      'Unlimited diary and history',
      'CSV export of your data'
    ]
  },
  {
    id: 'pro',
    name: 'Pro',
    tagline: 'For families and power users.',
    popular: false,
    prices: { weekly: 129, monthly: 499, yearly: 3999, lifetime: 7999 },
    features: [
      'Everything in Plus',
      'Up to 4 family profiles',
      'Weekly nutrition insights',
      'Priority support',
      'Early access to new features'
    ]
  }
];

export function getPlan(id) {
  return PLANS.find(p => p.id === id) || null;
}

export function getCycle(id) {
  return BILLING_CYCLES.find(c => c.id === id) || BILLING_CYCLES[1];
}

export function formatPKR(amount) {
  const n = Number(amount) || 0;
  return `Rs ${n.toLocaleString('en-PK')}`;
}

export const WALLET_DISCOUNT_PCT = 20;

export function priceFor(plan, cycleId) {
  return Number(plan?.prices?.[cycleId]) || 0;
}

export function walletPriceFor(plan, cycleId) {
  const price = priceFor(plan, cycleId);
  return price > 0 ? Math.round(price * (1 - WALLET_DISCOUNT_PCT / 100)) : 0;
}

export function walletSavingsFor(plan, cycleId) {
  return Math.max(0, priceFor(plan, cycleId) - walletPriceFor(plan, cycleId));
}

export function monthlyEquivalent(plan, cycleId) {
  const price = priceFor(plan, cycleId);
  if (cycleId === 'weekly') return Math.round((price * 52) / 12);
  if (cycleId === 'yearly') return Math.round(price / 12);
  return price;
}

export function savingsPct(plan, cycleId) {
  if (cycleId === 'yearly') {
    const monthTotal = priceFor(plan, 'monthly') * 12;
    const yearly = priceFor(plan, 'yearly');
    if (monthTotal > 0 && yearly > 0 && yearly < monthTotal) {
      return Math.round(((monthTotal - yearly) / monthTotal) * 100);
    }
  }
  if (cycleId === 'weekly') {
    const monthTotal = priceFor(plan, 'monthly');
    const weeklyMonth = monthlyEquivalent(plan, 'weekly');
    if (monthTotal > 0 && weeklyMonth > monthTotal) {
      return -Math.round(((weeklyMonth - monthTotal) / monthTotal) * 100);
    }
  }
  return 0;
}

export function priceNote(plan, cycleId) {
  const cycle = getCycle(cycleId);
  if (cycleId === 'lifetime') return 'Pay once. Use forever.';
  if (cycleId === 'yearly') return `About ${formatPKR(monthlyEquivalent(plan, 'yearly'))} per month`;
  if (cycleId === 'weekly') return `About ${formatPKR(monthlyEquivalent(plan, 'weekly'))} per month if renewed weekly`;
  return cycle.note;
}
