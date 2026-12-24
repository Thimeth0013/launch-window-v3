import mongoose, { Schema, Model } from 'mongoose';

// Whole satellite layers (e.g. every Starlink), as published by CelesTrak.
// One document per layer (`group` holds the layer id, see satellites/layers.ts);
// `text` is OMM CSV, ~1.7 MB for Starlink, well under Mongo's 16 MB limit.
// Older documents hold TLE text; the service ignores them (no CSV header).
const constellationTleSchema = new Schema(
  {
    group: { type: String, required: true, unique: true },
    text: { type: String, default: '' },
    count: { type: Number, default: 0 },
    fetchedAt: { type: Date, default: null }, // last successful download
    lastAttempt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

export interface IConstellationTle {
  group: string;
  text: string;
  count: number;
  fetchedAt: Date | null;
  lastAttempt: Date | null;
  lastError: string | null;
}

const ConstellationTle: Model<IConstellationTle> =
  mongoose.models.ConstellationTle ||
  mongoose.model<IConstellationTle>('ConstellationTle', constellationTleSchema);

export default ConstellationTle;
