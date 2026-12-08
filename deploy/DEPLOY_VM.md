# Run SCTN 2.O on a VM

This setup runs Caddy and the Vite frontend, plus Express with SQLite, on one Linux VM. The backend uses Groq Qwen 3.8 27B over HTTPS for general chat. Use Docker Engine and the Docker Compose plugin.

Only Caddy publishes ports. The API is private to the Compose network. The backend needs outbound HTTPS access to api.groq.com. The SQLite database and uploads share a persistent volume. This setup runs one backend instance.

## Configure the VM

Point your domain's DNS record at the VM and allow inbound TCP ports 80 and 443. Caddy can then obtain HTTPS certificates automatically. Copy the project directory to the VM. Run these commands in Bash from the directory containing compose.yaml.

    cp -n .env.vm.example .env
    chmod 600 .env
    openssl rand -hex 32
    nano .env

Enter your domain as SCTN_SITE_ADDRESS and paste the generated value as JWT_SECRET.

## Configure Groq and start SCTN

Create a [Groq API key](https://console.groq.com/keys). Create backend/.env if it does not exist, set its permissions, and add a line for the key.

    touch backend/.env
    chmod 600 backend/.env
    nano backend/.env

Add this setting inside backend/.env.

    GROQ_API_KEY=your_groq_key_here

Replace the placeholder in backend/.env. Keep root .env for the domain and JWT secret. Run the following commands from the Compose directory.

    docker compose config --quiet
    docker compose up -d --build --remove-orphans --wait

The backend runs in production, applies Prisma migrations on startup, and reads its Groq key from backend/.env. The remove-orphans flag retires the old model container when upgrading the previous SCTN stack.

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

Replace the example domain with yours. Sign in as a citizen and ask a general question such as “How do tides work?” to test the Groq path. If general answers are unavailable, check backend/.env, outbound HTTPS, and your Groq free-plan limits. Local portal guidance and correction workflows can still run.

For an update, back up the vault_data volume during a maintenance window with the backend stopped. Restore the database and uploads together if a rollback requires them. Run docker compose up -d --build --remove-orphans --wait after copying the new source. Keep the volume when replacing containers.

[Docker Compose startup order](https://docs.docker.com/compose/how-tos/startup-order) · [Caddy HTTPS](https://caddyserver.com/docs/automatic-https) · [Groq Qwen model](https://console.groq.com/docs/model/qwen/qwen3.8-27b)
