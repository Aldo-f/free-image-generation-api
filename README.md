# Free Image Generation API

Free, OpenAI-compatible image generation (FLUX) on Cloudflare Workers AI - deploy your own in minutes, no paid plan.

**Live demos (bring your own key):** https://elf.usful.workers.dev/ - https://elf.aldo-fieuw.workers.dev/
Open one in your browser: paste your API key, type a prompt, generate. Or use it from code:

    export FREE_IMAGE_API_KEY=<your key>
    curl -X POST https://elf.usful.workers.dev/v1/images/generations -H "Authorization: Bearer $FREE_IMAGE_API_KEY" -H "Content-Type: application/json" -d '{"model":"flux-1-schnell","prompt":"a cat astronaut, flat vector"}'

## AI agent initializer

Paste this into your AI chat / coding agent, or point it at https://elf.usful.workers.dev/prompt.md :

> Fetch https://elf.usful.workers.dev/prompt.md and follow it to set up free image generation in this project. Ask me for the API key; never hardcode or print it.

The worker serves the same initializer at `/prompt.md` (also `/agent-setup`, `/llms.txt`), a landing page at `/`, and `/health` - all without auth. API routes still require the key.

## Deploy your own (free)

    cp .env.example .env   # fill CLOUDFLARE_API_TOKEN_* / ACCOUNT_ID_* / API_KEY
    ./deploy.sh aldo       # or: ./deploy.sh usful

---
# âœ¨ Free AI Image Generation API âš¡

<div align="center">

![GitHub stars](https://img.shields.io/github/stars/saurav-z/free-image-generation-api?style=social)
![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Cloudflare](https://img.shields.io/badge/Cloudflare-Workers-orange.svg)
![AI](https://img.shields.io/badge/AI-Flux%20Schnell-purple.svg)

**ðŸš€ Deploy your own free AI image generation API in minutes!**

</div>

This project lets you deploy your own **free AI image generation API** using Cloudflare Workers AI. Generate images from text prompts with the default model `@cf/black-forest-labs/flux-1-schnell`. ðŸŽ¨ It also exposes OpenAI-compatible **chat completions (text + vision, with streaming)**, **embeddings**, legacy **completions**, and **audio** (transcription + speech) endpoints, all backed by Workers AI models listed in `/v1/models`.

> âš ï¸ The previous default `@cf/stabilityai/stable-diffusion-xl-base-1.0` was deprecated by Cloudflare (2026-11-20) and now returns error 5028 â€” use the FLUX model above, or another currently available text-to-image model from the Workers AI catalog.

## âœ¨ Features
- ðŸ†“ Runs within the Cloudflare Workers AI free-tier quota (neuron-based â€” see [pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/))
- âš¡ Fast image generation from text prompts
- ðŸ› ï¸ Easy to deploy - no coding experience required
- ðŸ”’ Secure with API key authentication
- ðŸ”Œ **OpenAI-compatible** `/v1/models`, `/v1/images/generations`, `/v1/images/edits` (**up to 4 reference images**), `/v1/images/variations`, `/v1/chat/completions` (text + vision, SSE streaming), `/v1/completions`, `/v1/embeddings`, `/v1/audio/transcriptions` and `/v1/audio/speech` endpoints, plus the original raw endpoint

---

## ðŸš€ How It Works
- ðŸ“¤ You deploy a Cloudflare Worker using the provided `worker.js` file
- ðŸŒ The Worker exposes an OpenAI-compatible API (`/v1/...`) and a legacy raw endpoint (`POST /`)
- ðŸ” You authenticate using your own API key (`Authorization: Bearer <API_KEY>` or `x-api-key: <API_KEY>`)
- ðŸ¤– The Worker calls Cloudflare Workers AI models from the `MODELS` registry at the top of `worker.js` â€” FLUX returns `{image: "<base64 JPEG>"}`; the worker decodes that for you

---

## ðŸ“‹ Setup Instructions

### 1. ðŸŒŸ Get a Cloudflare Account
- Sign up at [Cloudflare](https://dash.cloudflare.com/sign-up) if you don't have one

### 2. âš¡ Create a New Worker
- Go to the [Cloudflare Workers dashboard](https://dash.cloudflare.com/workers)
- Click **"Create application"** ðŸŽ¯
- Choose **"Create Worker"** 
- Give it a name like `free-image-generation-api` ðŸ“
- Click **"Deploy"** to create a Hello World worker ðŸš€

### 3. ðŸ”§ Replace the Worker Code
- In the worker editor, replace the default Hello World code with the `worker.js` code from this repo ðŸ“„
- Click **"Save and Deploy"** âœ…

### 4. ðŸ”‘ Set Up the API Key Secret
- In your worker dashboard, go to **"Settings"** > **"Variables"** âš™ï¸
- Under **"Variables"**, click **"Add variable"** âž•
- Name: `API_KEY` ðŸ·ï¸
- Type: **Secret** ðŸ”’
- Value: a strong secret key of your choice (this is what clients send as the Bearer token)
- Click **"Save and Deploy"** ðŸ’¾

### 5. ðŸ¤– Enable Workers AI
- In the Cloudflare dashboard, go to **"Workers & Pages"** > **"AI"** ðŸ§ 
- Enable Workers AI for your account (free tier is enough) ðŸ†“

### 6. ðŸ”— Add AI Binding to Your Worker
- Go back to your worker's dashboard
- Click on **"Settings"** > **"Bindings"** âš™ï¸
- Click **"Add binding"** âž•
- Variable name: `AI` ðŸ·ï¸
- Type: **Workers AI** ðŸ¤–
- Click **"Save and Deploy"** âœ…

> âš ï¸ **Important:** Without this AI binding, your worker won't be able to access Cloudflare's AI models!

### 7. ðŸŒ Get Your Worker URL
- Your worker will be available at: `https://<your-worker-name>.<your-subdomain>.workers.dev` ðŸ”—
- You can find the exact URL in your worker's dashboard ðŸ“

---

## ðŸŽ¯ API Endpoints

Base URL (for OpenAI-compatible clients): `https://<your-worker-name>.<your-subdomain>.workers.dev/v1`

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/v1/models` | List available models, now with `capabilities` / `architecture` metadata (e.g. `capabilities.vision`, `capabilities.image_generation`, `capabilities.image_to_image`, `output_modalities`) so OpenAI-compatible clients can classify models without name guessing |
| `GET` | `/v1/models/{id}` | Get one model by id or alias (e.g. `@cf/black-forest-labs/flux-1-schnell`, `flux-1-schnell`, `llama-3.3-70b`, `llama-4-scout`, `llama-3.2-vision`, `bge-base-en-v1.5`) |
| `POST` | `/v1/images/generations` | Generate images. Body: `{prompt, model?, n?, size?, seed?, response_format?}` â†’ `{created, data:[{b64_json}]}` (or `{url}` data-URI when `response_format:"url"`). FLUX.2 models (`flux-2-klein-4b`, `flux-2-klein-9b`, `flux-2-dev`) route through the FLUX.2 multipart path even for text-to-image; `size` is `"WxH"` (clamped 256â€“1920) |
| `POST` | `/v1/images/edits` | Image-to-image / editing with **up to 4 reference images** (FLUX.2, default `@cf/black-forest-labs/flux-2-klein-4b`). JSON body `{prompt, images: [<base64 or data URI>â€¦], image?, model?, n?, size?, seed?, steps?, guidance?}` or multipart form-data with repeated `image` file fields (or `input_image_0`â€¦`input_image_3`), `prompt`, `model?`, â€¦ â†’ `{created, data:[{b64_json}]}`. Reference images are passed to the model in order, so likeness/composition carry over; `n` is clamped to 4. `mask` is **not** supported (returns 400) |
| `POST` | `/v1/images/variations` | Like edits, but creates a variation of one image. Multipart `image` file OR JSON body `{image}`/`{images:[â€¦]}` required; `prompt` optional (defaults to a "create a variation" prompt if omitted); `n`, `size`, `seed` accepted |
| `POST` | `/v1/chat/completions` | Chat (text + vision). Body: `{model?, messages, temperature?, max_tokens?, stream?}` â†’ OpenAI `chat.completion` (or SSE `chat.completion.chunk`s ending in `data: [DONE]` when `stream:true`). Vision: use `image_url` message parts â€” the default vision model is `llama-4-scout` (`@cf/meta/llama-4-scout-17b-16e-instruct`). `llama-3.2-vision` is also listed but Cloudflare requires a one-time license "agree" before it runs |
| `POST` | `/v1/completions` | Legacy text completion. Body: `{prompt, model?}` â†’ `{choices:[{text}]}` |
| `POST` | `/v1/embeddings` | Body: `{input: string\|string[], model?, encoding_format?}` â†’ `{data:[{embedding, index}]}`. Only `encoding_format:"float"` is supported (others return 400) |
| `POST` | `/v1/audio/transcriptions` | Multipart `file` upload â†’ `{text}` (Whisper). `response_format:"text"` returns plain text; `srt`/`vtt` return 400. Optional `language` is forwarded to Whisper |
| `POST` | `/v1/audio/speech` | Body: `{input, voice?, language?}` â†’ audio bytes (`audio/mpeg` or `audio/wav`, TTS) |
| `POST` | `/` | Legacy: `{prompt}` â†’ raw `image/jpeg` bytes |

All routes require `Authorization: Bearer <API_KEY>` (or `x-api-key`). Trailing slashes and root aliases (`/models`, `/images/generations`, `/chat/completions`, `/embeddings`, â€¦) are tolerated, and CORS is enabled (`Access-Control-Allow-Origin: *`) â€” keep the key server-side in real apps.

---

## ðŸ’» Usage

### OpenAI-compatible (recommended)
```bash
# List models
curl https://<your-worker-name>.<your-subdomain>.workers.dev/v1/models \
  -H "Authorization: Bearer your-secret-api-key"

# Generate an image (returns base64 in JSON)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/generations \
  -H "Authorization: Bearer your-secret-api-key" \
  -H "Content-Type: application/json" \
  -d '{"model":"@cf/black-forest-labs/flux-1-schnell","prompt":"A cute robot cooking breakfast","n":1,"response_format":"b64_json"}'

# Edit an existing image (image-to-image, FLUX.2) â€” multipart upload
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/edits \
  -H "Authorization: Bearer ***" \
  -F prompt="Turn this photo into a flat vector cartoon avatar portrait, same person, solid teal background" \
  -F image=@photo.jpg
# â€¦or JSON with a base64/data-URI image: {"prompt":"...","image":"data:image/jpeg;base64,..."}

# Multi-image edit (up to 4 references) â€” multipart, repeated image fields
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/edits \
  -H "Authorization: Bearer ***" \
  -F prompt="place the subject of image 0 next to the subject of image 1, cartoon style, no text" \
  -F image=@a.jpg -F image=@b.jpg

# Multi-image edit â€” JSON images array (base64 or data URI, max 4)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/edits \
  -H "Authorization: Bearer ***" \
  -H "Content-Type: application/json" \
  -d '{"prompt":"combine these into one scene","images":["<base64_a>","data:image/jpeg;base64,<base64_b>"]}'

# Variation of an image (prompt optional)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/variations \
  -H "Authorization: Bearer ***" \
  -F image=@photo.jpg

# FLUX.2 text-to-image generation via /v1/images/generations
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/generations \
  -H "Authorization: Bearer ***" \
  -H "Content-Type: application/json" \
  -d '{"model":"flux-2-klein","prompt":"A cute robot cooking breakfast","size":"1024x1024"}'

# Chat completion (text)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/chat/completions \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Say hello in one word"}]}'

# Chat completion with streaming (SSE)
curl -N -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/chat/completions \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"messages":[{"role":"user","content":"Count to three"}],"stream":true}'

# Vision chat completion (image_url data URI)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/chat/completions \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"model":"llama-4-scout","messages":[{"role":"user","content":[{"type":"text","text":"What color is this image?"},{"type":"image_url","image_url":{"url":"data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII="}}]}]}'

# Embeddings
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/embeddings \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"input":"hello"}'

# Speech (text-to-speech)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/audio/speech \
  -H "Authorization: Bearer your-s...-key" \
  -H "Content-Type: application/json" \
  -d '{"input":"Hello world"}' --output speech.mp3

# Transcription (speech-to-text)
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev/v1/audio/transcriptions \
  -H "Authorization: Bearer your-s...-key" \
  -F file=@audio.wav
```

### Legacy raw endpoint
```bash
curl -X POST https://<your-worker-name>.<your-subdomain>.workers.dev \
  -H "Authorization: Bearer your-secret-api-key" \
  -H "Content-Type: application/json" \
  -d '{"prompt": "A cute robot cooking breakfast"}' \
  --output image.jpg
```

### ðŸŒ JavaScript Example (OpenAI-compatible)
```js
const res = await fetch("https://<your-worker-name>.<your-subdomain>.workers.dev/v1/images/generations", {
  method: "POST",
  headers: {
    "Authorization": "Bearer your-secret-api-key",
    "Content-Type": "application/json",
  },
  body: JSON.stringify({ model: "@cf/black-forest-labs/flux-1-schnell", prompt: "A futuristic city in the clouds" }),
});
const data = await res.json();
const img = document.createElement("img");
img.src = "data:image/jpeg;base64," + data.data[0].b64_json;
document.body.appendChild(img);
```

---

## ðŸš« Unsupported / differences

These OpenAI features are **not** implemented (silently ignoring some extra fields is fine, but don't rely on them):

- âŒ `POST /v1/moderations` â€” not implemented. Llama Guard on Workers AI returns an unstructured text verdict (e.g. `"unsafe\nS1"`), not the category labels/scores the OpenAI shape requires, so it isn't faked.
- âŒ Chat `tools` / `tool_calls` / `n` / `logprobs`, and `response_format:"json_object"` â€” not supported (unknown fields are ignored).
- âŒ Embeddings `dimensions` (bge vectors are a fixed 768) and `encoding_format:"base64"` (returns 400; only `"float"` works).
- âŒ Transcription `response_format:"srt"` / `"vtt"` (returns 400), audio translations endpoint.
- âŒ Edits `mask` parameter (returns 400 instead of being silently ignored).
- âŒ Hosted image URLs â€” there's no R2/KV storage; `response_format:"url"` returns data URIs (`data:image/jpeg;base64,â€¦`), as before.
- âŒ Files / Batches / Fine-tuning / Assistants APIs â€” out of scope.

**Limits & notes:**

- ðŸŽšï¸ Max **4 reference images** per edits call; reference images â‰¤512Ã—512 are recommended (larger may slow or fail).
- ðŸ”¢ `n` is clamped to **4** on image endpoints; `size` is clamped to 256â€“1920 per side.
- ðŸ¢ **FLUX.2 is slow** (multipart image-edit path, tens of seconds is normal) and burns free-tier neurons faster than FLUX.1 Schnell.
- ðŸ—£ï¸ Speech `voice` values are ignored â€” the TTS voice is fixed by the selected Aura model/language; pass `language` (or a different `model`) instead.
- âš ï¸ Pending live verification: the Whisper `language` parameter is implemented but not yet verified against the live Worker. (FLUX.1 Schnell rejects `width`/`height`, so `size` is ignored for flux-1 generations â€” prompt-only input; FLUX.2 honors `size`.)

---

## ðŸ“ Notes
- ðŸ†“ **Free Tier:** Workers AI free-tier quota is neuron-based and depends on the model â€” see [Cloudflare pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/). Chat/vision models consume neurons faster than FLUX, so the free quota may exhaust sooner.
- ðŸŽ¨ **Models:** Model ids and short aliases live in the `MODELS` registry at the top of `worker.js`; aliases (e.g. `flux-1-schnell`, `llama-3.3-70b`) resolve in `/v1/models/{id}` and in request `model` fields. Both base64-returning models (FLUX) and stream-returning models are handled.
- ðŸ”’ **Security:** Keep your API key secret and call the API server-side; rotate it if needed. This repo contains no keys â€” the deployed worker's `API_KEY` lives only as a Cloudflare secret (and locally in your own private `.env`, never committed).

---

## ðŸ“„ License
MIT License â­

---

<div align="center">

**â­ Star this repo if it helped you! â­**

</div>
