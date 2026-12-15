const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

function matchesFilter(doc, filter = {}) {
  return Object.entries(filter).every(([key, cond]) => {
    if (key === '$or') {
      return cond.some((sub) => matchesFilter(doc, sub));
    }
    if (key === '$and') {
      return cond.every((sub) => matchesFilter(doc, sub));
    }

    let val;
    if (key === 'participants.user') {
      const arr = doc.participants || [];
      if (cond && typeof cond === 'object' && '$ne' in cond) {
        return !arr.some((p) => String(p.user) === String(cond.$ne));
      }
      return arr.some((p) => String(p.user) === String(cond));
    }
    val = doc[key];

    if (cond instanceof RegExp) {
      return cond.test(String(val || ''));
    }
    if (cond && typeof cond === 'object' && !(cond instanceof mongoose.Types.ObjectId)) {
      if ('$ne' in cond) return String(val) !== String(cond.$ne);
    }
    return String(val) === String(cond);
  });
}

function makeQuery(items, single = false) {
  let result = single ? items[0] || null : [...items];
  const query = {
    select() {
      return query;
    },
    sort(sortObj) {
      if (Array.isArray(result) && sortObj) {
        const [[field, dir]] = Object.entries(sortObj);
        result.sort((a, b) => {
          const av = new Date(a[field] || 0).getTime();
          const bv = new Date(b[field] || 0).getTime();
          return dir < 0 ? bv - av : av - bv;
        });
      }
      return query;
    },
    limit(n) {
      if (Array.isArray(result)) result = result.slice(0, n);
      return query;
    },
    then(resolve, reject) {
      return Promise.resolve(result).then(resolve, reject);
    },
  };
  return query;
}

function attachModelShim(Model, store, { hashPassword = false } = {}) {
  const wrapDoc = (raw, isExisting = false) => {
    const doc = isExisting ? Model.hydrate(raw) : new Model(raw);
    if (!doc.createdAt) doc.createdAt = new Date();
    if (!doc.updatedAt) doc.updatedAt = new Date();

    doc.save = async function saveShim() {
      const err = doc.validateSync();
      if (err) throw err;

      if (hashPassword && doc.isModified('password')) {
        const salt = await bcrypt.genSalt(10);
        doc.password = await bcrypt.hash(doc.password, salt);
      }

      doc.updatedAt = new Date();
      const idx = store.findIndex((item) => String(item._id) === String(doc._id));
      const plain = doc.toObject({ depopulate: true });
      if (idx >= 0) {
        store[idx] = plain;
      } else {
        store.push(plain);
      }
      return doc;
    };

    return doc;
  };

  Model.create = async (payload) => {
    const doc = wrapDoc(payload, false);
    await doc.save();
    return doc;
  };

  Model.findOne = (filter) => {
    const found = store.find((item) => matchesFilter(item, filter));
    return makeQuery(found ? [wrapDoc(found, true)] : [], true);
  };

  Model.findById = (id) => {
    const found = store.find((item) => String(item._id) === String(id));
    return makeQuery(found ? [wrapDoc(found, true)] : [], true);
  };

  Model.find = (filter = {}) => {
    const matched = store.filter((item) => matchesFilter(item, filter)).map((item) => wrapDoc(item, true));
    return makeQuery(matched, false);
  };

  Model.countDocuments = async (filter = {}) => {
    return store.filter((item) => matchesFilter(item, filter)).length;
  };

  Model.updateOne = async (filter, update) => {
    const target = store.find((item) => matchesFilter(item, filter));
    if (!target) return { modifiedCount: 0 };
    if (update.$inc) {
      Object.entries(update.$inc).forEach(([k, v]) => {
        target[k] = (target[k] || 0) + v;
      });
    }
    return { modifiedCount: 1 };
  };

  Model.deleteMany = async () => {
    store.length = 0;
    return { deletedCount: 0 };
  };
}

function installInMemoryMongooseShim({ User, Meeting, Message }) {
  const userStore = [];
  const meetingStore = [];
  const messageStore = [];

  attachModelShim(User, userStore, { hashPassword: true });
  attachModelShim(Meeting, meetingStore);
  attachModelShim(Message, messageStore);
}

module.exports = { installInMemoryMongooseShim };
