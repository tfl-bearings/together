// Fixed limits that the API enforces AND public pages describe. Keeping them in
// one browser-safe module means a page can't quote a different number from the
// one the server applies. Admin-tunable values live in platformConfig instead.

export const MIN_WITHDRAWAL_USDT = 10;

export const DEMO_BALANCE_MIN = 10;
export const DEMO_BALANCE_MAX = 10000;

export const BINARY_DURATIONS_SECONDS = [30, 60, 300, 900, 1800, 3600];

export const ALGOBOT_SUBSCRIPTION_DAYS = 30;
