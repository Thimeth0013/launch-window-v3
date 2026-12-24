import mongoose, { Schema, Model } from 'mongoose';

// Catalogued objects from one launch (payloads, upper stages), as CelesTrak
// OMM JSON, keyed by the launch's COSPAR designator ("2026-271"). Filled by
// launchObjectsService once a launch has a designator; empty `objects` means
// CelesTrak had nothing yet (the catalogue lags liftoff by hours to days).
const launchObjectsSchema = new Schema(
  {
    designator: { type: String, required: true, unique: true },
    objects: { type: [Schema.Types.Mixed], default: [] },
    fetchedAt: { type: Date, default: null }, // last successful query (found or not)
    lastAttempt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

export interface ILaunchObjects {
  designator: string;
  objects: Record<string, unknown>[];
  fetchedAt: Date | null;
  lastAttempt: Date | null;
  lastError: string | null;
}

const LaunchObjects: Model<ILaunchObjects> =
  mongoose.models.LaunchObjects || mongoose.model<ILaunchObjects>('LaunchObjects', launchObjectsSchema);

export default LaunchObjects;
