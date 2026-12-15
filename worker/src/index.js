const jsonHeaders = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
};

function jsonResponse(body, status, origin) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...jsonHeaders,
      "Access-Control-Allow-Origin": origin,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
      "Vary": "Origin",
    },
  });
}

function errorResponse(message, status, origin) {
  return jsonResponse({ error: message }, status, origin);
}

function getClientKey(request) {
  return request.headers.get("CF-Connecting-IP") || "unknown";
}

async function handleCreate(request, env, origin) {
  const rate = await env.CREATE_LIMITER.limit({ key: getClientKey(request) });
  if (!rate.success) return errorResponse("Too many video requests. Try again in a minute.", 429, origin);
  if (!env.REPLICATE_API_TOKEN) return errorResponse("The video provider is not configured.", 503, origin);

  let body;
  try {
    body = await request.json();
  } catch {
    return errorResponse("Request body must be valid JSON.", 400, origin);
  }

  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";
  const style = typeof body.style === "string" ? body.style : "";
  const length = typeof body.length === "string" ? body.length : "";
  const allowedStyles = new Set(["Cinematic", "Cartoon", "Anime-inspired", "Dreamlike", "Realistic"]);
  const allowedLengths = new Set(["5 seconds", "10 seconds", "15 seconds"]);

  if (!prompt || prompt.length > 500) {
    return errorResponse("Enter a video idea between 1 and 500 characters.", 400, origin);
  }
  if (!allowedStyles.has(style) || !allowedLengths.has(length)) {
    return errorResponse("Choose a valid video style and length.", 400, origin);
  }

  const providerResponse = await fetch("https://api.replicate.com/v1/models/minimax/video-01/predictions", {
    method: "POST",
    headers: {
      "Authorization": `Token ${env.REPLICATE_API_TOKEN}`,
      "Content-Type": "application/json",
      "Prefer": "wait=5",
    },
    body: JSON.stringify({
      input: {
        prompt: `${prompt}\nStyle: ${style}. Desired duration: ${length}.`,
      },
    }),
  });

  const prediction = await providerResponse.json().catch(() => ({}));
  if (!providerResponse.ok) {
    return errorResponse(prediction.detail || "The video provider could not start a generation.", 502, origin);
  }
  if (typeof prediction.id !== "string" || typeof prediction.status !== "string") {
    return errorResponse("The video provider returned an invalid response.", 502, origin);
  }

  return jsonResponse({
    id: prediction.id,
    status: prediction.status,
    output: prediction.output ?? null,
    error: prediction.error ?? null,
  }, 200, origin);
}

async function handleStatus(request, env, origin, id) {
  const rate = await env.STATUS_LIMITER.limit({ key: getClientKey(request) });
  if (!rate.success) return errorResponse("Too many status checks. Try again shortly.", 429, origin);
  if (!env.REPLICATE_API_TOKEN) return errorResponse("The video provider is not configured.", 503, origin);
  if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) return errorResponse("Invalid video job ID.", 400, origin);

  const providerResponse = await fetch(`https://api.replicate.com/v1/predictions/${encodeURIComponent(id)}`, {
    headers: { "Authorization": `Token ${env.REPLICATE_API_TOKEN}` },
  });
  const prediction = await providerResponse.json().catch(() => ({}));
  if (!providerResponse.ok) {
    return errorResponse(prediction.detail || "Could not retrieve video status.", 502, origin);
  }
  if (typeof prediction.status !== "string") {
    return errorResponse("The video provider returned an invalid status.", 502, origin);
  }

  return jsonResponse({
    status: prediction.status,
    output: prediction.output ?? null,
    error: prediction.error ?? null,
  }, 200, origin);
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin");
    if (!origin || origin !== env.ALLOWED_ORIGIN) {
      return errorResponse("This website is not allowed to use the video service.", 403, env.ALLOWED_ORIGIN);
    }

    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": env.ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin",
        },
      });
    }

    const url = new URL(request.url);
    if (url.pathname === "/api/videos" && request.method === "POST") {
      return handleCreate(request, env, origin);
    }
    const statusMatch = url.pathname.match(/^\/api\/videos\/([^/]+)$/);
    if (statusMatch && request.method === "GET") {
      return handleStatus(request, env, origin, statusMatch[1]);
    }
    return errorResponse("Not found.", 404, origin);
  },
};
