import { Router, Request, Response, NextFunction } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { OAuth2Client } from 'google-auth-library';
import { z } from 'zod';
import { User, IUser } from '../models/User';
import { env } from '../config/env';
import { AuthRequest, requireAuth } from '../middleware/auth';
import { HttpError } from '../middleware/errorHandler';

const router = Router();
const googleClient = new OAuth2Client(env.GOOGLE_CLIENT_ID);

const registerSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3)
    .max(30)
    .regex(/^[a-zA-Z0-9_.-]+$/, 'Username may only contain letters, numbers, _, ., -'),
  email: z.string().trim().email(),
  password: z.string().min(8, 'Password must be at least 8 characters').max(72),
});

const loginSchema = z.object({
  identifier: z.string().trim().min(3), // username or email
  password: z.string().min(1),
});

const googleSchema = z.object({
  idToken: z.string().min(10),
});

const refreshSchema = z.object({
  refreshToken: z.string().min(10),
});

async function issueTokens(user: IUser) {
  const accessToken = jwt.sign(
    { sub: user.id, username: user.username, email: user.email, type: 'access' },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' }
  );

  const refreshToken = jwt.sign(
    { sub: user.id, type: 'refresh' },
    env.JWT_REFRESH_SECRET,
    { expiresIn: '7d' }
  );

  user.refreshTokenHash = await bcrypt.hash(refreshToken, 10);
  await user.save();

  return {
    accessToken,
    refreshToken,
    user: { id: user.id, username: user.username, email: user.email },
  };
}

router.post('/register', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { username, email, password } = registerSchema.parse(req.body);
    const existing = await User.findOne({ $or: [{ username }, { email: email.toLowerCase() }] });
    if (existing) {
      throw new HttpError(409, 'Username or email is already registered');
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const user = await User.create({ username, email: email.toLowerCase(), passwordHash });
    const session = await issueTokens(user);
    res.status(201).json(session);
  } catch (err) {
    next(err);
  }
});

router.post('/login', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { identifier, password } = loginSchema.parse(req.body);
    const user = await User.findOne({
      $or: [{ username: identifier }, { email: identifier.toLowerCase() }],
    }).select('+passwordHash');

    if (!user || !user.passwordHash) {
      throw new HttpError(401, 'Invalid username or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new HttpError(401, 'Invalid username or password');
    }

    const session = await issueTokens(user);
    res.json(session);
  } catch (err) {
    next(err);
  }
});

router.post('/google', async (req: Request, res: Response, next: NextFunction) => {
  try {
    if (!env.GOOGLE_CLIENT_ID) {
      throw new HttpError(503, 'Google Sign-In is not configured on the server');
    }

    const { idToken } = googleSchema.parse(req.body);
    const ticket = await googleClient.verifyIdToken({
      idToken,
      audience: env.GOOGLE_CLIENT_ID,
    });

    const payload = ticket.getPayload();
    if (!payload || !payload.sub || !payload.email) {
      throw new HttpError(401, 'Invalid Google identity token');
    }

    let user = await User.findOne({
      $or: [{ googleId: payload.sub }, { email: payload.email.toLowerCase() }],
    });

    if (!user) {
      const baseName = (payload.name || payload.email.split('@')[0])
        .replace(/[^a-zA-Z0-9_]/g, '')
        .slice(0, 20) || 'user';
      const uniqueUsername = `${baseName}_${Math.floor(1000 + Math.random() * 9000)}`;

      user = await User.create({
        username: uniqueUsername,
        email: payload.email.toLowerCase(),
        googleId: payload.sub,
      });
    } else if (!user.googleId) {
      user.googleId = payload.sub;
      await user.save();
    }

    const session = await issueTokens(user);
    res.json(session);
  } catch (err) {
    next(err);
  }
});

router.post('/refresh', async (req: Request, res: Response, next: NextFunction) => {
  try {
    const { refreshToken } = refreshSchema.parse(req.body);
    let decoded: { sub: string; type: string };
    try {
      decoded = jwt.verify(refreshToken, env.JWT_REFRESH_SECRET) as { sub: string; type: string };
    } catch {
      throw new HttpError(401, 'Refresh token expired or invalid');
    }

    if (decoded.type !== 'refresh') {
      throw new HttpError(401, 'Invalid refresh token');
    }

    const user = await User.findById(decoded.sub).select('+refreshTokenHash');
    if (!user || !user.refreshTokenHash) {
      throw new HttpError(401, 'Session revoked');
    }

    const matches = await bcrypt.compare(refreshToken, user.refreshTokenHash);
    if (!matches) {
      throw new HttpError(401, 'Refresh token reuse detected. Please log in again.');
    }

    const session = await issueTokens(user);
    res.json(session);
  } catch (err) {
    next(err);
  }
});

router.post('/logout', requireAuth, async (req: AuthRequest, res: Response, next: NextFunction) => {
  try {
    await User.findByIdAndUpdate(req.user!.id, { $unset: { refreshTokenHash: 1 } });
    res.json({ message: 'Logged out successfully' });
  } catch (err) {
    next(err);
  }
});

router.get('/me', requireAuth, (req: AuthRequest, res: Response) => {
  res.json({ user: req.user });
});

export default router;