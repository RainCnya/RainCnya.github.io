"""Validate the Git tree that will be pushed, never the linked authoring directory."""
from pathlib import Path
import os
import shutil
import subprocess
import tempfile


def git(root, *args):
    return subprocess.check_output(
        ['git','-c','core.hooksPath=NUL','--literal-pathspecs',*args], cwd=root).decode('utf-8').rstrip('\r\n')


def build_site(folder):
    # Keep this contract in sync with deploy.yml. The local Node toolchain is optional on Node 22.
    node = Path.home()/'AppData/Local/MiQiu/hexo-node22/node_modules/node-win-x64/bin/node.exe'
    if not node.is_file():
        node = Path(shutil.which('node') or 'node')
    major = subprocess.check_output([node,'-p','process.versions.node.split(".")[0]'],text=True).strip()
    if major != '22':
        raise ValueError('Pages requires Node 22. See docs/写作与发布.md')
    env = dict(os.environ, PATH=str(node.parent)+os.pathsep+os.environ['PATH'])
    npm = shutil.which('npm.cmd' if os.name=='nt' else 'npm')
    if not npm:
        raise ValueError('npm is required')
    cli = Path(npm).parent/'node_modules/npm/bin/npm-cli.js'
    npm_cmd = [node,cli] if cli.is_file() else [npm]
    commands = ['npm ci --ignore-scripts --no-audit --no-fund',
                'node node_modules/hexo/bin/hexo generate --bail --concurrency 1',
                'npm run check:site']
    workflow = (folder/'.github/workflows/deploy.yml').read_text(encoding='utf-8')
    for line in ['node-version: 22',*commands]:
        if line not in workflow:
            raise ValueError('Pages build changed. Review deploy.yml before publishing: '+line)
    env.setdefault('npm_config_prefer_offline','true')
    for line in commands:
        program,*args = line.split()
        print('Isolated build:',line,flush=True)
        subprocess.run((npm_cmd if program=='npm' else [node])+args,cwd=folder,env=env,check=True)


def verify_snapshot(root, base, plan=None):
    with tempfile.TemporaryDirectory(prefix='miqiu-site-') as tmp:
        folder = Path(tmp)/'site'
        git(root,'clone','--quiet','--shared','--no-checkout',str(root),str(folder))
        git(folder,'-c','core.autocrlf=false','checkout','-q','--detach',base)
        if plan:
            for name in plan.paths:
                file = folder/name
                if not file.resolve().is_relative_to(folder) or file.is_symlink():
                    raise ValueError('Unsafe snapshot path: '+name)
                file.parent.mkdir(parents=True,exist_ok=True)
                data = plan.copies[name][1] if name in plan.copies else (root/name).read_bytes()
                file.write_bytes(data)
            git(folder,'add','--',*plan.paths)
            git(folder,'diff','--cached','--check')
            # Match the Linux checkout, including Git's normalization of selected Windows files.
            git(folder,'-c','core.autocrlf=false','checkout-index','--force','--',*plan.paths)
        tree = git(folder,'write-tree')
        build_site(folder)
        if git(folder,'write-tree') != tree:
            raise ValueError('Build changed the index')
        changed = git(folder,'-c','core.autocrlf=false','diff','--name-only','--','source/_posts')
        if changed:
            print('Hexo rewrote isolated files only:',changed)
        print('Verified tree:',tree)
        return tree
