import { NextFunction, Request, Response } from 'express';
import multer from 'multer';
import FileType from 'file-type';

const MAX_AUDIO_BYTES = 15 * 1024 * 1024; // 15 MB strict cap

export const audioUpload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_AUDIO_BYTES,
    files: 1,
  },
});

export interface ValidatedAudioRequest extends Request {
  validatedAudio?: {
    buffer: Buffer;
    ext: 'mp3' | 'm4a';
    mime: string;
  };
}

const ALLOWED_MIMES: Record<string, 'mp3' | 'm4a'> = {
  'audio/mpeg': 'mp3',
  'audio/mp4': 'm4a',
  'audio/x-m4a': 'm4a',
  'audio/m4a': 'm4a',
};

/**
 * Inspects real binary Magic Bytes to ensure attackers cannot disguise
 * executables, videos, or scripts by renaming them to .mp3 or .m4a.
 */
export async function verifyAudioMagicBytes(
  req: ValidatedAudioRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.file || !req.file.buffer) {
      res.status(400).json({ error: 'Audio file is required' });
      return;
    }

    const detected = await FileType.fromBuffer(req.file.buffer);
    if (!detected) {
      res.status(400).json({ error: 'Unrecognized file signature. Only MP3 and M4A audio are allowed.' });
      return;
    }

    const ext = ALLOWED_MIMES[detected.mime];
    if (!ext) {
      res.status(400).json({
        error: `Rejected file type (${detected.mime}). Only genuine MP3 and M4A audio files are permitted.`,
      });
      return;
    }

    req.validatedAudio = {
      buffer: req.file.buffer,
      ext,
      mime: detected.mime,
    };
    next();
  } catch (err) {
    next(err);
  }
}