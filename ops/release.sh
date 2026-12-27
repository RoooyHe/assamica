#!/bin/bash
set -euo pipefail
umask 077
cd /opt/assamica
[[ ${SSH_ORIGINAL_COMMAND:-} =~ ^release\ ([0-9a-f]{40})$ ]] || exit 64
revision=${BASH_REMATCH[1]}
exec 9>deploy.lock
flock -n 9 || exit 75
exec 3>&1 >>deploy.log 2>&1
echo "$(date -Is) $revision"
dir=$(mktemp -d "$PWD/build.XXXXXXXX")
rollback=0
finish(){
  status=$?
  set +e
  if ((rollback)); then
    docker rm -f assamica-tea
    docker tag "$old" assamica:tea && sh start.sh
    echo "Release failed. Previous image restored." >&3
  fi
  rm -rf -- "$dir"
  exit "$status"
}
trap finish EXIT
trap 'exit 1' HUP TERM
timeout 90 python3 -c '
import sys,tarfile,pathlib
root=pathlib.Path(sys.argv[1])
budget=16000000
with tarfile.open(fileobj=sys.stdin.buffer,mode="r|") as archive:
 for f in archive:
  if f.isdir(): continue
  p=pathlib.PurePosixPath(f.name)
  budget-=f.size
  if not f.isfile() or budget<0 or ".." in p.parts or p.is_absolute(): sys.exit(1)
  if p.parts[0] not in ("app","lib","public","server") and f.name not in ("package.json","package-lock.json","next.config.mjs","tsconfig.json"): sys.exit(1)
  target=root/p
  target.parent.mkdir(parents=True,exist_ok=True)
  target.write_bytes(archive.extractfile(f).read())
' "$dir"
chmod -R u=rwX,go=rX "$dir"
cp src/Dockerfile "$dir/"
echo 'Building production image' >&3
docker build -t assamica:candidate "$dir" </dev/null
docker run --rm --network none --memory=768m --tmpfs /data:uid=1000 assamica:candidate node --input-type=module -e "
import {initial,active,quote} from './lib/catalog.ts'
import {renderProofs} from './server/proofs.ts'
const c=active(initial())
if(!renderProofs(c,quote(c).lot).inner.length) process.exit(1)"
old=$(docker inspect -f '{{.Image}}' assamica-tea)
docker tag "$old" assamica:previous
docker tag assamica:candidate assamica:tea
echo 'Switching and checking health' >&3
rollback=1
docker stop -t 15 assamica-tea
docker rm assamica-tea
sh start.sh
for attempt in {1..20}; do
  sleep 1
  if curl -fsS --max-time 4 http://127.0.0.1:3188/tea/api/catalog >/dev/null &&
    curl -fsS --max-time 5 --resolve firmiana.cloud:443:127.0.0.1 https://firmiana.cloud/tea >/dev/null &&
    [[ $(curl -s --max-time 3 -o /dev/null -w '%{http_code}' http://127.0.0.1:3188/tea/api/admin/orders) == 401 ]]; then
    rollback=0
    echo "$revision" > current-revision
    echo 'Release healthy' >&3
    exit 0
  fi
done
exit 1
