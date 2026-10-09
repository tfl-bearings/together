// A small in-memory stand-in for the MongoDB driver: just the operators this app uses.
// Each operation runs synchronously inside its async wrapper, so (like MongoDB's single-document
// operations) it is atomic, which lets the tests simulate races with Promise.all.
const clone = x => structuredClone(x);
const isOps = v => v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).some(k => k.startsWith('$'));
const eq = (a, b) => (a instanceof Date && b instanceof Date) ? +a === +b : (a && typeof a === 'object') || (b && typeof b === 'object') ? JSON.stringify(a) === JSON.stringify(b) : a === b;

function match(doc, filter) {
  return Object.entries(filter).every(([k, v]) => {
    if (k === '$or') return v.some(f => match(doc, f));
    const val = doc[k];
    if (!isOps(v)) return eq(val, v);
    return Object.entries(v).every(([op, arg]) => {
      switch (op) {
        case '$in': return arg.some(a => eq(val, a));
        case '$nin': return !arg.some(a => eq(val, a));
        case '$ne': return !eq(val, arg);
        case '$gt': return val !== undefined && val > arg;
        case '$gte': return val !== undefined && val >= arg;
        case '$lt': return val !== undefined && val < arg;
        case '$lte': return val !== undefined && val <= arg;
        case '$exists': return (val !== undefined) === arg;
        case '$regex': return typeof val === 'string' && new RegExp(arg, v.$options || '').test(val);
        case '$options': return true;
        default: throw new Error(`fakedb: unsupported filter operator ${op}`);
      }
    });
  });
}
function apply(d, update, inserting) {
  for (const [op, f] of Object.entries(update)) {
    switch (op) {
      case '$set': Object.assign(d, clone(f)); break;
      case '$inc': for (const [k, v] of Object.entries(f)) d[k] = (d[k] || 0) + v; break;
      case '$unset': for (const k of Object.keys(f)) delete d[k]; break;
      case '$addToSet':
        for (const [k, v] of Object.entries(f)) {
          if (d[k] !== undefined && !Array.isArray(d[k])) throw new Error('Cannot apply $addToSet to a non-array field');
          d[k] = d[k] || []; if (!d[k].includes(v)) d[k].push(v);
        }
        break;
      case '$setOnInsert': if (inserting) Object.assign(d, clone(f)); break;
      default: throw new Error(`fakedb: unsupported update operator ${op}`);
    }
  }
}
class Cursor {
  constructor(rows) { this.rows = rows; }
  project(spec) {
    const entries = Object.entries(spec);
    const excluding = entries.some(([, v]) => v === 0 || v === false);
    const keys = entries.filter(([, v]) => v !== 0 && v !== false).map(([k]) => k);
    const drop = entries.filter(([, v]) => v === 0 || v === false).map(([k]) => k);
    this.rows = this.rows.map(r => Object.fromEntries(Object.entries(r).filter(([k]) =>
      excluding ? !drop.includes(k) : (k === '_id' || keys.includes(k)))));
    return this;
  }
  sort(spec) { const [[k, dir]] = Object.entries(spec); this.rows.sort((a, b) => (a[k] > b[k] ? 1 : a[k] < b[k] ? -1 : 0) * dir); return this; }
  limit(n) { this.rows = this.rows.slice(0, n); return this; }
  async toArray() { return this.rows; }
}
class Coll {
  constructor(db, name) { this.db = db; this.name = name; this.docs = []; }
  async insertOne(doc) { const d = clone(doc); if (d._id === undefined) d._id = `id${++this.db.seq}`; this.docs.push(d); return { insertedId: d._id }; }
  async findOne(f = {}) { const d = this.docs.find(x => match(x, f)); return d ? clone(d) : null; }
  find(f = {}) { return new Cursor(this.docs.filter(x => match(x, f)).map(clone)); }
  async countDocuments(f = {}) { return this.docs.filter(x => match(x, f)).length; }
  async updateOne(f, u, o = {}) {
    const d = this.docs.find(x => match(x, f));
    if (d) { apply(d, u, false); return { matchedCount: 1, modifiedCount: 1 }; }
    if (o.upsert) {
      const nd = Object.fromEntries(Object.entries(f).filter(([, v]) => !isOps(v)));
      apply(nd, u, true); if (nd._id === undefined) nd._id = `id${++this.db.seq}`; this.docs.push(nd);
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, modifiedCount: 0 };
  }
  async findOneAndUpdate(f, u, o = {}) {
    const d = this.docs.find(x => match(x, f));
    if (!d) {
      if (o.upsert) { const nd = Object.fromEntries(Object.entries(f).filter(([, v]) => !isOps(v))); apply(nd, u, true); if (nd._id === undefined) nd._id = `id${++this.db.seq}`; this.docs.push(nd); }
      return null;
    }
    const before = clone(d); apply(d, u, false);
    return o.returnDocument === 'after' ? clone(d) : before;
  }
  async deleteOne(f) { const i = this.docs.findIndex(x => match(x, f)); if (i >= 0) this.docs.splice(i, 1); return { deletedCount: i >= 0 ? 1 : 0 }; }
  async deleteMany(f) { const n = this.docs.length; this.docs = this.docs.filter(x => !match(x, f)); return { deletedCount: n - this.docs.length }; }
  aggregate(pipeline) {
    return { toArray: async () => {
      let rows = this.docs.map(clone);
      for (const st of pipeline) {
        if (st.$match) rows = rows.filter(r => match(r, st.$match));
        else if (st.$group) {
          if (!rows.length) return [];
          const out = { _id: null };
          // $sum of a constant, a '$field', or a simple { $cond: [{ $gt|$lt: [a, b] }, x, y] }.
          const val = (r, e) => typeof e === 'number' ? e
            : typeof e === 'string' && e.startsWith('$') ? Number(r[e.slice(1)]) || 0
            : e && e.$cond ? (test(r, e.$cond[0]) ? val(r, e.$cond[1]) : val(r, e.$cond[2])) : 0;
          const test = (r, c) => { const [[op, [a, b]]] = Object.entries(c); return op === '$gt' ? val(r, a) > val(r, b) : op === '$lt' ? val(r, a) < val(r, b) : false; };
          for (const [k, spec] of Object.entries(st.$group)) if (k !== '_id') out[k] = rows.reduce((s, r) => s + val(r, spec.$sum), 0);
          rows = [out];
        } else throw new Error('fakedb: unsupported stage');
      }
      return rows;
    } };
  }
  async createIndex() {}
}
export class FakeDb {
  constructor() { this.cols = new Map(); this.seq = 0; }
  collection(n) { if (!this.cols.has(n)) this.cols.set(n, new Coll(this, n)); return this.cols.get(n); }
  dump() { return JSON.stringify([...this.cols].filter(([, c]) => c.docs.length).map(([n, c]) => [n, c.docs])); }
}
