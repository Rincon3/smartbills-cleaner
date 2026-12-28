"""Run from a trusted main checkout after CI. Default mode never restarts services."""
import argparse
import datetime
import json
import re
import subprocess
import time

parser = argparse.ArgumentParser()
parser.add_argument('sha')
parser.add_argument('--publish', action='store_true')
args = parser.parse_args()
sha = args.sha
repo = 'Rincon3/smartbills-cleaner'
instance = 'i-02662bf8be632315a'

def output(*cmd):
    return subprocess.check_output(cmd, text=True).strip()

def aws(*cmd):
    return json.loads(output('aws', '--region', 'us-east-2', '--output', 'json', *cmd))

if not re.fullmatch('[a-f0-9]{40}', sha) or output('git','rev-parse','HEAD') != sha:
    raise SystemExit('Se requiere el SHA completo del checkout')
if output('gh','api',f'repos/{repo}/commits/main','--jq','.sha') != sha:
    raise SystemExit('SHA distinto de main')
runs = json.loads(output('gh','api',f'repos/{repo}/actions/workflows/ci.yml/runs?branch=main&event=push&head_sha={sha}'))['workflow_runs']
if not runs or runs[0]['conclusion'] != 'success' or runs[0]['head_sha'] != sha:
    raise SystemExit('No hay CI de main aprobada para ese SHA')
print(datetime.datetime.now(datetime.timezone.utc), runs[0]['html_url'], flush=True)
mode = 'publish' if args.publish else 'verify'
script = f"""set -eu
cd /opt/smartbills
exec 9>/run/lock/smartbills-cd.lock
flock -n 9
test "$(git branch --show-current)" = main
git diff --quiet HEAD --
git fetch --no-tags https://github.com/{repo}.git refs/heads/main
test "$(git rev-parse FETCH_HEAD)" = {sha}
old=$(git rev-parse HEAD)
echo "previous=$old"
if test "{mode}" = publish; then
  git diff --quiet "$old" {sha} -- apps/backend/prisma docker-compose.prod.yml docker-compose.https.yml deploy/Caddyfile
fi
git merge --ff-only --quiet {sha}
test "$(git rev-parse HEAD)" = {sha}
bash deploy/bootstrap-ec2.sh {sha} {mode}
"""
cid = aws('ssm','send-command','--instance-ids',instance,'--document-name','AWS-RunShellScript',
          '--parameters',json.dumps({'commands':[script],'executionTimeout':['1500']}))['Command']['CommandId']
print('SSM',cid,flush=True)
for attempt in range(320):
    time.sleep(5)
    try:
        result = aws('ssm','get-command-invocation','--instance-id',instance,'--command-id',cid)
    except subprocess.CalledProcessError:
        if attempt < 3:
            continue
        raise
    if result['Status'] in ('Pending','InProgress','Delayed'):
        continue
    print(result['Status'],result['StandardOutputContent'])
    if result['Status'] != 'Success' or f'OK {sha} ' not in result['StandardOutputContent']:
        raise SystemExit('Verificar ejecución en SSM. No se confirmó la publicación.')
    break
else:
    raise SystemExit('SSM sin resultado final')
