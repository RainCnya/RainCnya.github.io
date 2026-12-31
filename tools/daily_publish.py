"""Windows daily publishing. Keep selection, planning and Git writes separate."""
import pathlib
import subprocess
import sys

if __package__:
    from .publish_plan import article_path, build_plan, publish, require
    from .publish_images import create_images, move_images
else:
    from publish_plan import article_path, build_plan, publish, require
    from publish_images import create_images, move_images

ROOT = pathlib.Path(r'H:\Hexo_Blog')
REMOTE = 'https://github.com/RainCnya/RainCnya.github.io.git'


def git(root, *args):
    return subprocess.check_output(
        ['git','-c','core.hooksPath=NUL','--literal-pathspecs',*args], cwd=root).decode('utf-8').rstrip('\r\n')


def validate_checkout(root, remote):
    require(git(root,'branch','--show-current')=='main','Unexpected branch')
    for extra in ([], ['--push']):
        require(git(root,'remote','get-url',*extra,'--all','origin')==remote,'Unexpected remote')
    require(not git(root,'diff','--cached','--name-only'), 'Existing staged changes. Stop.')
    head = git(root,'rev-parse','HEAD')
    require(head==git(root,'rev-parse','origin/main'),'Local main differs from origin/main. Stop.')
    return head


def execute(root, publish_root, values, *, dry_run, remote, ask=input, vault=None):
    """A dry run only reads the current local refs. No fetch and no filesystem edits."""
    base = validate_checkout(root, remote)
    plan = build_plan(root,publish_root,values,vault=vault)
    for source, dest in plan.moves.items():
        print('Move locally:', source, '->', dest)
    for dest, (source, _) in plan.copies.items():
        print('Copy:',source,'->',dest)
    print('Selected paths:\n'+'\n'.join(plan.paths))
    if dry_run:
        print('Dry run complete. Local references only.')
        return
    for dest, (source, _) in plan.copies.items():
        if isinstance(source, pathlib.Path) and ask(f'Allow {source} -> {dest}? Type YES: ') != 'YES':
            print('Cancelled.')
            return
    if ask('Type PUBLISH to commit and push these paths: ')!='PUBLISH':
        print('Cancelled.')
        return
    git(root,'fetch','origin','refs/heads/main:refs/remotes/origin/main')
    require(validate_checkout(root,remote)==base,'Repository changed after preview')
    require(plan==build_plan(root,publish_root,plan.inputs,vault=vault),'Files changed after preview')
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
    git(root,'commit','-m','chore: update selected blog content')
    git(root,'push','origin','HEAD:refs/heads/main')
    print('Published.')


def main():
    root = pathlib.Path(__file__).resolve().parents[1]
    junction = root/'source/_posts'
    require(root==ROOT and junction.is_junction() and junction.resolve()==publish.resolve(),
            'Unexpected workspace or Junction')
    args = sys.argv[1:]
    dry = bool(args and args[0]=='--dry-run')
    if dry:
        args.pop(0)
    values = args or input('Paste Publish file paths separated by semicolons: ').split(';')
    value = git(root,'config','--local','--default','','--get','miqiu.vaultAttachments')
    vault = pathlib.Path(value) if value else None
    require(not vault or (vault.is_absolute() and vault.is_dir() and
            not vault.resolve().is_relative_to(root) and not vault.resolve().is_relative_to(publish)),
            'Invalid local vault attachment directory')
    execute(root,publish,values,dry_run=dry,remote=REMOTE,vault=vault)


if __name__=='__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
