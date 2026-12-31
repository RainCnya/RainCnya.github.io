"""Windows daily publishing. Keep selection, planning and Git writes separate."""
import pathlib
import subprocess
import sys

if __package__:
    from .publish_plan import article_path, build_plan, publish, require
    from .publish_images import create_images, move_images
    from .publish_snapshot import git, verify_snapshot
    from . import publish_queue as queue
else:
    from publish_plan import article_path, build_plan, publish, require
    from publish_images import create_images, move_images
    from publish_snapshot import git, verify_snapshot
    import publish_queue as queue

ROOT = pathlib.Path(r'H:\Hexo_Blog')
REMOTE = 'https://github.com/RainCnya/RainCnya.github.io.git'


def validate_checkout(root, remote):
    require(git(root,'branch','--show-current')=='main','Unexpected branch')
    for extra in ([], ['--push']):
        require(git(root,'remote','get-url',*extra,'--all','origin')==remote,'Unexpected remote')
    require(not git(root,'diff','--cached','--name-only'), 'Existing staged changes. Stop.')
    head = git(root,'rev-parse','HEAD')
    require(head==git(root,'rev-parse','origin/main'),'Local main differs from origin/main. Stop.')
    return head


def execute(root, publish_root, values, *, dry_run, remote, ask=input, vault=None, mode=''):
    """A dry run only reads the current local refs. No fetch and no filesystem edits."""
    def planner(files):
        return build_plan(root,publish_root,files,vault=vault)

    if mode=='--pending':
        require(not values,'No paths expected')
        return queue.pending(root,planner)
    if mode in ('--cancel','--release','--verified'):
        require(len(values)==1 or (mode=='--verified' and len(values)==2),'Expected ID or SHA')
        if mode=='--cancel':
            return queue.cancel(root,values[0])
        if mode=='--release':
            return queue.release(root,values[0])
        require(git(root,'remote','get-url','origin')==remote,'Unexpected remote')
        return queue.acknowledge(root,*values)
    base = validate_checkout(root, remote)
    if mode=='--verify' and not values:
        return verify_snapshot(root,base)
    ids = values if mode=='--queued' else []
    require(mode!='--queued' or ids,'Select at least one queue ID')

    def preview():
        if ids:
            return queue.combine([queue.resolve(root,key,planner) for key in ids])
        return planner(values)

    plan = preview()
    for source, dest in plan.moves.items():
        print('Move locally:', source, '->', dest)
    for dest, (source, _) in plan.copies.items():
        print('Copy:',source,'->',dest)
    print('Selected paths:\n'+'\n'.join(plan.paths))
    if dry_run:
        print('Dry run complete. Local references only.')
        return
    if mode=='--verify':
        return verify_snapshot(root,base,plan)
    if mode=='--queue':
        return queue.enqueue(root,plan)
    if not ids:
        queue.check_available(root,plan.paths)
    for dest, (source, _) in plan.copies.items():
        if isinstance(source, pathlib.Path) and ask(f'Allow {source} -> {dest}? Type YES: ') != 'YES':
            print('Cancelled.')
            return
    if ask('Type PUBLISH to commit and push these paths: ')!='PUBLISH':
        print('Cancelled.')
        return
    def recheck():
        git(root,'fetch','origin','refs/heads/main:refs/remotes/origin/main')
        require(validate_checkout(root,remote)==base,'Repository changed after preview')
        require(plan==preview(),'Files changed after preview')
        if not ids:
            queue.check_available(root,plan.paths)

    recheck()
    tree = verify_snapshot(root,base,plan)
    require(tree!=git(root,'rev-parse','HEAD^{tree}'),'No changes to publish. Check remote version.')
    recheck()
    create_images(root,plan.copies)
    move_images(plan.moves, plan.copies)
    git(root,'add','--',*plan.paths)
    fields = git(root,'diff','--cached','--name-status','--no-renames','-z').split('\0')
    if fields==['']:
        print('No changes to publish.')
        return
    require(fields[-1]=='' and len(fields)%2==1 and
            all(s in {'A','M'} and p in plan.paths for s,p in zip(fields[:-1:2],fields[1::2])),
            'Unexpected staged changes. Inspect before proceeding.')
    git(root,'diff','--cached','--check')
    require(git(root,'write-tree')==tree and git(root,'rev-parse','HEAD')==base,
            'Staged tree changed since verification. Inspect before proceeding.')
    git(root,'commit','-m','chore: update selected blog content')
    sha = git(root,'rev-parse','HEAD')
    require(git(root,'rev-parse',sha+'^{tree}')==tree and git(root,'rev-parse',sha+'^')==base,
            'Commit differs from verified snapshot. Stop.')
    queue.record_commit(root,sha,ids,plan.paths)
    git(root,'push','origin',sha+':refs/heads/main')
    print('Pushed. Verify Pages and online:',sha)


def main():
    root = pathlib.Path(__file__).resolve().parents[1]
    junction = root/'source/_posts'
    require(root==ROOT and junction.is_junction() and junction.resolve()==publish.resolve(),
            'Unexpected workspace or Junction')
    args = sys.argv[1:]
    mode = args.pop(0) if args and args[0].startswith('--') else ''
    require(mode in ('','--dry-run','--verify','--queue','--queued','--pending','--cancel','--release','--verified'),
            'Unknown mode: '+mode)
    values = args if args or mode else input('Paste Publish file paths separated by semicolons: ').split(';')
    value = git(root,'config','--local','--default','','--get','miqiu.vaultAttachments')
    vault = pathlib.Path(value) if value else None
    require(not vault or (vault.is_absolute() and vault.is_dir() and
            not vault.resolve().is_relative_to(root) and not vault.resolve().is_relative_to(publish)),
            'Invalid local vault attachment directory')
    execute(root,publish,values,dry_run=mode=='--dry-run',remote=REMOTE,vault=vault,mode=mode)


if __name__=='__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
