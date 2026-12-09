export interface Env {
  databaseUrl: string;
  jwtAccessSecret: string;
  accessTtlSeconds: number;
  refreshTtlDays: number;
  webOrigin: string;
  port: number;
  nodeEnv: string;
  emailProvider: 'log' | 'smtp';
  smtpUrl: string | undefined;
  emailFrom: string;
  /** Runs the outbox + reminder loop inside the API process. Off in tests (they drive it directly). */
  emailWorker: boolean;
  /** Private file storage root for documents. Never served directly. */
  storageDir: string;
  maxUploadBytes: number;
  /** Where Cashfree and other services reach this API (webhooks). */
  apiPublicUrl: string;
  /** 32-byte key (base64) for gateway secrets at rest. Derived from the JWT secret when not set; set it in production. */
  secretsKey: string | undefined;
  /** "disk" (default) or "s3" for any S3-compatible bucket; hosts without a lasting disk need "s3". */
  storageDriver: 'disk' | 's3';
  s3: { bucket: string; region: string; endpoint?: string; prefix?: string; accessKeyId?: string; secretAccessKey?: string } | undefined;
  /** How many proxies sit in front of the API (load balancer, the web app's /api proxy): decides the client IP for rate limits. */
  trustProxy: number;
  /** Path the browser uses to reach the API when the web app proxies it (e.g. "/api"); refresh cookies are scoped under it. */
  cookiePathPrefix: string;
  /** Bearer secret for POST /internal/jobs/run, called by a scheduler when background timers are off. */
  cronSecret: string | undefined;
  /**
   * With no mailer, hand email links (password reset, portal invitation) back to the screen instead.
   * On by default outside production; a deployed dev or staging server (NODE_ENV=production) opts in with
   * DEV_EMAIL_LINKS=on. Never with SMTP: anyone could reset any password by typing an address.
   */
  devEmailLinks: boolean;
  /** Meeting transcription (ElevenLabs Scribe). Off when no key is set: transcripts can still be pasted. */
  elevenLabs: { apiKey: string; baseUrl: string; model: string } | undefined;
  /** AI drafting from meeting transcripts (Claude). On when the Anthropic SDK can find a credential. */
  ai: { model: string } | undefined;
  /** Largest meeting recording accepted, in bytes. */
  maxMeetingBytes: number;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const need = (k: string): string => {
    const v = source[k];
    if (!v) throw new Error(`Missing required environment variable ${k}`);
    return v;
  };
  if (source.EMAIL_PROVIDER === 'smtp' && !source.SMTP_URL) throw new Error('SMTP_URL is required when EMAIL_PROVIDER=smtp');
  const secret = need('JWT_ACCESS_SECRET');
  if (source.NODE_ENV === 'production') {
    // Mistakes that only show up once real data is at stake: refuse to start instead.
    if (!source.SECRETS_KEY) throw new Error('SECRETS_KEY is required in production (32 random bytes, base64)');
    if (!/^https:\/\//.test(source.WEB_ORIGIN ?? '')) throw new Error('WEB_ORIGIN must be the https address of the web app in production');
    if (source.CRON_SECRET && source.CRON_SECRET.length < 24) throw new Error('CRON_SECRET must be at least 24 characters');
  }
  if (source.DEV_EMAIL_LINKS === 'on' && source.EMAIL_PROVIDER === 'smtp') throw new Error('DEV_EMAIL_LINKS=on only works without a mailer (EMAIL_PROVIDER=log)');
  if (secret.length < 32) throw new Error('JWT_ACCESS_SECRET must be at least 32 characters');
  return {
    databaseUrl: need('DATABASE_URL'),
    jwtAccessSecret: secret,
    accessTtlSeconds: Number(source.ACCESS_TOKEN_TTL_SECONDS ?? 900),
    refreshTtlDays: Number(source.REFRESH_TOKEN_TTL_DAYS ?? 30),
    webOrigin: source.WEB_ORIGIN ?? 'http://localhost:3000',
    port: Number(source.PORT ?? 4000),
    nodeEnv: source.NODE_ENV ?? 'development',
    emailProvider: source.EMAIL_PROVIDER === 'smtp' ? 'smtp' : 'log',
    smtpUrl: source.SMTP_URL,
    emailFrom: source.EMAIL_FROM ?? 'FreelanceOS <no-reply@localhost>',
    emailWorker: (source.EMAIL_WORKER ?? 'on') !== 'off',
    storageDir: source.STORAGE_DIR ?? './var/storage',
    maxUploadBytes: Number(source.MAX_UPLOAD_MB ?? 20) * 1024 * 1024,
    apiPublicUrl: (source.API_PUBLIC_URL ?? `http://localhost:${source.PORT ?? 4000}`).replace(/\/$/, ''),
    secretsKey: source.SECRETS_KEY,
    storageDriver: source.STORAGE_DRIVER === 's3' ? 's3' : 'disk',
    s3: source.STORAGE_DRIVER === 's3' ? {
      bucket: need('S3_BUCKET'), region: source.S3_REGION ?? 'auto', endpoint: source.S3_ENDPOINT || undefined, prefix: source.S3_PREFIX || undefined,
      accessKeyId: source.S3_ACCESS_KEY_ID || undefined, secretAccessKey: source.S3_SECRET_ACCESS_KEY || undefined,
    } : undefined,
    trustProxy: Number(source.TRUST_PROXY ?? 1),
    cookiePathPrefix: (source.COOKIE_PATH_PREFIX ?? '').replace(/\/$/, ''),
    cronSecret: source.CRON_SECRET || undefined,
    elevenLabs: source.ELEVENLABS_API_KEY ? { apiKey: source.ELEVENLABS_API_KEY, baseUrl: (source.ELEVENLABS_API_BASE ?? 'https://api.elevenlabs.io').replace(/\/$/, ''), model: source.ELEVENLABS_STT_MODEL ?? 'scribe_v3' } : undefined,
    ai: source.ANTHROPIC_API_KEY || source.ANTHROPIC_AUTH_TOKEN ? { model: source.AI_MODEL ?? 'claude-opus-5-5' } : undefined,
    maxMeetingBytes: Number(source.MAX_MEETING_MB ?? 200) * 1024 * 1024,
    devEmailLinks: source.EMAIL_PROVIDER !== 'smtp' && (source.NODE_ENV !== 'production' || source.DEV_EMAIL_LINKS === 'on'),
  };
}
