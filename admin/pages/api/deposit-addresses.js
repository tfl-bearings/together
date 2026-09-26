import { connectToDatabase } from '../../lib/mongodb';
import { requireAdmin } from '../../lib/middleware';

// Extensible: add a network here and it shows up in the admin UI and the
// public endpoint automatically. validate is a light sanity check, not a
// full checksum — admins can still paste a wrong-but-valid-looking address,
// so double check whatever you enter.
const NETWORKS = {
  BSC: { label: 'BSC (BEP-20)', validate: (a) => /^0x[a-fA-F0-9]{40}$/.test(a) },
  TRON: { label: 'TRON (TRC-20)', validate: (a) => /^T[a-zA-Z0-9]{33}$/.test(a) },
  ETH: { label: 'Ethereum (ERC-20)', validate: (a) => /^0x[a-fA-F0-9]{40}$/.test(a) },
};

export default async function handler(req, res) {
  const session = await requireAdmin(req, res);
  if (!session) return;

  const { db } = await connectToDatabase();

  if (req.method === 'GET') {
    const doc = await db.collection('platform_config').findOne({ key: 'deposit_addresses' });
    return res.status(200).json({ addresses: doc?.value || {}, networks: NETWORKS });
  }

  if (req.method === 'POST') {
    const { network, address } = req.body;
    if (!network || !NETWORKS[network]) return res.status(400).json({ error: 'Unknown network' });
    if (!address || !NETWORKS[network].validate(address))
      return res.status(400).json({ error: `That doesn't look like a valid ${NETWORKS[network].label} address.` });

    const doc = await db.collection('platform_config').findOne({ key: 'deposit_addresses' });
    const current = doc?.value || {};
    const updated = { ...current, [network]: address };

    await db.collection('platform_config').updateOne(
      { key: 'deposit_addresses' },
      { $set: { value: updated, updatedAt: new Date() } },
      { upsert: true }
    );
    await db.collection('admin_logs').insertOne({
      adminEmail: session.email, action: 'update_deposit_address', network, address, timestamp: new Date(),
    }).catch(() => {});

    return res.status(200).json({ success: true, addresses: updated });
  }

  return res.status(405).json({ error: 'Method not allowed' });
}
