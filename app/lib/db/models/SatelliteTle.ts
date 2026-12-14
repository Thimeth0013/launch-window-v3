import mongoose, { Schema, Model } from 'mongoose';

// Latest TLE per satellite, fetched from N2YO's /tle endpoint. The browser
// propagates positions from these, so one fetch is good for hours.
const satelliteTleSchema = new Schema(
  {
    id: { type: String, required: true, unique: true }, // NORAD id
    name: { type: String, required: true }, // N2YO's catalogue name
    line1: { type: String, default: '' },
    line2: { type: String, default: '' },
    fetchedAt: { type: Date, default: null }, // last successful fetch
    lastAttempt: { type: Date, default: null },
    lastError: { type: String, default: null },
  },
  { timestamps: true }
);

export interface ISatelliteTle {
  id: string;
  name: string;
  line1: string;
  line2: string;
  fetchedAt: Date | null;
  lastAttempt: Date | null;
  lastError: string | null;
}

const SatelliteTle: Model<ISatelliteTle> =
  mongoose.models.SatelliteTle || mongoose.model<ISatelliteTle>('SatelliteTle', satelliteTleSchema);

export default SatelliteTle;
