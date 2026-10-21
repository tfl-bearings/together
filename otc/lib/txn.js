import { connectToDatabase } from './mongodb';

// Runs fn(session) in a MongoDB transaction and returns its result. Every money
// movement that depends on an account's open positions — closing/settling a
// position and spending free margin — runs in one, so a close and a withdrawal
// (or two spends) can't interleave: their writes to the same user document
// conflict and the driver retries the later one against the new state.
// fn may run more than once, so it must only do database work with `session`.
export async function inTransaction(fn) {
  const { client } = await connectToDatabase();
  const session = client.startSession();
  try {
    let result;
    await session.withTransaction(async () => { result = await fn(session); }, {
      readConcern: { level: 'snapshot' },
      writeConcern: { w: 'majority' },
    });
    return result;
  } finally {
    await session.endSession();
  }
}
