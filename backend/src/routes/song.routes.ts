import { Router, Response, NextFunction } from 'express';
import { z } from 'zod';
import mongoose from 'mongoose';
import { Song, ISong } from '../models/Song';
import { Playlist } from '../models/Playlist';
import { AuthRequest, requireAuth } from '../middleware/auth';
import {
  audioUpload,
  ValidatedAudioRequest,
  verifyAudioMagicBytes,
} from '../middleware/upload';
import { generateExpiringAudioUrl, verifyAudioUrlToken } from '../config/audio';
import { HttpError } from '../middleware/errorHandler';

const router = Router();

const uploadMetaSchema = z.object({
  title: z.string().trim().min(1, 'Song title is required').max(120),
  artist: z.string().trim().min(1, 'Artist name is required').max(120),
  album: z.string().trim().max(120).optional().default('Single'),
  genre: z.string().trim().max(60).optional().default('General'),
  playlistId: z.string().optional(),
});

const searchQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
  limit: z.coerce.number().int().min(1).max(30).default(20),
});

function escapeRegex(input: string): string {
  return input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function serializeSongWithSignedUrl(song: ISong) {
  return {
    id: song.id,
    title: song.title,
    artist: song.artist,
    album: song.album,
    genre: song.genre,
    duration: song.duration,
    format: song.format,
    bytes: song.bytes,
    signedUrl: generateExpiringAudioUrl(song.id),
    createdAt: song.createdAt,
  };
}

/**
 * Securely search songs in MongoDB without exposing direct DB credentials
 * or permanent audio URLs.
 */
router.get('/search', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const { q, limit } = searchQuerySchema.parse(req.query);

    let songs: ISong[];
    if (!q) {
      songs = await Song.find().sort({ createdAt: -1 }).limit(limit);
    } else {
      const safePattern = new RegExp(escapeRegex(q), 'i');
      songs = await Song.find({
        $or: [
          { title: safePattern },
          { artist: safePattern },
          { album: safePattern },
          { genre: safePattern },
        ],
      })
        .sort({ createdAt: -1 })
        .limit(limit);
    }

    res.json({ songs: songs.map(serializeSongWithSignedUrl) });
  } catch (err) {
    next(err);
  }
});

/**
 * Refresh a short-lived signed download URL for an individual song (used when
 * an uncached track needs a fresh short-lived MongoDB audio URL.
 */
router.get('/:id/stream-url', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      throw new HttpError(400, 'Invalid song ID');
    }
    const song = await Song.findById(req.params.id);
    if (!song) {
      throw new HttpError(404, 'Song not found');
    }
    res.json({
      id: song.id,
      format: song.format,
      signedUrl: generateExpiringAudioUrl(song.id),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * Streams audio stored in MongoDB. Supports byte ranges for native-player
 * seeking and uses a short-lived song-specific URL token.
 */
router.get('/:id/audio', async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    const songId = String(req.params.id);
    const token = req.query.token;
    if (!mongoose.isValidObjectId(songId)) {
      throw new HttpError(400, 'Invalid song ID');
    }
    const audioToken = typeof token === 'string' ? token : '';
    if (!audioToken || !verifyAudioUrlToken(audioToken, songId)) {
      throw new HttpError(401, 'Audio link expired or invalid');
    }

    const song = await Song.findById(songId).select('+audioData');
    if (!song || !song.audioData) {
      throw new HttpError(404, 'Audio file not found. Upload this track again to store it in MongoDB.');
    }

    const audio = song.audioData as unknown as Buffer;
    const size = audio.length;
    const contentType = song.format === 'mp3' ? 'audio/mpeg' : 'audio/mp4';
    const rangeHeader = req.headers.range;

    res.set({
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=600',
      'Content-Type': contentType,
    });

    if (!rangeHeader) {
      res.set('Content-Length', String(size));
      res.status(200).end(audio);
      return;
    }

    const rangeMatch = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader);
    if (!rangeMatch || (!rangeMatch[1] && !rangeMatch[2])) {
      res.set('Content-Range', `bytes */${size}`).status(416).end();
      return;
    }

    let start: number;
    let end: number;
    if (!rangeMatch[1]) {
      const suffixLength = Number(rangeMatch[2]);
      if (!Number.isSafeInteger(suffixLength) || suffixLength <= 0) {
        res.set('Content-Range', `bytes */${size}`).status(416).end();
        return;
      }
      start = Math.max(size - suffixLength, 0);
      end = size - 1;
    } else {
      start = Number(rangeMatch[1]);
      end = rangeMatch[2] ? Number(rangeMatch[2]) : size - 1;
      if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end) || start >= size || end < start) {
        res.set('Content-Range', `bytes */${size}`).status(416).end();
        return;
      }
      end = Math.min(end, size - 1);
    }

    const chunk = audio.subarray(start, end + 1);
    res.set({
      'Content-Length': String(chunk.length),
      'Content-Range': `bytes ${start}-${end}/${size}`,
    });
    res.status(206).end(chunk);
  } catch (err) {
    next(err);
  }
});

/**
 * Secure upload endpoint:
 * 1. JWT verified
 * 2. Multer 15MB limit
 * 3. Binary Magic-Bytes verified (MP3 / M4A only)
 * 4. Zod metadata validation
 * 5. Audio bytes and metadata stored together in MongoDB Atlas
 * 6. Optionally pushed directly onto a playlist's Song Stack
 */
router.post(
  '/upload',
  requireAuth,
  audioUpload.single('audio'),
  verifyAudioMagicBytes,
  async (req: AuthRequest & ValidatedAudioRequest, res: Response, next: NextFunction) => {
    try {
      const meta = uploadMetaSchema.parse(req.body);
      const audio = req.validatedAudio!;

      if (meta.playlistId && !mongoose.isValidObjectId(meta.playlistId)) {
        throw new HttpError(400, 'Invalid playlistId');
      }

      const song = await Song.create({
        title: meta.title,
        artist: meta.artist,
        album: meta.album,
        genre: meta.genre,
        duration: 0,
        format: audio.ext,
        bytes: audio.buffer.length,
        audioData: audio.buffer,
        uploadedBy: req.user!.id,
      });

      if (meta.playlistId) {
        const playlist = await Playlist.findOne({
          _id: meta.playlistId,
          owner: req.user!.id,
        });
        if (playlist) {
          playlist.songStack.push(song._id as mongoose.Types.ObjectId);
          await playlist.save();
        }
      }

      res.status(201).json({ song: serializeSongWithSignedUrl(song) });
    } catch (err) {
      next(err);
    }
  }
);

export default router;
