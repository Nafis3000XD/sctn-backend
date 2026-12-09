# SCTN backend memory

This branch contains the SQLite-backed local demo. The matching component uses the same branch name. The assistant uses Groq Qwen 3.8 27B for general chat. Keep the Groq key in the backend environment. The VM setup uses no local model container. The default branch contains the existing deployment variant.

The optimized update keeps Groq as the chat provider. Summarize pending corrections for the admin dashboard and notification bell. Give Groq sufficient output space and retry truncated answers within the request deadline. Remove redundant seed scripts and name the chat service for its Groq provider.

Removed the empty public-directory placeholder and corrected the setup instructions to reference Groq.

Document separate VM accounts and add an operator-only reset for an existing active admin. Revoke that admin’s sessions and reject a sign-in if the verified password changes before issuing a session.
