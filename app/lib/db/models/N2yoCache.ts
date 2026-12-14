import mongoose, { Schema, Model } from 'mongoose';

// Small key/value cache for N2YO responses that depend on an observer location
// (visual passes, "what's above"), plus the per-verb hourly call counters.
// Keys: `passes:<id>:<lat>:<lng>`, `above:<cat>:<lat>:<lng>`, `budget:<verb>`.
const n2yoCacheSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    payload: { type: Schema.Types.Mixed, default: null },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true }
);

// Mongo drops expired entries on its own.
n2yoCacheSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export interface IN2yoCache {
  key: string;
  payload: unknown;
  expiresAt: Date;
}

const N2yoCache: Model<IN2yoCache> =
  mongoose.models.N2yoCache || mongoose.model<IN2yoCache>('N2yoCache', n2yoCacheSchema);

export default N2yoCache;
