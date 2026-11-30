import mongoose, { Document, Schema, Types } from 'mongoose';

export interface IPlaylist extends Document {
  name: string;
  owner: Types.ObjectId;
  // Ordered bottom-to-top: index 0 is bottom of Stack, last element is TOP of Stack
  songStack: Types.ObjectId[];
  // Monotonic stack position so playlists hydrate in exact LIFO stack order
  stackOrder: number;
  createdAt: Date;
  updatedAt: Date;
}

const playlistSchema = new Schema<IPlaylist>(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    owner: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    songStack: [{ type: Schema.Types.ObjectId, ref: 'Song' }],
    stackOrder: { type: Number, required: true, default: () => Date.now() },
  },
  { timestamps: true }
);

playlistSchema.index({ owner: 1, stackOrder: 1 });

export const Playlist = mongoose.model<IPlaylist>('Playlist', playlistSchema);