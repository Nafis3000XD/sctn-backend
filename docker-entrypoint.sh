#!/bin/sh
set -eu

if [ "$NODE_ENV" = production ] && [ ${#JWT_SECRET} -lt 32 ]; then
  echo 'JWT_SECRET must be at least 32 characters.' >&2
  exit 1
fi

case "$SCTN_DATABASE_URL" in
  file:/*) db_file=${SCTN_DATABASE_URL#file:} ;;
  *) echo 'SCTN_DATABASE_URL must point to an absolute SQLite file.' >&2; exit 1 ;;
esac
: >> "$db_file"
node node_modules/prisma/build/index.js migrate deploy --schema prisma/schema.vm.prisma
exec "$@"
