"""Check the approved runtime tree, including additions and removals."""
import hashlib
import subprocess
from pathlib import Path

def manifest(files):
    lines = []
    for name in sorted(files):
        path = Path(name)
        if path.is_symlink() or not path.is_file():
            raise SystemExit(f"Archivo inesperado: {name}")
        lines.append(f"{hashlib.sha256(path.read_bytes()).hexdigest()}  {name}\n")
    return ''.join(lines)

files = ['package.json', 'package-lock.json', '.dockerignore', 'docker-compose.prod.yml',
         'docker-compose.https.yml', 'deploy/Caddyfile', 'apps/backend/package.json',
         'apps/backend/Dockerfile', 'apps/frontend/package.json', 'apps/frontend/vite.config.js',
         'apps/frontend/Dockerfile.prod', 'apps/frontend/nginx.conf', 'apps/frontend/index.html']
tracked = subprocess.check_output(['git','ls-files','apps/backend/src','apps/frontend/src',
                                   'apps/backend/prisma'], text=True).splitlines()
files += [f for f in tracked if '.test.' not in f and '/fixtures/' not in f
          and f != 'apps/backend/prisma/seed.js']
if manifest(files) != Path('deploy/runtime.sha256').read_text():
    raise SystemExit('Fuentes distintas del manifiesto evaluado')
print(f'{len(files)} archivos de ejecución verificados')
