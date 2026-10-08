// A small in-memory stand-in for the MongoDB driver: just the operators this app uses.
// Each operation runs synchronously inside its async wrapper, so (like MongoDB's single-document
// operations) it is atomic, which lets the tests simulate races with Promise.all.
const clone = x => structuredClone(x);
const isOps = v => v && typeof v === 'object' && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).some(k => k.startsWith('$'));
const eq = (a, b) => (a instanceof Date && b instanceof Date) ? +a === +b : (a && typeof a === 'object') || (b && typeof b === 'object') ? JSON.stringify(a) === JSON.stringify(b) : a === b;

// MongoDB supports "a.b.c" paths in both filters and updates; so does this.
const getPath = (doc, k) => String(k).split('.').reduce((o, part) => (o == null ? undefined : o[part]), doc);
function setPath(doc, k, value) {
  const parts = String(k).split('.');
  let o = doc;
  for (const part of parts.slice(0, -1)) { if (o[part] == null || typeof o[part] !== 'object') o[part] = {}; o = o[part]; }
  o[parts[parts.length - 1]] = value;
}
function unsetPath(doc, k) {
  const parts = String(k).split('.');
  let o = doc;
  for (const part of parts.slice(0, -1)) { if (o[part] == null) return; o = o[part]; }
  delete o[parts[parts.length - 1]];
}
// Minimal $expr support: just the aggregation operators these routes actually use.
function evalExpr(doc, e) {
  if (typeof e === 'string' && e.startsWith('$')) return getPath(doc, e.slice(1));
  if (e === null || typeof e !== 'object' || Array.isArray(e)) return e;
  const [op, args] = Object.entries(e)[0];
  const a = Array.isArray(args) ? args.map(x => evalExpr(doc, x)) : [evalExpr(doc, args)];
  switch (op) {
    case '$size': return Array.isArray(a[0]) ? a[0].length : 0;
    case '$ifNull': return a[0] == null ? a[1] : a[0];
    case '$lt': return a[0] < a[1];
    case '$lte': return a[0] <= a[1];
    case '$gt': return a[0] > a[1];
    case '$gte': return a[0] >= a[1];
    case '$eq': return eq(a[0], a[1]);
    case '$ne': return !eq(a[0], a[1]);
    default: throw new Error(`fakedb: unsupported $expr operator ${op}`);
  }
}
function match(doc, filter) {
  return Object.entries(filter).every(([k, v]) => {
    if (k === '$expr') return !!evalExpr(doc, v);
    const val = getPath(doc, k);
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
        default: throw new Error(`fakedb: unsupported filter operator ${op}`);
      }
    });
  });
}
function apply(d, update, inserting) {
  for (const [op, f] of Object.entries(update)) {
    switch (op) {
      case '$set': for (const [k, v] of Object.entries(f)) setPath(d, k, clone(v)); break;
      case '$inc': for (const [k, v] of Object.entries(f)) setPath(d, k, (getPath(d, k) || 0) + v); break;
      case '$unset': for (const k of Object.keys(f)) unsetPath(d, k); break;
      case '$push':
        for (const [k, v] of Object.entries(f)) {
          const arr = getPath(d, k);
          const base = Array.isArray(arr) ? arr : [];
          if (v && typeof v === 'object' && '$each' in v) {
            let next = [...base, ...clone(v.$each)];
            if (typeof v.$slice === 'number') next = v.$slice < 0 ? next.slice(v.$slice) : next.slice(0, v.$slice);
            setPath(d, k, next);
          } else setPath(d, k, [...base, clone(v)]);
        }
        break;
      case '$pull':
        for (const [k, v] of Object.entries(f)) {
          const arr = getPath(d, k);
          if (Array.isArray(arr)) setPath(d, k, arr.filter(x => !eq(x, v)));
        }
        break;
      case '$addToSet':
        for (const [k, v] of Object.entries(f)) {
          if (d[k] !== undefined && !Array.isArray(d[k])) throw new Error('Cannot apply $addToSet to a non-array field');
          d[k] = d[k] || []; if (!d[k].includes(v)) d[k].push(v);
        }
        break;
      case '$setOnInsert': if (inserting) for (const [k, v] of Object.entries(f)) setPath(d, k, clone(v)); break;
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
  async insertOne(doc) { const d = clone(doc); if (d._id === undefined) d._id = this.db.newId(); this.docs.push(d); return { insertedId: d._id }; }
  async findOne(f = {}) { const d = this.docs.find(x => match(x, f)); return d ? clone(d) : null; }
  find(f = {}) { return new Cursor(this.docs.filter(x => match(x, f)).map(clone)); }
  async countDocuments(f = {}) { return this.docs.filter(x => match(x, f)).length; }
  async updateOne(f, u, o = {}) {
    const d = this.docs.find(x => match(x, f));
    if (d) { apply(d, u, false); return { matchedCount: 1, modifiedCount: 1 }; }
    if (o.upsert) {
      const nd = Object.fromEntries(Object.entries(f).filter(([, v]) => !isOps(v)));
      apply(nd, u, true); if (nd._id === undefined) nd._id = this.db.newId(); this.docs.push(nd);
      return { matchedCount: 0, modifiedCount: 0, upsertedCount: 1 };
    }
    return { matchedCount: 0, modifiedCount: 0 };
  }
  async findOneAndUpdate(f, u, o = {}) {
    const d = this.docs.find(x => match(x, f));
    if (!d) {
      if (o.upsert) { const nd = Object.fromEntries(Object.entries(f).filter(([, v]) => !isOps(v))); apply(nd, u, true); if (nd._id === undefined) nd._id = this.db.newId(); this.docs.push(nd); }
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
          for (const [k, spec] of Object.entries(st.$group)) if (k !== '_id') out[k] = rows.reduce((s, r) => s + (Number(r[spec.$sum.slice(1)]) || 0), 0);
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
  // Real MongoDB _id values are 24 hex characters and the routes validate that, so generate the same shape.
  newId() { return (++this.seq).toString(16).padStart(24, '0'); }
  collection(n) { if (!this.cols.has(n)) this.cols.set(n, new Coll(this, n)); return this.cols.get(n); }
  dump() { return JSON.stringify([...this.cols].filter(([, c]) => c.docs.length).map(([n, c]) => [n, c.docs])); }
}
