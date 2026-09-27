import { connectToDatabase } from '../../../lib/mongodb';
import { deriveWallet, getOperatingWallet } from '../../../lib/depositWallet';
import { ethers } from 'ethers';

// Consolidates USDT sitting in each user's individually-generated AlgoBot
// deposit address into the main operating wallet. This is ONLY for
// AlgoBot's per-user funding system — the regular OTC balance uses a
// single shared address and never touches this. Purely a custody
// consolidation step — it never touches algoBotBalance either; crediting
// that only ever happens through algobot-deposit.js, when a user submits
// a tx hash and it's verified. This cron just moves the real on-chain
// tokens somewhere more manageable than thousands of scattered addresses.
//
// vercel.json: { "path": "/api/cron/sweep-deposits", "schedule": "*/15 * * * *" }

const CRON_SECRET = process.env.CRON_SECRET || '';
const BSC_RPC_URL = process.env.BSC_RPC_URL || 'https://bsc-dataseed.binance.org/';
const USDT_CONTRACT = '0x55d398326f99059ff775485246999027b3197955';
const USDT_ABI = [
  'function transfer(address to, uint256 amount) returns (bool)',
  'function balanceOf(address) view returns (uint256)',
];
const MIN_SWEEP_USDT = 1; // don't bother sweeping dust — gas would cost more than it's worth
const GAS_TOPUP_BNB = '0.0015'; // enough for a BEP-20 transfer with margin
const MIN_BNB_FOR_GAS = ethers.parseEther('0.001');

export default async function handler(req, res) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });
  const authHeader = req.headers['authorization'];
  if (CRON_SECRET && authHeader !== `Bearer ${CRON_SECRET}`) return res.status(401).json({ error: 'Unauthorized' });

  const { db } = await connectToDatabase();
  const provider = new ethers.JsonRpcProvider(BSC_RPC_URL);
  const operating = getOperatingWallet().connect(provider);

  let swept = 0;
  let toppedUp = 0;
  let skipped = 0;
  let errors = 0;

  try {
    const users = await db.collection('users')
      .find({ algoBotDepositAddress: { $exists: true, $ne: null } })
      .project({ walletAddress: 1, algoBotDepositAddress: 1, algoBotDepositAddressIndex: 1 })
      .toArray();

    for (const user of users) {
      try {
        const usdtContract = new ethers.Contract(USDT_CONTRACT, USDT_ABI, provider);
        const rawBalance = await usdtContract.balanceOf(user.algoBotDepositAddress);
        const balance = parseFloat(ethers.formatUnits(rawBalance, 18));

        if (balance < MIN_SWEEP_USDT) { skipped++; continue; }

        // Make sure the deposit address can actually pay gas for its own transfer out.
        const bnbBalance = await provider.getBalance(user.algoBotDepositAddress);
        if (bnbBalance < MIN_BNB_FOR_GAS) {
          const topUpTx = await operating.sendTransaction({
            to: user.algoBotDepositAddress,
            value: ethers.parseEther(GAS_TOPUP_BNB),
          });
          await topUpTx.wait();
          toppedUp++;
        }

        // Re-derive this one address's key only for the moment it's needed, then let it go.
        const userWallet = deriveWallet(user.algoBotDepositAddressIndex).connect(provider);
        const userUsdtContract = new ethers.Contract(USDT_CONTRACT, USDT_ABI, userWallet);
        const sweepTx = await userUsdtContract.transfer(operating.address, rawBalance);
        await sweepTx.wait();

        await db.collection('sweeps').insertOne({
          walletAddress: user.walletAddress,
          fromAddress: user.algoBotDepositAddress,
          toAddress: operating.address,
          amountUsdt: balance,
          txHash: sweepTx.hash,
          sweptAt: new Date(),
        });
        swept++;
      } catch (e) {
        console.error(`[sweep-deposits] ${user.walletAddress}:`, e.message);
        errors++;
      }
    }

    await db.collection('admin_logs').insertOne({
      action: 'deposit_sweep_cycle', adminEmail: 'system', timestamp: new Date(),
      usersChecked: users.length, swept, toppedUp, skipped, errors,
    }).catch(() => {});

    return res.status(200).json({ success: true, usersChecked: users.length, swept, toppedUp, skipped, errors });
  } catch (e) {
    console.error('[sweep-deposits]', e.message);
    return res.status(500).json({ error: e.message });
  }
}
