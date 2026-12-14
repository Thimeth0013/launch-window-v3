import mongoose, { Schema, Model } from 'mongoose';

// Whole-constellation TLE files (e.g. every Starlink), as published by
// CelesTrak. One document per group; the raw 3-line TLE text is ~2 MB for
// Starlink, well under Mongo's 16 MB document limit.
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
