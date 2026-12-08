# Local general questions

SCTN can answer general questions with a local llama.cpp server. Existing portal shortcuts, arithmetic and correction requests keep their dedicated handlers. The general answer route gives the model the current question and up to three recent general or public-help exchanges. Closing the assistant clears this context. Authenticated correction and tracking results stay out of the conversation sent to the model. It has no access to profiles, uploaded evidence, or correction records.

Use a Windows x64 CPU release of llama.cpp and the Q4_K_M GGUF file from Qwen2.5-1.5B-Instruct. Keep both outside the repository. The GGUF download is approximately 1.12 GB.

- [llama.cpp releases](https://github.com/ggml-org/llama.cpp/releases)
- [Qwen GGUF model files](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/tree/main)

Start the model alongside the normal SCTN app in development mode. Run the following from the directory with the model, adjusting the executable path as needed.

    .\llama\llama-server.exe -m qwen2.5-1.5b-instruct-q4_k_m.gguf --host 127.0.0.1 --port 8094 -c 8192 -t 6 --parallel 2 --no-webui --log-verbosity 1

SCTN uses port 8094 by default. Set SCTN_DEMO_ASSISTANT_PORT in the backend environment if you change the runtime port. The assistant waits up to twelve seconds and asks for at most 160 output tokens. Production inference requires SCTN_ASSISTANT_ENABLED=1. The VM Compose configuration enables it and points the API at its private model container. See [VM deployment](deploy/DEPLOY_VM.md). Portal functions still work when the model service is off.
