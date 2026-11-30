import { Router, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { Playlist } from '../models/Playlist';
import { Song, ISong } from '../models/Song';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';
import { serializeSongWithSignedUrl } from './song.routes';

const router = Router();

const createPlaylistSchema = z.object({
  name: z.string().trim().min(1, 'Playlist name is required').max(80),
});

const pushSongSchema = z.object({
  songId: z.string().refine((v) => mongoose.isValidObjectId(v), 'Invalid songId'),
});

/**
 * Fetch all playlists for the logged-in user in bottom-to-top stack order
 * so the Expo client pushes them directly into Stack<Playlist>.
 */
router.get('/', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const playlists = await Playlist.find({ owner: req.user!.id })
      .sort({ stackOrder: 1 })
      .populate('songStack');

    const serialized = playlists.map((pl) => ({
      id: pl.id,
      name: pl.name,
      stackOrder: pl.stackOrder,
      // Preserves exact bottom-to-top stack array for client Stack hydration
      songs: (pl.songStack as unknown as ISong[])
        .filter(Boolean)
        .map(serializeSongWithSignedUrl),
      createdAt: pl.createdAt,
    }));

    res.json({ playlists: serialized });
  } catch (err) {
    next(err);
  }
});

/**
 * Push a new playlist onto the user's Playlist Stack.
 */
router.post('/', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { name } = createPlaylistSchema.parse(req.body);
    const playlist = await Playlist.create({
      name,
      owner: req.user!.id,
      songStack: [],
      stackOrder: Date.now(),
    });

    res.status(201).json({
      playlist: {
        id: playlist.id,
        name: playlist.name,
        stackOrder: playlist.stackOrder,
        songs: [],
        createdAt: playlist.createdAt,
      },
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Push an existing song onto the top of a playlist's Song Stack.
 */
router.post('/:id/songs', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid playlist ID');
    }
    const { songId } = pushSongSchema.parse(req.body);

    const [playlist, song] = await Promise.all([
      Playlist.findOne({ _id: req.params.id, owner: req.user!.id }),
      Song.findById(songId),
    ]);

    if (!playlist) throw new HttpError(404, 'Playlist not found');
    if (!song) throw new HttpError(404, 'Song not found');

    const alreadyInStack = playlist.songStack.some((id) => id.toString() === song.id);
    if (!alreadyInStack) {
      playlist.songStack.push(song._id as mongoose.Types.ObjectId);
      await playlist.save();
    }

    res.json({ song: serializeSongWithSignedUrl(song), alreadyExisted: alreadyInStack });
  } catch (err) {
    next(err);
  }
});

/**
 * Delete a song from a playlist's Song Stack (mirrors auxiliary-stack removal).
 */
router.delete(
  '/:id/songs/:songId',
  requireAuth,
  async (req: AuthRequest, res: Response, next: NextFunction) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id) || !mongoose.isValidObjectId(req.params.songId)) {
        throw new HttpError(400, 'Invalid ID');
      }

      const playlist = await Playlist.findOne({ _id: req.params.id, owner: req.user!.id });
      if (!playlist) throw new HttpError(404, 'Playlist not found');

      // Pure auxiliary stack removal on server to stay consistent with client DSA
      const tempStack: mongoose.Types.ObjectId[] = [];
      let removed = false;
      while (playlist.songStack.length > 0) {
        const top = playlist.songStack.pop()!;
        if (top.toString() === req.params.songId && !removed) {
          removed = true;
          break;
        }
        tempStack.push(top);
      }
      while (tempStack.length > 0) {
        playlist.songStack.push(tempStack.pop()!);
      }

      if (!removed) throw new HttpError(404, 'Song not found in playlist');
      await playlist.save();

      res.json({ message: 'Song removed from playlist stack' });
    } catch (err) {
      next(err);
    }
  }
);

/**
 * Delete an entire playlist.
 */
router.delete('/:id', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid playlist ID');
    }
    const deleted = await Playlist.findOneAndDelete({
      _id: req.params.id,
      owner: req.user!.id,
    });
    if (!deleted) throw new HttpError(404, 'Playlist not found');
    res.json({ message: 'Playlist deleted' });
  } catch (err) {
    next(err);
  }
});

export default router;