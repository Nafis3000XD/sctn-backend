# Run SCTN 2.O on a VM

This setup runs Caddy and the Vite frontend, Express with SQLite, and the Qwen2.5 1.5B assistant on one Linux VM. Use an x86-64 VM with Docker Engine and the Docker Compose plugin. A CPU-only VM with 4 vCPUs and 8 GB RAM is a starting point for a small demo. The model download is about 1.12 GB.

Only Caddy publishes ports. The API and model communicate over Docker networks. The SQLite database and uploads share a persistent volume. This setup runs one backend instance.

## Configure the VM

Point your domain's DNS record at the VM and allow inbound TCP ports 80 and 443. Caddy can then obtain HTTPS certificates automatically. Copy the project directory to the VM. Run these commands in Bash from the directory containing compose.yaml.

    cp -n .env.vm.example .env
    chmod 600 .env
    openssl rand -hex 32
    nano .env

Enter your domain as SCTN_SITE_ADDRESS and paste the generated value as JWT_SECRET. Set SCTN_MODEL_THREADS to fit the VM CPU.

## Download the model and start SCTN

    mkdir -p models
    curl --fail --location --retry 3 --output models/qwen2.5-1.5b-instruct-q4_k_m.gguf.part \
      https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/resolve/91cad51170dc346986eccefdc2dd33a9da36ead9/qwen2.5-1.5b-instruct-q4_k_m.gguf
    printf '%s\n' '6a1a2eb6d15622bf3c96857206351ba97e1af16c30d7a74ee38970e434e9407e  models/qwen2.5-1.5b-instruct-q4_k_m.gguf.part' | sha256sum -c - &&
    mv models/qwen2.5-1.5b-instruct-q4_k_m.gguf.part models/qwen2.5-1.5b-instruct-q4_k_m.gguf
    docker compose config --quiet
    docker compose up -d --build --wait

Run the move only after the checksum passes. The backend applies Prisma migrations before starting. Compose sets NODE_ENV to production and explicitly enables the assistant at its private container address.

## Create the first administrator

Use the following command on the VM. Enter an administrator email and a strong password. Re-running the command for an existing active Admin leaves that account's password in place.

    read -r -p 'Admin email: ' SCTN_ADMIN_EMAIL
    read -r -s -p 'Admin password: ' SCTN_ADMIN_PASSWORD
    printf '\n'
    export SCTN_ADMIN_EMAIL SCTN_ADMIN_PASSWORD
    docker compose exec -T -e SCTN_ADMIN_EMAIL -e SCTN_ADMIN_PASSWORD backend node dist/bootstrapAdmin.js
    unset SCTN_ADMIN_EMAIL SCTN_ADMIN_PASSWORD

Demo account seeding and simulated correction verification are disabled. Citizens can register through the app. Use synthetic records for demonstrations. Official identity providers and government record integrations require their own confirmed setup.

## Verify or update

    docker compose ps
    curl --fail https://sctn.example.com/healthz
    docker compose exec -T backend node -e "fetch('http://assistant:8094/health').then(async r => { console.log(await r.text()); if (!r.ok) process.exitCode = 1 }).catch(() => { process.exitCode = 1 })"

Replace the example domain with yours. Sign in as a citizen and ask a general question such as “How do tides work?” to test the actual model path. Portal guidance has quick replies that can work while the model is still loading.

For an update, back up the vault_data volume during a maintenance window with the backend stopped. Restore the database and uploads together if a rollback requires them. Run docker compose up -d --build --wait after copying the new source. Keep the volume when replacing containers.

[Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order) · [Caddy HTTPS](https://caddyserver.com/docs/automatic-https) · [Qwen model files](https://huggingface.co/Qwen/Qwen2.5-1.5B-Instruct-GGUF/tree/main)
