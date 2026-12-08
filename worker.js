// Free image generation API (Cloudflare Workers AI)
//
// Routes:
//   POST /                          legacy: {prompt} -> JPEG bytes
//   GET  /v1/models                 OpenAI-compatible model list
//   POST /v1/images/generations     OpenAI-compatible: {prompt, model?, n?, response_format?}
//                                   -> {created, data:[{b64_json}]} (or {url: data-uri} if response_format="url")
//
// Auth: Authorization: Bearer <API_KEY>  (or x-api-key: <API_KEY>)

const MODEL = "@cf/black-forest-labs/flux-1-schnell";

const CORS = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type, x-api-key",
};

export default {
    async fetch(request, env) {
        const url = new URL(request.url);

        // Normalize path: tolerate trailing slash, doubled /v1/v1, and root-level aliases
        // (some OpenAI-compatible clients/backends append /models or /v1/models to varying base URLs)
        let path = url.pathname;
        if (path.length > 1) path = path.replace(/\/+$/, "");
        path = path.replace(/^\/v1\/v1(\/|$)/, "/v1$1");
        if (path === "/models") path = "/v1/models";
        if (path.startsWith("/models/")) path = "/v1/models/" + path.slice("/models/".length);
        if (path === "/images/generations") path = "/v1/images/generations";
        url.pathname = path;

        if (request.method === "OPTIONS") {
            return new Response(null, { status: 204, headers: CORS });
        }

        if (!env.API_KEY) {
            return jsonError("Server API_KEY is not configured", 500);
        }

        const auth = request.headers.get("Authorization") || "";
        const apiKeyHeader = request.headers.get("x-api-key") || "";
        if (auth !== `Bearer ${env.API_KEY}` && apiKeyHeader !== env.API_KEY) {
            return jsonError("Unauthorized", 401);
        }

        try {
            if (request.method === "GET" && url.pathname === "/v1/models") {
                return json({
                    object: "list",
                    data: [
                        {
                            id: MODEL,
                            object: "model",
                            created: Math.floor(Date.now() / 1000),
                            owned_by: "cloudflare-workers-ai",
                        },
                    ],
                });
            }

            const modelMatch = url.pathname.match(/^\/v1\/models\/(.+)$/);
            if (request.method === "GET" && modelMatch) {
                const id = decodeURIComponent(modelMatch[1]);
                if (id === MODEL || id === "flux-1-schnell") {
                    return json({ id: MODEL, object: "model", owned_by: "cloudflare-workers-ai" });
                }
                return jsonError(`Model not found: ${id}`, 404);
            }

            if (request.method === "POST" && url.pathname === "/v1/images/generations") {
                const body = await request.json().catch(() => ({}));
                const prompt = body.prompt;
                if (typeof prompt !== "string" || !prompt.trim()) {
                    return jsonError("Prompt is required", 400);
                }
                const n = Math.min(4, Math.max(1, parseInt(body.n, 10) || 1));
                const data = [];
                for (let i = 0; i < n; i++) {
                    const img = await generateImage(env, prompt);
                    if (body.response_format === "url") {
                        data.push({ url: `data:image/jpeg;base64,${img.base64}` });
                    } else {
                        data.push({ b64_json: img.base64 });
                    }
                }
                return json({ created: Math.floor(Date.now() / 1000), data });
            }

            if (request.method === "POST" && url.pathname === "/") {
                const body = await request.json().catch(() => ({}));
                if (!body.prompt) return json({ error: "Prompt is required" }, 400);
                const img = await generateImage(env, body.prompt);
                return new Response(img.bytes, {
                    headers: { "Content-Type": "image/jpeg", ...CORS },
                });
            }

            if (request.method === "GET" && url.pathname === "/") {
                return json({
                    service: "free-image-generation-api",
                    model: MODEL,
                    endpoints: {
                        models: "/v1/models",
                        images_generations: "/v1/images/generations",
                    },
                });
            }

            return jsonError("Not found", 404);
        } catch (err) {
            return jsonError(`Failed to generate image: ${err.message}`, 500);
        }
    },
};

async function generateImage(env, prompt) {
    const result = await env.AI.run(MODEL, { prompt });

    // Flux models return { image: "<base64 JPEG>" }
    if (result && typeof result.image === "string") {
        const base64 = result.image.replace(/\s/g, "");
        const binaryString = atob(base64);
        const bytes = Uint8Array.from(binaryString, (c) => c.codePointAt(0));
        return { bytes, base64 };
    }

    // Stream/binary-returning models
    const buf = result instanceof ArrayBuffer
        ? result
        : await new Response(result).arrayBuffer();
    const bytes = new Uint8Array(buf);
    return { bytes, base64: toBase64(bytes) };
}

function toBase64(bytes) {
    let binary = "";
    const chunk = 0x8000;
    for (let i = 0; i < bytes.length; i += chunk) {
        binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(binary);
}

function json(data, status = 200) {
    return new Response(JSON.stringify(data), {
        status,
        headers: { "Content-Type": "application/json", ...CORS },
    });
}

function jsonError(message, status) {
    return json({ error: { message, type: status >= 500 ? "server_error" : "invalid_request_error", code: status } }, status);
}
