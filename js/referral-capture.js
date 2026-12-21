import { captureReferralFromUrl, trackReferralClick } from './affiliate.js';

const ref = captureReferralFromUrl();
if (ref?.code) {
  trackReferralClick(ref.code).catch(() => {});
}
