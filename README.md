# PixelShine Sales Agent

A standalone, owner-operated LinkedIn publishing console for PixelShine. This repository is independent of sjpt.io.

## Deployment

In Cloudflare Workers & Pages, connect **GitHub repository** `Jitesh-57/pixelshine-sales-agent` and choose:

- **Production branch:** `main`
- **Root directory:** `/` (repository root)
- **Build command:** leave empty
- **Deploy command:** `npx wrangler deploy`
- **Worker name:** `pixelshine-sales-agent`

Cloudflare will use `wrangler.toml` to configure a SQLite-backed Durable Object for storing the LinkedIn access token.

### Required secrets

After deployment, open **Cloudflare → Workers & Pages → pixelshine-sales-agent → Settings → Variables and Secrets** and add these as **encrypted secrets**:

| Secret | Meaning |
| --- | --- |
| `LINKEDIN_CLIENT_ID` | LinkedIn Developer App Client ID |
| `LINKEDIN_CLIENT_SECRET` | LinkedIn Developer App Client Secret |
| `ADMIN_PASSWORD` | Strong private password for the publishing console |
| `SESSION_SECRET` | Cryptographically random string (at least 32 bytes) |

Generate SESSION_SECRET locally, for example `openssl rand -hex 32`. Do not put any secret in source code, screenshots, GitHub issues, or chat. Redeploy if needed after saving secrets.

### Register callback URL

In LinkedIn Developer → your PixelShine Sales Agent app → Auth → Authorized redirect URLs, add the **exact URL**:

`https://YOUR-ASSIGNED-WORKER.workers.dev/auth/callback`

Replace the domain with your **actual** Worker URL. Your LinkedIn app must have Share on LinkedIn and Sign In with LinkedIn using OpenID Connect, and the `w_member_social`, `openid`, `profile`, and `email` scopes.

### Activate

1. Open `https://YOUR-ASSIGNED-WORKER.workers.dev/health` and confirm `configured: true`.
2. Visit the main Worker URL and sign in using ADMIN_PASSWORD.
3. Click **Connect / reconnect LinkedIn**, then authorize your personal LinkedIn account.
4. Publish a carefully reviewed **text-only test post** first.
5. After verifying that, generate a product concept image using ChatGPT, download it, attach it in the console, approve it, and publish.

## Capabilities and limitations

- The Worker uses LinkedIn's Posts and Images APIs; it does **not** have its own AI image generator. Use ChatGPT to make images.
- LinkedIn identity is locked to the first connected account to prevent an unintended account change.
- LinkedIn access tokens expire and require reauthorization.
- Every post is submitted manually after an explicit approval checkbox; there is **no automatic customer outreach**.
- Actual LinkedIn person/company `@mentions` are **not implemented**. Typing `@Brand` in a caption is plain text, not a guaranteed tag.
- The ChatGPT plugin is **not yet connected** to the Worker. It can assist with lead research and drafts, but publishing is currently done through the Worker console.
- Post errors must be checked in LinkedIn before retrying to avoid duplicate publications.
- LinkedIn API version defaults to `202611` and may need periodic updates.

## Security

Admin sessions use signed, expiring HTTP-only cookies. OAuth uses a state cookie. The private Durable Object holds the owner identity and LinkedIn access token. Publishing requires a valid admin session, a same-origin form submission, and manual approval. Strong secrets and Cloudflare access controls are still required in production.

## Developer check

`npm install && npm run check`
