import mongoose, { Document, Schema, Types } from 'mongoose';

export interface ISong extends Document {
  title: string;
  artist: string;
  album: string;
  genre: string;
  duration: number;
  format: 'mp3' | 'm4a';
  bytes: number;
  audioData: Buffer;
  uploadedBy: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const songSchema = new Schema<ISong>(
  {
    title: { type: String, required: true, trim: true, maxlength: 120 },
    artist: { type: String, required: true, trim: true, maxlength: 120 },
    album: { type: String, default: 'Single', trim: true, maxlength: 120 },
    genre: { type: String, default: 'General', trim: true, maxlength: 60 },
    duration: { type: Number, default: 0, min: 0 },
    format: { type: String, enum: ['mp3', 'm4a'], required: true },
    bytes: { type: Number, required: true, min: 1 },
    // Audio is stored as BSON binary and omitted from normal song queries.
    audioData: { type: Buffer, required: true, select: false },
    uploadedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  },
  { timestamps: true }
);

// Text index for fast, safe search without regex scans
songSchema.index({ title: 'text', artist: 'text', album: 'text', genre: 'text' });

export const Song = mongoose.model<ISong>('Song', songSchema);
