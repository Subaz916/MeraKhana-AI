// js/payment-accounts.js
// Manual payment accounts. Edit the numbers or title here only.
// These are display values; no card or wallet API is connected.

export const PAYMENT_TITLE = 'Muhammad Jamil';
export const PAYMENT_NUMBER = '03127878734';
export const PAYMENT_NUMBER_DISPLAY = '0312 7878734';

export const PAYMENT_ACCOUNTS = [
  {
    id: 'jazzcash',
    name: 'JazzCash',
    brand: '#e4002b',
    logo: 'assets/payments/jazzcash.svg',
    kind: 'Mobile wallet',
    number: PAYMENT_NUMBER,
    numberDisplay: PAYMENT_NUMBER_DISPLAY,
    title: PAYMENT_TITLE,
    hint: 'Send the exact amount to this JazzCash number.'
  },
  {
    id: 'sadapay',
    name: 'SadaPay',
    brand: '#0fb9a7',
    logo: 'assets/payments/sadapay.webp',
    kind: 'Mobile wallet',
    number: PAYMENT_NUMBER,
    numberDisplay: PAYMENT_NUMBER_DISPLAY,
    title: PAYMENT_TITLE,
    hint: 'Send the exact amount to this SadaPay number.'
  },
  {
    id: 'zindigipay',
    name: 'ZindigiPay',
    brand: '#6a2cc7',
    logo: 'assets/payments/zindigipay.webp',
    kind: 'Mobile wallet',
    number: PAYMENT_NUMBER,
    numberDisplay: PAYMENT_NUMBER_DISPLAY,
    title: PAYMENT_TITLE,
    hint: 'Send the exact amount to this Zindigi account.'
  },
  {
    id: 'easypaisa',
    name: 'Easypaisa',
    brand: '#00a651',
    logo: 'assets/payments/easypaisa.png',
    kind: 'Mobile wallet',
    number: PAYMENT_NUMBER,
    numberDisplay: PAYMENT_NUMBER_DISPLAY,
    title: PAYMENT_TITLE,
    hint: 'Send the exact amount to this Easypaisa number.'
  }
];

export function paymentLogoHTML(account) {
  return `<span class="pay-logo" style="--brand:${account.brand}" aria-hidden="true"><img class="pay-logo-img" src="${account.logo}" alt="" loading="lazy"></span>`;
}

export function getAccount(id) {
  return PAYMENT_ACCOUNTS.find(a => a.id === id) || null;
}
