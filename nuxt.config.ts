// https://nuxt.com/docs/api/configuration/nuxt-config
import { defineNuxtConfig } from 'nuxt/config'
import { execSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'

const siteUrl = process.env.NUXT_PUBLIC_SITE_URL || 'https://verbatims.cc'
const normalizedSiteUrl = siteUrl.endsWith('/') ? siteUrl.slice(0, -1) : siteUrl
const defaultOgImage = `${normalizedSiteUrl}/api/og/default.png?v=fraunces-tagline-v7`
const projectRoot = dirname(fileURLToPath(import.meta.url))
const useLocalDatabase = process.env.NUXT_HUB_LOCAL_DB === '1'
const sessionCookieName = process.env.NUXT_SESSION_NAME || (
  process.env.NODE_ENV === 'development' ? 'verbatims-dev-session' : 'nuxt-session'
)
const testDatabaseUrl = process.env.NUXT_TEST_DB_PATH
  ? `file:${process.env.NUXT_TEST_DB_PATH}`
  : 'file:.data/db/sqlite.db'

export default defineNuxtConfig({
  compatibilityDate: '2025-12-31',
  devtools: { enabled: false },

  app: {
    head: {
      title: 'Verbatims - Modern Quotes Service',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'Discover inspiring quotes from films, books, games, and more. Verbatims is a comprehensive, user-generated quotes database.' },

        // Open Graph / Facebook
        { property: 'og:type', content: 'website' },
        { property: 'og:site_name', content: 'Verbatims' },
        { property: 'og:title', content: 'Verbatims - Modern Quotes Service' },
        { property: 'og:description', content: 'Discover inspiring quotes from films, books, games, and more. A comprehensive, user-generated quotes database with moderation capabilities.' },
        { property: 'og:image', content: defaultOgImage },
        { property: 'og:image:width', content: '1200' },
        { property: 'og:image:height', content: '630' },
        { property: 'og:url', content: 'https://verbatims.cc' },
        { property: 'og:locale', content: 'en_US' },
        { property: 'og:locale:alternate', content: 'fr_FR' },
        { property: 'og:locale:alternate', content: 'la_VA' },

        // Twitter Card
        { name: 'twitter:card', content: 'summary_large_image' },
        { name: 'twitter:title', content: 'Verbatims - Modern Quotes Service' },
        { name: 'twitter:description', content: 'Discover inspiring quotes from films, books, games, and more. A comprehensive, user-generated quotes database with moderation capabilities.' },
        { name: 'twitter:image', content: defaultOgImage },

        // Additional meta tags
        { name: 'theme-color', content: '#0BA6DF' },

        // Search engine verification (set via env vars)
        ...(process.env.NUXT_PUBLIC_GSC_VERIFICATION ? [{ name: 'google-site-verification', content: process.env.NUXT_PUBLIC_GSC_VERIFICATION }] : []),
        ...(process.env.NUXT_PUBLIC_BING_VERIFICATION ? [{ name: 'msvalidate.01', content: process.env.NUXT_PUBLIC_BING_VERIFICATION }] : [])
      ],
      link: [
        { rel: 'icon', type: 'image/x-icon', href: '/favicon.ico' },
        { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
        { rel: 'manifest', href: '/manifest.json' },
        { rel: 'canonical', href: 'https://verbatims.cc' }
      ]
    }
  },

  modules: [
    '@nuxt/image',
    '@nuxt/test-utils',
    '@pinia/nuxt',
    '@nuxthub/core',
    'nuxt-auth-utils',
    '@una-ui/nuxt',
    '@vueuse/nuxt',
    '@nuxtjs/sitemap',
    'nuxt-i18n-micro',
  ],

  site: {
    url: normalizedSiteUrl,
    name: 'Verbatims',
  },

  i18n: {
    locales: [
      { code: 'en', iso: 'en-US', dir: 'ltr', displayName: 'English' },
      { code: 'fr', iso: 'fr-FR', dir: 'ltr', displayName: 'Français' },
    ],
    defaultLocale: 'en',
    strategy: 'no_prefix',
    translationDir: 'locales',
    localeCookie: 'verbatims-locale',
    autoDetectLanguage: true,
    meta: true,
    redirects: false,
    translationPayloads: {
      mode: 'source',
      prerenderRoutes: false,
    },
  },

  typescript: {
    strict: false,
    tsConfig: {
      compilerOptions: {
        noImplicitAny: true,
        strictNullChecks: true
      }
    }
  },

  experimental: {
    // Use Nuxt's compiled route tree instead of Nitro's route-union matcher.
    routeTypedFetch: true,
  },

  hub: {
    blob: true,
    cache: true,
    db: {
      dialect: 'sqlite',
      // Keep local development on the same file-backed database as Drizzle Kit.
      // Cloudflare production still resolves this to the D1 driver at build time.
      driver: 'libsql',
      connection: {
        // E2E tests use an isolated SQLite file; local development keeps its regular database.
        url: testDatabaseUrl,
      },
      applyMigrationsDuringDev: false,
      applyMigrationsDuringBuild: false,
    },
    kv: true,
  },

  nitro: {
    // NuxtHub's prepare command otherwise resolves the Cloudflare preset to D1,
    // even for local migration commands. The local wrapper opts into node-server
    // so prepare and the runtime use the same file-backed libsql database.
    preset: useLocalDatabase ? 'node-server' : 'cloudflare-module',
    experimental: {
      wasm: true,
      tasks: true,
      openAPI: true,
    },
    openAPI: {
      meta: {
        title: 'Verbatims API',
        description: 'Public API for browsing and managing quotes, authors, references, collections, and the social queue.\n\nAuthentication: most endpoints require an API key via `Authorization: Bearer vbt_xxx` header.\n\nPermissions: each API key has a set of permissions (`read`, `write:quotes`, `write:authors`, `write:references`, `write:collections`, `social:read`, `social:write`, or `*` for all). Write operations on authors and references require the key owner to be a moderator or admin. Social queue endpoints require a moderator or admin key with `social:read`/`social:write`.',
        version: computeVersion(),
      },
      production: 'runtime',
      ui: {
        swagger: false,
      },
    },
    rollupConfig: {
      external: [/^@react-email/]
    },
    scheduledTasks: {
      // Remove abandoned, unsaved theme image uploads every six hours.
      '0 */6 * * *': ['themes:cleanup-staged-images'],
      // Review unreferenced image uploads older than 90 days every Monday at 05:00 UTC.
      '0 5 * * MON': ['images:cleanup-uploads'],
      // Repair abandoned posts every 30 minutes.
      '*/30 * * * *': ['social:reconcile'],
      // Prepare queued social images every three hours; publication runs can also prepare on demand.
      '0 */3 * * *': ['social:prepare-media'],
      // Refill active quote queues at 08:00 Europe/Paris, before the 08:08 post; the task filters the inactive UTC offset.
      '0 6 * * *': ['social:replenish'],
      '0 7 * * *': ['social:replenish', 'quote-audit:run'],
      // 08:08 Europe/Paris during daylight saving time (UTC+2)
      '8 6 * * *': ['social:autopost'],
      // 08:08 Europe/Paris during standard time (UTC+1)
      '8 7 * * *': ['social:autopost'],
      // Publish the weekly portrait/work lane at 16:08 Europe/Paris (the opposite UTC candidate is filtered in code).
      '8 14 * * 1,3,5': ['social:autopost-spotlights'],
      '8 15 * * 1,3,5': ['social:autopost-spotlights'],
      // Theme announcements are enqueued only on launch and published at the next afternoon slot.
      '8 14 * * *': ['social:autopost-themes'],
      '8 15 * * *': ['social:autopost-themes'],
      // Prepare the next three Monday/Wednesday/Friday afternoon spotlights on Sunday.
      '0 15 * * SUN': ['social:replenish-spotlights'],
      // Daily, enqueue authors and references that should be reverified.
      '18 4 * * *': ['enrichment:schedule'],
      // Every 4 hours, process queued enrichment jobs into preview proposals.
      '48 */4 * * *': ['enrichment:process'],
      // Check at 09:00 Europe/Paris in both UTC offsets; the task filters out the inactive offset.
      '0 8 * * *': ['quote-audit:run'],
    },
    ignore: ['scripts/**'],
    alias: {
      '~/server': resolve(projectRoot, 'server'),
      '~/shared': resolve(projectRoot, 'shared')
    }
  },

  css: ['@dayflow/blossom-color-picker/styles.css'],

  // Keep this limited to integrations used by active server-side features.
  runtimeConfig: {
    session: {
      name: sessionCookieName,
      password: process.env.NUXT_SESSION_PASSWORD || '',
    },

    // Private keys (only available on server-side)
    authSecret: process.env.NUXT_AUTH_SECRET,

    // OAuth provider credentials
    oauth: {
      github: {
        clientId: process.env.NUXT_OAUTH_GITHUB_CLIENT_ID || '',
        clientSecret: process.env.NUXT_OAUTH_GITHUB_CLIENT_SECRET || '',
      },
      google: {
        clientId: process.env.NUXT_OAUTH_GOOGLE_CLIENT_ID || '',
        clientSecret: process.env.NUXT_OAUTH_GOOGLE_CLIENT_SECRET || '',
      },
    },
    francisApiKey: process.env.NUXT_FRANCIS_API_KEY || '',
    francisApiUrl: process.env.NUXT_FRANCIS_API_URL || 'https://francis.verbatims.cc',
    xPostEnabled: process.env.NUXT_X_POST_ENABLED || 'true',
    xPostAccessToken: process.env.NUXT_X_POST_ACCESS_TOKEN || process.env.NUXT_X_POST_BEARER_TOKEN || '',
    xPostOauth1ConsumerKey: process.env.NUXT_X_POST_OAUTH1_CONSUMER_KEY || '',
    xPostOauth1ConsumerSecret: process.env.NUXT_X_POST_OAUTH1_CONSUMER_SECRET || '',
    xPostOauth1AccessToken: process.env.NUXT_X_POST_OAUTH1_ACCESS_TOKEN || '',
    xPostOauth1AccessTokenSecret: process.env.NUXT_X_POST_OAUTH1_ACCESS_TOKEN_SECRET || '',
    xPostRequireMedia: process.env.NUXT_X_POST_REQUIRE_MEDIA || 'false',
    blueskyPostEnabled: process.env.NUXT_BLUESKY_POST_ENABLED || 'true',
    blueskyPostService: process.env.NUXT_BLUESKY_POST_SERVICE || 'https://bsky.social',
    blueskyPostIdentifier: process.env.NUXT_BLUESKY_POST_IDENTIFIER || '',
    blueskyPostPassword: process.env.NUXT_BLUESKY_POST_PASSWORD || '',
    instagramPostEnabled: process.env.NUXT_INSTAGRAM_POST_ENABLED || 'false',
    instagramPostBaseUrl: process.env.NUXT_INSTAGRAM_POST_BASE_URL || 'https://graph.facebook.com',
    instagramPostApiVersion: process.env.NUXT_INSTAGRAM_POST_API_VERSION || 'v24.0',
    instagramPostAccessToken: process.env.NUXT_INSTAGRAM_POST_ACCESS_TOKEN || '',
    instagramPostIgUserId: process.env.NUXT_INSTAGRAM_POST_IG_USER_ID || '',
    instagramPostHashtags: process.env.NUXT_INSTAGRAM_POST_HASHTAGS || '#quotes #inspiration #verbatims',
    instagramPostPollIntervalMs: process.env.NUXT_INSTAGRAM_POST_POLL_INTERVAL_MS || '5000',
    instagramPostPollTimeoutMs: process.env.NUXT_INSTAGRAM_POST_POLL_TIMEOUT_MS || '300000',
    threadsPostEnabled: process.env.NUXT_THREADS_POST_ENABLED || 'false',
    threadsPostBaseUrl: process.env.NUXT_THREADS_POST_BASE_URL || 'https://graph.threads.net',
    threadsPostApiVersion: process.env.NUXT_THREADS_POST_API_VERSION || 'v1.0',
    threadsPostAccessToken: process.env.NUXT_THREADS_POST_ACCESS_TOKEN || '',
    threadsPostUserId: process.env.NUXT_THREADS_POST_USER_ID || '',
    threadsPostPollIntervalMs: process.env.NUXT_THREADS_POST_POLL_INTERVAL_MS || '4000',
    threadsPostPollTimeoutMs: process.env.NUXT_THREADS_POST_POLL_TIMEOUT_MS || '120000',
    facebookPostEnabled: process.env.NUXT_FACEBOOK_POST_ENABLED || 'false',
    facebookPostBaseUrl: process.env.NUXT_FACEBOOK_POST_BASE_URL || 'https://graph.facebook.com',
    facebookPostApiVersion: process.env.NUXT_FACEBOOK_POST_API_VERSION || 'v24.0',
    facebookPostAccessToken: process.env.NUXT_FACEBOOK_POST_ACCESS_TOKEN || '',
    facebookPostPageId: process.env.NUXT_FACEBOOK_POST_PAGE_ID || '',
    pinterestPostEnabled: process.env.NUXT_PINTEREST_POST_ENABLED || 'false',
    pinterestPostBaseUrl: process.env.NUXT_PINTEREST_POST_BASE_URL ?? 'https://api-sandbox.pinterest.com',
    pinterestPostApiVersion: process.env.NUXT_PINTEREST_POST_API_VERSION || 'v5',
    pinterestPostAccessToken: process.env.NUXT_PINTEREST_POST_ACCESS_TOKEN || '',
    pinterestPostBoardId: process.env.NUXT_PINTEREST_POST_BOARD_ID || '',
    socialDailyTimezone: process.env.NUXT_SOCIAL_DAILY_TIMEZONE || 'Europe/Paris',
    socialDailyTime: process.env.NUXT_SOCIAL_DAILY_TIME || '08:08',
    dataVerificationCronEnabled: process.env.NUXT_DATA_VERIFICATION_CRON_ENABLED || 'true',
    dataVerificationProcessEnabled: process.env.NUXT_DATA_VERIFICATION_PROCESS_ENABLED || 'true',
    dataVerificationBatchSize: process.env.NUXT_DATA_VERIFICATION_BATCH_SIZE || '25',
    dataVerificationProcessBatchSize: process.env.NUXT_DATA_VERIFICATION_PROCESS_BATCH_SIZE || '3',
    dataVerificationAuthorStaleDays: process.env.NUXT_DATA_VERIFICATION_AUTHOR_STALE_DAYS || '180',
    dataVerificationReferenceStaleDays: process.env.NUXT_DATA_VERIFICATION_REFERENCE_STALE_DAYS || '365',
    dataVerificationReviewGraceDays: process.env.NUXT_DATA_VERIFICATION_REVIEW_GRACE_DAYS || '14',
    emailFromAddress: process.env.NUXT_EMAIL_FROM_ADDRESS || 'Verbatims <noreply@verbatims.cc>',

    // Public keys (exposed to client-side)
    public: {
      sessionCookieName,
      authUrl: process.env.NUXT_AUTH_ORIGIN || 'http://localhost:3000',
      // Injected at build time; used in UI (About, header, footer)
      appVersion: computeVersion(),
      siteUrl: process.env.NUXT_PUBLIC_SITE_URL || 'https://verbatims.cc',
      // Bump to invalidate all previously rendered OG images
      ogStyleVersion: process.env.NUXT_PUBLIC_OG_STYLE_VERSION || '2',
      // Search engine verification (leave empty to skip)
      gscVerification: process.env.NUXT_PUBLIC_GSC_VERIFICATION || '',
      bingVerification: process.env.NUXT_PUBLIC_BING_VERIFICATION || ''
    }
  },

  sitemap: {
    sources: [
      '/api/_sitemap-urls'
    ],
    exclude: [
      '/admin/**',
      '/dashboard/**',
      '/login',
      '/signup',
      '/onboarding/**',
      '/api/**'
    ],
    defaults: {
      changefreq: 'weekly',
      priority: 0.5
    }
  },

  routeRules: {
    '/sponsor': { redirect: { to: '/', statusCode: 301 } },
    '/sponsor/**': { redirect: { to: '/', statusCode: 301 } },
    '/dashboard/sponsors': { redirect: { to: '/dashboard', statusCode: 301 } },
    '/dashboard/sponsors/**': { redirect: { to: '/dashboard', statusCode: 301 } },
    '/admin/sponsors': { redirect: { to: '/admin', statusCode: 301 } },
    '/admin/sponsors/**': { redirect: { to: '/admin', statusCode: 301 } },
    '/admin/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/dashboard/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/login': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/signup': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/onboarding/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/api/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    '/about': process.env.NODE_ENV === 'development' ? {} : { swr: 3600 },
    '/terms': process.env.NODE_ENV === 'development' ? {} : { swr: 86400 },
    '/privacy': process.env.NODE_ENV === 'development' ? {} : { swr: 86400 },
    '/presskit/**': { swr: 86400 }
  },  // Image optimization
  image: {
    provider: 'cloudflare',
    cloudflare: {
      baseURL: 'https://verbatims.cc'
    }
  },

  unocss: {
    preflight: true,
    shortcuts: {
      'z-layer-page': 'z-[var(--z-layer-page)]',
      'z-layer-local': 'z-[var(--z-layer-local)]',
      'z-layer-sticky': 'z-[var(--z-layer-sticky)]',
      'z-layer-page-scrim': 'z-[var(--z-layer-page-scrim)]',
      'z-layer-app-chrome': 'z-[var(--z-layer-app-chrome)]',
      'z-layer-popover': 'z-[var(--z-layer-popover)]',
      'z-layer-modal-scrim': 'z-[var(--z-layer-modal-scrim)]',
      'z-layer-modal-chrome': 'z-[var(--z-layer-modal-chrome)]',
      'z-layer-modal-panel': 'z-[var(--z-layer-modal-panel)]',
      'z-layer-panel-popover': 'z-[var(--z-layer-panel-popover)]',
      'z-layer-notifications': 'z-[var(--z-layer-notifications)]',
      'z-layer-accessibility': 'z-[var(--z-layer-accessibility)]',
    },
    icons: {
      scale: 1.0,
      extraProperties: {
        "display": "inline-block",
        "vertical-align": "middle",
      },
    },
    theme: {
      colors: {
        primary: {
          DEFAULT: '#3C82F6',
          50: '#E6F2FA',
          100: '#C3E4F5',
          200: '#99D1F0',
          300: '#66BFFB',
          400: '#34AEEF',
          500: '#3C82F6',
          600: '#0D89C8',
          700: '#007AAD',
          800: '#006488',
          900: '#004D66',
        },
        secondary: {
          DEFAULT: '#FAA533',
          50: '#FFF3E6',
          100: '#FEE0B8',
          200: '#FDC78A',
          300: '#FDB15A',
          400: '#FF9A1F',
          500: '#FAA533',
          600: '#E88C00',
          700: '#B84217',
          800: '#993715',
          900: '#7A2C12',
        },
      },
    },
  },
  una: {
    // switched prefix from U -> N so Una UI components become <N...>
    // (we also remove the explicit NIcon alias later to avoid a naming collision)
    prefix: "N",
    themeable: true,
  },

  vite: {
    server: {
      allowedHosts: [
        'brakes-stored-scene-launch.trycloudflare.com',
        'reference-fig-knowing-mortgages.trycloudflare.com'
      ]
    },
    ssr: {
      noExternal: ['@dayflow/blossom-color-picker', '@dayflow/blossom-color-picker-vue'],
    },
  },

  components: {
    global: true,
    dirs: [
      {
        path: '~/components',
        global: true
      }
    ]
  },

  // Component aliases for automatic resolution
  // NOTE: removed the explicit `NIcon` alias because Una UI will supply `NIcon`
  // after switching the prefix to `N`. If you need a local app-specific icon
  // component, create a different name (e.g. `AppIcon`) to avoid collision.
})

function computeVersion(): string {
  // Prefer latest git tag like v1.2.3; fallback to package.json version
  try {
    const tag = execSync("git describe --tags --match 'v[0-9]*.[0-9]*.[0-9]*' --abbrev=0", {
      stdio: ['ignore', 'pipe', 'ignore']
    }).toString().trim()
    return tag.replace(/^v/, '');
  } catch {}

  try {
    const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8') as unknown as string)
    return pkg.version || '0.0.0'
  } catch {}

  return '0.0.0'
}
