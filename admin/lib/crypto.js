import crypto from 'crypto';

// Mirrors otc/lib/security.js's encrypt/decrypt exactly — admin and otc are
// separate Vercel projects (separate build roots), so this can't be imported
// across apps. Both MUST have the same ENCRYPTION_KEY value set in their env
// vars, or admin won't be able to decrypt what otc encrypted.
function getEncryptionKey() {
  const key = process.env.ENCRYPTION_KEY;
  if (!key || key.length < 32) {
    throw new Error('ENCRYPTION_KEY env var is missing or too short (32+ chars required).');
  }
  return key;
}

function getDerivedKey() {
  return crypto.createHash('sha256').update(getEncryptionKey()).digest();
}

export function decrypt(encryptedData) {
  const [ivHex, authTagHex, encryptedHex] = encryptedData.split(':');
  const key = getDerivedKey();
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedHex, 'hex')),
    decipher.final(),
  ]).toString('utf8');
}
