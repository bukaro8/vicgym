#!/usr/bin/env python3
"""Export only production catalogue reference data through a READ ONLY transaction.
Requires the operator's existing SSH/Docker access; no credentials are stored here.
"""
import argparse
import json
from pathlib import Path
import shlex
import subprocess

ROOT=Path(__file__).resolve().parents[1]
def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--ssh-host',default='deploy')
    parser.add_argument('--database-container',default='c8sgc0gkw0c48k4s08owc80s')
    parser.add_argument('--output',type=Path,default=ROOT/'data/production-catalogue.json')
    args=parser.parse_args()
    remote='docker exec -i '+shlex.quote(args.database_container)+' sh -c '+shlex.quote('psql -XqAt -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d postgres')
    result=subprocess.run(['ssh','-o','BatchMode=yes',args.ssh_host,remote],input=(ROOT/'scripts/export_production_catalogue.sql').read_text(),text=True,capture_output=True)
    if result.returncode:
        raise SystemExit('Read-only catalogue export failed. Inspect SSH/database connectivity; existing export was not replaced.')
    data=json.loads(result.stdout)
    if data.get('readOnly')!='on' or data.get('source')!='production-read-only' or not all(k in data for k in ('exercises','muscles','equipment')):
        raise SystemExit('Invalid or incomplete catalogue export; existing export was not replaced.')
    args.output.parent.mkdir(parents=True,exist_ok=True)
    temp=args.output.with_suffix(args.output.suffix+'.tmp')
    temp.write_text(result.stdout)
    temp.replace(args.output)
    print(f"Exported read-only catalogue at {data['exportedAt']}: {len(data['exercises'])} exercises, {len(data['muscles'])} muscles, {len(data['equipment'])} equipment items")
if __name__=='__main__': main()
