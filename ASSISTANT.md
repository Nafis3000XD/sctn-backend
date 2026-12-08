# SCTN Assistant

The assistant uses Groq Qwen 3.8 27B for general chat. Portal shortcuts, arithmetic, and correction workflows use SCTN’s existing handlers.

Create a [Groq API key](https://console.groq.com/keys) and add GROQ_API_KEY to backend/.env. Development loads that file automatically. The VM Compose setup passes it to the backend container in production. After adding or changing the key, run docker compose up -d backend from the Compose directory.

The backend calls the Groq chat completions endpoint over HTTPS. It sends the current question, up to three recent general or public-help exchanges, and general SCTN guidance. Keep citizen records and evidence in the official portal workflow. The assistant filters obvious private identifiers and credentials before contacting Groq.

If the key is missing or Groq is unavailable, the assistant shows an availability message. Set SCTN_ASSISTANT_ENABLED=0 in backend/.env to turn off general answers. The optional SCTN_ASSISTANT_TIMEOUT_MS setting defaults to 12000 milliseconds.

[VM deployment](deploy/DEPLOY_VM.md) · [Groq model](https://console.groq.com/docs/model/qwen/qwen3.8-27b)
