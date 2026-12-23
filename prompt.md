# Free Image Generation API - agent setup

Fetch the live initializer from your deployment: https://<your-worker>.workers.dev/prompt.md (fills in the correct base URL automatically).

Base URL https://<your-worker>.workers.dev/v1, auth Authorization: Bearer <API_KEY> (ask the user, store as env FREE_IMAGE_API_KEY, never print it).
Generate: POST /v1/images/generations {"model":"flux-1-schnell","prompt":"..."} -> data[0].b64_json.
Edit (max 4 references): POST /v1/images/edits {"prompt":"...","images":["data:image/jpeg;base64,..."]}.
Verify: GET /health (no auth), GET /v1/models (auth). On quota/429: free daily neurons exhausted, retry tomorrow; do not switch to a paid provider without asking.
