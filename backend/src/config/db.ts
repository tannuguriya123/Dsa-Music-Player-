import mongoose from 'mongoose';
import { env } from './env';
import { Song } from '../models/Song';

async function removeLegacyCloudinaryIndex(): Promise<void> {
  let indexes;
  try {
    indexes = await Song.collection.indexes();
  } catch (error) {
    // A fresh database may not have created the songs collection yet.
    if ((error as { code?: number }).code === 26) return;
    throw error;
  }

  const legacyIndex = indexes.find((index) => index.name === 'cloudinaryPublicId_1');
  if (!legacyIndex) return;

  const keys = Object.keys(legacyIndex.key);
  if (keys.length !== 1 || legacyIndex.key.cloudinaryPublicId !== 1) {
    throw new Error('Found an unexpected index named cloudinaryPublicId_1; refusing to remove it.');
  }

  await Song.collection.dropIndex('cloudinaryPublicId_1');
  console.log('Removed obsolete MongoDB cloudinaryPublicId index');
}

export async function connectDB(): Promise<void> {
  mongoose.set('strictQuery', true);
  await mongoose.connect(env.MONGODB_URI, {
    maxPoolSize: 10,
    serverSelectionTimeoutMS: 10000,
  });
  await removeLegacyCloudinaryIndex();
  console.log('MongoDB Atlas connected successfully');
}
