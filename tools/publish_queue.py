"""Versioned local handoff. No article bodies or attachment bytes are persisted."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import tempfile

if __package__:
    from .publish_plan import Plan, require
    from .publish_snapshot import git
else:
    from publish_plan import Plan, require
    from publish_snapshot import git


def directory(root):
    return Path(git(root,'rev-parse','--absolute-git-dir'))/'miqiu-publish'


def save(path, value):
    path.parent.mkdir(parents=True,exist_ok=True)
    with tempfile.NamedTemporaryFile('w',encoding='utf-8',dir=path.parent,delete=False) as stream:
        json.dump(value,stream,ensure_ascii=False,indent=2)
    os.replace(stream.name,path)


def load(path):
    return json.loads(path.read_text(encoding='utf-8'))


def signature(plan):
    digests = dict(plan.fingerprints)
    for dest, (_,data) in plan.copies.items():
        digests[dest] = hashlib.sha256(data).hexdigest()
    return dict(inputs=list(plan.inputs),paths=list(plan.paths),sha256=digests)


def entry(root, key):
    require(re.fullmatch('[a-f0-9]{16}',key),'Invalid queue ID')
    return directory(root)/('queue-'+key+'.json')


def check_available(root, paths):
    selected = {path.casefold() for path in paths}
    for file in directory(root).glob('*.json'):
        if file.stem.startswith(('queue-','hold-','sent-')):
            require(selected.isdisjoint(p.casefold() for p in load(file)['paths']),
                    'Review existing handoff first: '+file.stem)


def blobs(root, paths, ref='HEAD'):
    entries = git(root,'ls-tree','-rz',ref,'--',*paths)
    result = {}
    for line in entries.split('\0'):
        if line:
            info,name = line.split('\t',1)
            result[name] = info.split()[2]
    return result


def proposed(root, plan):
    result = {}
    for name in plan.paths:
        data = plan.copies[name][1] if name in plan.copies else (root/name).read_bytes()
        result[name] = subprocess.check_output(
            ['git','hash-object','--path='+name,'--stdin'],cwd=root,input=data).decode().strip()
    return result


def enqueue(root, plan):
    require(not plan.moves,'Resolve private attachment moves before queuing')
    record = signature(plan)
    record['base'] = blobs(root,plan.paths)
    record['target'] = proposed(root,plan)
    require(record['base']!=record['target'],'No changes to queue')
    key = hashlib.sha256(json.dumps(record,sort_keys=True).encode()).hexdigest()[:16]
    target = entry(root,key)
    if not target.exists():
        check_available(root,plan.paths)
        save(target,record)
    print('Queued:',key,*plan.paths)
    return key


def receipts(root):
    return {p.stem[5:]:load(p) for p in directory(root).glob('sent-*.json')}


def busy(root, key):
    return any(key in item['ids'] for item in receipts(root).values())


def cancel(root,key):
    require(not busy(root,key),'A commit is awaiting verification')
    entry(root,key).rename(directory(root)/('hold-'+key+'.json'))
    print('Cancelled and held:',key)


def release(root,key):
    entry(root,key)  # Validate ID before constructing a filename.
    (directory(root)/('hold-'+key+'.json')).unlink()
    print('Hold removed:',key)


def resolve(root,key,planner):
    require(not busy(root,key),'Awaiting verification: '+key)
    record = load(entry(root,key))
    require(blobs(root,record['paths'])==record['base'],'Published base changed: '+key)
    plan = planner(record['inputs'])
    require(not plan.moves and all(record[k]==v for k,v in signature(plan).items())
            and proposed(root,plan)==record['target'],'Changed since handoff: '+key)
    return plan


def pending(root,planner):
    for path in sorted(directory(root).glob('hold-*.json')):
        print('Cancelled and held:',path.stem[5:],*load(path)['paths'])
    for sha,item in receipts(root).items():
        print('Verify remote, Pages and online:',sha,*item['ids'],*item['paths'])
    for path in sorted(directory(root).glob('queue-*.json')):
        key = path.stem[6:]
        if busy(root,key):
            continue
        record = load(path)
        remote = blobs(root,record['paths'],'origin/main')
        if remote==record['target']:
            print('Verify existing remote version:',key,*record['paths'])
            continue
        if remote!=record['base']:
            print('Held: remote changed:',key,*record['paths'])
            continue
        try:
            resolve(root,key,planner)
            print('Ready:',key,*record['paths'])
        except (ValueError,OSError) as exc:
            print('Held:',key,*record['paths'],str(exc))


def combine(plans):
    inputs, paths, copies, fingerprints = [], [], {}, {}
    for plan in plans:
        require(not plan.moves and {p.casefold() for p in paths}.isdisjoint(
            p.casefold() for p in plan.paths),'Overlapping queued files')
        inputs.extend(plan.inputs)
        paths.extend(plan.paths)
        copies.update(plan.copies)
        fingerprints.update(plan.fingerprints)
    return Plan(tuple(inputs),tuple(paths),copies,fingerprints,{})


def record_commit(root, sha, ids, paths):
    # Record before push so interruption or a rejected push can be reconciled by SHA.
    save(directory(root)/('sent-'+sha+'.json'),dict(ids=list(ids),paths=list(paths)))


def acknowledge(root,sha,key=None):
    require(re.fullmatch('[a-f0-9]{40}',sha),'Use the full commit SHA')
    receipt = directory(root)/('sent-'+sha+'.json')
    require(git(root,'merge-base',sha,'origin/main')==sha,'Commit absent from origin/main')
    if key:
        require(not busy(root,key),'Use the recorded SHA for this handoff')
        record = load(entry(root,key))
        for ref in (sha,'origin/main'):
            require(blobs(root,record['paths'],ref)==record['target'],'Different remote version')
        entry(root,key).unlink()
        print('Acknowledged existing version:',sha,key)
        return
    item = load(receipt)
    for key in item['ids']:
        entry(root,key).unlink(missing_ok=True)
    receipt.unlink()
    print('Acknowledged:',sha)
