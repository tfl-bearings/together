import { HDNodeWallet, Mnemonic } from 'ethers';

// One master seed phrase derives EVERY address in this system —
// index 0 is the main operating wallet (where swept deposits land, and
// where gas top-ups come from), index N (N>=1) is user N's personal
// deposit address. Nobody's individual private key is ever stored — every
// address's key is re-derived from the mnemonic + its index whenever
// actually needed (a sweep), and forgotten immediately after.
//
// MASTER_WALLET_MNEMONIC is as sensitive as it gets — whoever has it
// controls every address this system has ever generated, past and future.
// Treat it like the master password to the entire platform's funds,
// because that's exactly what it is.

function getRoot() {
  const phrase = process.env.MASTER_WALLET_MNEMONIC;
  if (!phrase) throw new Error('MASTER_WALLET_MNEMONIC env var is not set.');
  const mnemonic = Mnemonic.fromPhrase(phrase);
  return HDNodeWallet.fromMnemonic(mnemonic, "m/44'/60'/0'/0");
}

export function deriveWallet(index) {
  return getRoot().deriveChild(index);
}

export function getOperatingWallet() {
  return deriveWallet(0); // index 0 — treasury + gas source, not a user address
}

export function getOperatingAddress() {
  return getOperatingWallet().address;
}
