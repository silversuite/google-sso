require('dotenv').config();
const express = require('express');
const session = require('express-session');
const axios = require('axios');
const {OAuth2Client} = require('google-auth-library');
const helmet = require('helmet');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const {v4: uuidv4} = require('uuid');

const app = express();
const PORT = process.env.PORT || 4000;

const {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  GOOGLE_REDIRECT_URI,
  FRONTEND_URL,
  SESSION_SECRET,
  NODE_ENV
} = process.env;

if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REDIRECT_URI || !SESSION_SECRET) {
  console.error('Missing required env vars. See README.');
  process.exit(1);
}

const oauth2Client = new OAuth2Client(GOOGLE_CLIENT_ID);

// Basic security headers
app.use(helmet());

// Allow frontend to call /api endpoints (adjust in production)
app.use(cors({
  origin: FRONTEND_URL,
  credentials: true
}));

app.use(cookieParser());
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// Simple in-memory "user DB" - replace with real DB
const users = new Map();

// Session setup - in production use a persistent store (Redis, DB)
app.use(session({
  name: 'sid',
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    secure: NODE_ENV === 'production', // set true in prod (requires HTTPS)
    sameSite: 'lax',
    maxAge: 24 * 60 * 60 * 1000 // 1 day
  }
}));

function ensureLoggedIn(req, res, next) {
  if (req.session && req.session.userId) return next();
  return res.status(401).json({ error: 'Unauthorized' });
}

/**
 * START: OAuth flow initiation
 * Redirect user to Google Authorization endpoint
 */
app.get('/auth/google', (req, res) => {
  const state = uuidv4(); // CSRF protection
  // Save state in session for verification on callback
  req.session.oauthState = state;

  const params = new URLSearchParams({
    client_id: GOOGLE_CLIENT_ID,
    redirect_uri: GOOGLE_REDIRECT_URI,
    response_type: 'code',
    scope: 'openid email profile',
    access_type: 'offline',        // request refresh token (first-time consent)
    prompt: 'consent',            // force consent to get refresh token in testing
    state
  });
  console.log(params);
  
  const authorizationUrl = `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
  res.redirect(authorizationUrl);
});

/**
 * OAuth callback - Google redirects here with ?code=...&state=...
 * Exchange code for tokens, verify ID token, create session.
 */
app.get('/auth/google/callback', async (req, res) => {
  try {
    const { code, state } = req.query;

    // Verify state to prevent CSRF
    if (!state || state !== req.session.oauthState) {
      return res.status(400).send('Invalid state parameter.');
    }
    // Clear stored state
    delete req.session.oauthState;

    // Exchange code for tokens
    const tokenRes = await axios.post('https://oauth2.googleapis.com/token', new URLSearchParams({
      code,
      client_id: GOOGLE_CLIENT_ID,
      client_secret: GOOGLE_CLIENT_SECRET,
      redirect_uri: GOOGLE_REDIRECT_URI,
      grant_type: 'authorization_code'
    }).toString(), {
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
    });

    const { id_token, access_token, refresh_token, expires_in } = tokenRes.data;

    // Verify id_token (signature + claims)
    const ticket = await oauth2Client.verifyIdToken({
      idToken: id_token,
      audience: GOOGLE_CLIENT_ID
    });
    const payload = ticket.getPayload(); // contains sub, email, name, picture, etc.

    // Upsert user into "DB"
    const googleId = payload.sub;
    let user = users.get(googleId);
    if (!user) {
      user = {
        id: googleId,
        email: payload.email,
        name: payload.name,
        picture: payload.picture,
        provider: 'google',
        createdAt: new Date().toISOString()
      };
      users.set(googleId, user);
    } else {
      // update profile fields if changed
      user.email = payload.email;
      user.name = payload.name;
      user.picture = payload.picture;
    }

    // Save minimal session info
    req.session.userId = googleId;
    // Optionally store tokens server-side (if you need to call Google APIs on behalf of the user)
    req.session.tokens = {
      id_token,
      access_token,
      refresh_token,
      expires_at: Date.now() + expires_in * 1000
    };

    // Redirect to frontend dashboard (or wherever)
    return res.redirect(`${FRONTEND_URL}/dashboard`);
  } catch (err) {
    console.error('Callback error', err?.response?.data || err.message);
    return res.status(500).send('Authentication failed');
  }
});

// Logout endpoint
app.post('/auth/logout', (req, res) => {
  req.session.destroy(err => {
    if (err) {
      console.error('Session destroy error', err);
    }
    res.clearCookie('sid', { path: '/' });
    return res.json({ ok: true });
  });
});

// Protected API - returns user info
app.get('/api/me', ensureLoggedIn, (req, res) => {
  const user = users.get(req.session.userId);
  if (!user) return res.status(404).json({ error: 'User not found' });
  return res.json({ user });
});

// Quick check endpoint
app.get('/health', (req, res) => res.json({ ok: true }));

app.listen(PORT, () => {
  console.log(`Auth server listening on http://localhost:${PORT}`);
});
