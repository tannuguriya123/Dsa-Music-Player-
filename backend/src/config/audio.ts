import jwt, { JwtPayload } from 'jsonwebtoken';
import { env } from './env';

const AUDIO_URL_TTL_SECONDS = 600;

/** Creates a short-lived URL token for streaming a single song. */
export function generateExpiringAudioUrl(songId: string): string {
  const token = jwt.sign(
    { sub: songId, type: 'audio' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: AUDIO_URL_TTL_SECONDS }
  );

  return `/api/songs/${encodeURIComponent(songId)}/audio?token=${encodeURIComponent(token)}`;
}

/** Confirms the URL token is valid and was issued for the requested song. */
export function verifyAudioUrlToken(token: string, songId: string): boolean {
  try {
    const payload = jwt.verify(token, env.JWT_ACCESS_SECRET) as JwtPayload & { type?: string };
    return payload.type === 'audio' && payload.sub === songId;
  } catch {
    return false;
  }
}
