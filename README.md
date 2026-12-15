# ClipSpark

ClipSpark is a GitHub Pages site with an optional video-generation API. The API key must only be stored as a Cloudflare Worker secret, never in `index.html`.

## Enable video generation

The site uses Replicate's `minimax/video-01` model through a Cloudflare Worker. Replicate may charge for generated videos; check its current pricing and set a low spending limit before enabling generation. The Worker limits each IP address to one generation per minute.

1. Create a Replicate account and copy an API token from its account settings.
2. Install Node.js, then in a terminal run:

   ```sh
   cd worker
   npx wrangler login
   npx wrangler secret put REPLICATE_API_TOKEN
   npx wrangler deploy
   ```

   Paste the token only into the Wrangler prompt. Do not put it in a source file or share it in chat.
3. After deployment, Wrangler prints the Worker URL, such as `https://clipspark-video-api.<your-account>.workers.dev`. In `index.html`, replace `https://YOUR-WORKER-SUBDOMAIN.workers.dev` in `API_BASE_URL` with that URL.
4. Commit and push the change to `main`. GitHub Pages will publish the updated site. The Worker is configured to accept requests only from this site's GitHub Pages origin.

Status checks are limited to 60 per IP address per minute. These per-IP limits are basic abuse protection, not a guarantee against unexpected provider charges. Generated video URLs are provided by Replicate and follow that provider's availability and retention policies.
