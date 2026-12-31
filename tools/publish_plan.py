"""Read-only planning shared by the CLI and the local attachment adapter."""
from dataclasses import dataclass
import pathlib
import re
import hashlib
import subprocess

if __package__:
    from .publish_images import plan_images, checked_destination, IMAGE_EXTS
else:
    from publish_images import plan_images, checked_destination, IMAGE_EXTS

publish = pathlib.Path(r'H:\MiQiu\200_Publish')
held = {name.casefold() for name in (
    'source/_posts/210_Atlas/10_数据结构/11_树形结构/树状数组/Pasted image 20260119225818.png',
    'source/_posts/210_Atlas/20_图论/生成树题型整理.md',
    'source/_posts/210_Atlas/30_动态规划/旧笔记/背包DP.md',
    'source/_posts/210_Atlas/30_动态规划/线性DP.md',
    'source/_posts/210_Atlas/40_数学/公平组合博弈建模.md',
    'source/_posts/220_Library/00_基础算法/02_解题思维/交互/CF2196C1 Interactive Graph (Simple Version)/Pasted image 20260212100703.png',
    'source/_posts/220_Library/00_基础算法/04_搜索战术/ZJ2022M BpbBppbpBB/Pasted image 20260124213409.png',
    'source/_posts/220_Library/20_图论/21_图论基础/例题/P1119 灾后重建.md',
    'source/_posts/220_Library/20_图论/21_图论基础/例题/P1993 小K的农场.md',
    'source/_posts/220_Library/30_动态规划/图形DP/P2656 采蘑菇.md',
    'source/_posts/220_Library/30_动态规划/图形DP/P3953 逛公园.md',
    'source/_posts/220_Library/30_动态规划/图形DP/P4316 绿豆蛙的归宿.md',
    'source/_posts/220_Library/30_动态规划/图形DP/P6772 美食家.md',
    'source/_posts/220_Library/30_动态规划/图形DP/P7077 函数调用.md',
    'source/_posts/220_Library/30_动态规划/树形DP/P2986 Great Cow Gathering G.md',
    'source/_posts/220_Library/30_动态规划/线性DP/ABC442F Diagonal Separation 2.md',
    'source/_posts/220_Library/30_动态规划/线性DP/CF2193F Pizza Delivery.md',
    'source/_posts/220_Library/30_动态规划/线性DP/CF2194E The Turtle Strikes Back.md',
    'source/_posts/220_Library/30_动态规划/线性DP/P1006 传纸条.md',
    'source/_posts/220_Library/30_动态规划/线性DP/P1052 过河.md',
    'source/_posts/220_Library/30_动态规划/线性DP/P1544 三倍经验.md',
    'source/_posts/220_Library/30_动态规划/线性DP/P1874 快速求和.md',
    'source/_posts/220_Library/30_动态规划/线性DP/P4933 大师.md',
    'source/_posts/240_Math/03_数论/01_整数分解与筛法.md',
    'source/_posts/240_Math/03_数论/02_同余方程与逆元.md',
    'source/_posts/240_Math/03_数论/04_模意义下的指数问题.md',
    'source/_posts/270_Solutions/NKSummer/NKSummer4.md',
    'source/_posts/280_Study/XCPC_综合题单.md',
    'source/_posts/HomePage.md',
)}

def require(ok, message):
    if not ok:
        raise ValueError(message)

def article_path(value):
    """Normalize a selected file, never a folder or a wildcard, to a Git path."""
    raw = value.strip()
    if raw.startswith('"') and raw.endswith('"'):
        raw = raw[1:-1]
    win = pathlib.PureWindowsPath(raw)
    require(win.parts and '..' not in win.parts, 'Missing or unsafe path')
    if win.anchor:
        require(win.is_absolute(), 'Path outside Publish')
        for allowed in (pathlib.PureWindowsPath(publish), pathlib.PureWindowsPath(r'H:\Hexo_Blog\source\_posts')):
            if win.is_relative_to(allowed):
                win = win.relative_to(allowed)
                break
        else:
            raise ValueError('Path outside Publish')
    elif win.parts[0] == '200_Publish':
        win = pathlib.PureWindowsPath(*win.parts[1:])
    elif win.parts[:2] == ('source', '_posts'):
        win = pathlib.PureWindowsPath(*win.parts[2:])
    elif win.parts[0].casefold() in ('source', '_posts'):
        raise ValueError('Path outside article scope')
    require(win.parts and all(not set(':"*?<>|').intersection(f) and f == f.rstrip(' .') for f in win.parts),
            'Invalid file path')
    path = pathlib.PurePosixPath('source/_posts', *win.parts)
    name = path.as_posix()
    require(not any(x.casefold() in {'.stversions','.git','.obsidian','.stfolder'} or
                    '.sync-conflict-' in x.casefold() for x in path.parts), 'Private or backup path: '+name)
    require('temp' not in [x.casefold() for x in path.parts] and 'abc482' not in name.casefold() and name.casefold() not in held, 'Held or private path: '+name)
    return path

@dataclass(frozen=True)
class Plan:
    inputs: tuple
    paths: tuple
    copies: dict
    fingerprints: dict
    moves: dict


def check_note(item):
    text = item.read_text(encoding='utf-8-sig')
    fm = re.match(r'^---[ \t]*\n(.*?)\n---[ \t]*(?:\n|$)', text, re.S)
    require(fm, 'Missing front matter: '+item.name)
    header = fm[1]
    keys = re.findall(r'^abbrlink:[ \t]*([^\n]+)', header, re.M)
    require(len(keys)==1 and re.fullmatch(r"""['"]?[a-zA-Z0-9_-]+['"]?(?:[ \t]+#.*)?""",keys[0].strip()),
            'Missing stable abbrlink: '+item.name)
    require(not re.search(r"""^[ \t]*['"]?(?:status['"]?\s*:\s*['"]?developing\b|published['"]?\s*:\s*['"]?(?:false|no|off|0)\b|draft['"]?\s*:\s*['"]?(?:true|yes|on|1)\b)""",header,re.M|re.I),
            'Unpublished: '+item.name)
    return keys[0].split('#',1)[0].strip().strip("'\"").casefold()


def check_routes(root, publish_root, selected):
    """Only block conflicts involving the selection, including locally deleted HEAD posts."""
    if not selected:
        return
    field = re.compile(r"""^['"]?abbrlink['"]?[ \t]*:[ \t]*['"]?([a-zA-Z0-9_-]+)['"]?[ \t]*(?:#.*)?$""",re.I|re.M)

    def compare(path, header, *, committed=False):
        for value in field.findall(header):
            key = value.casefold()
            if key in selected and path != selected[key]:
                raise ValueError(f'Duplicate abbrlink {key}: {selected[key]} and {path}')
            if committed and path in selected.values() and selected.get(key) != path:
                raise ValueError('Changed published abbrlink: '+path)

    def scan_error(error):
        raise error

    base = publish_root.resolve()
    for folder, dirs, files in base.walk(on_error=scan_error):
        dirs[:] = [d for d in dirs if d.casefold() not in {'.git','.stversions','attachments','.obsidian'}
                   and not (folder/d).is_junction() and not (folder/d).is_symlink()]
        for filename in files:
            item = folder/filename
            if item.suffix.casefold() != '.md' or item.is_symlink():
                continue
            name = 'source/_posts/'+item.relative_to(base).as_posix()
            if name in selected.values():
                continue
            with item.open(encoding='utf-8-sig') as stream:
                if stream.readline().strip() != '---':
                    continue
                for line in stream:
                    if line.strip() == '---':
                        break
                    compare(name, line.rstrip('\n'))

    # Read committed blobs in one batch. An unselected rename/deletion cannot free a public URL.
    entries = subprocess.check_output(['git','ls-tree','-rz','HEAD','--','source/_posts'],cwd=root)
    blobs = []
    for entry in entries.rstrip(b'\0').split(b'\0'):
        if entry.lower().endswith(b'.md'):
            info, path = entry.split(b'\t',1)
            blobs.append((info.split()[2],path.decode()))
    data = subprocess.check_output(['git','cat-file','--batch'],cwd=root,
                                   input=b''.join(oid+b'\n' for oid,_ in blobs))
    offset = 0
    for _, name in blobs:
        end = data.index(b'\n',offset)
        size = int(data[offset:end].split()[-1])
        content = data[end+1:end+1+size].decode('utf-8-sig').replace('\r\n','\n')
        offset = end+size+2
        if content.startswith('---\n'):
            compare(name,content.split('\n---',1)[0],committed=True)


def build_plan(root, publish_root, values, *, vault=None):
    """Inspect selected files and candidates for their embedded images. This function cannot stage, move or copy them."""
    paths = {}
    notes = {}
    fingerprints = {}
    junction = root/'source/_posts'
    require(junction.resolve()==publish_root.resolve(),'Unexpected Publish directory')
    for raw in values:
        # Keep the original CLI for explicitly selected public image files.
        direct = pathlib.PureWindowsPath(raw.strip().strip('"'))
        if direct.parts[:3] == ('source','img','posts'):
            article_path('/'.join(direct.parts[3:]))  # Same component and protection checks
            path = pathlib.PurePosixPath(*direct.parts)
            item = checked_destination(root, path)
            require(item.is_file() and item.suffix.lower() in IMAGE_EXTS, 'Invalid public image')
            paths[path.as_posix()] = None
            fingerprints[path.as_posix()] = hashlib.sha256(item.read_bytes()).hexdigest()
            continue
        path = article_path(raw)
        name = path.as_posix()
        if name in paths:
            continue
        item = root/path
        require(item.is_file() and item.resolve().is_relative_to(publish_root.resolve()),
                'Missing or outside Publish: '+name)
        for entry in [item, *item.parents]:
            if entry==junction:
                break
            attr = getattr(entry.lstat(),'st_file_attributes',0)
            require(not entry.is_symlink() and not attr & 1024,'Unexpected link: '+name)
        require(item.suffix.lower() in {'.md','.png','.jpg','.jpeg','.gif','.svg','.webp','.pdf','.avif'},
                'Unsupported file type: '+name)
        if item.suffix.lower()=='.md':
            key = check_note(item)
            require(key not in notes,'Duplicate abbrlink among selected notes: '+key)
            notes[key] = name
        paths[name] = None
        fingerprints[name] = hashlib.sha256(item.read_bytes()).hexdigest()
    require(paths,'Select at least one file')
    check_routes(root, publish_root, notes)
    moves = {}
    public, copies = plan_images(root, list(paths), vault=vault, moves=moves)
    for name in public:
        if name not in paths and name not in copies:
            fingerprints[name] = hashlib.sha256((root/name).read_bytes()).hexdigest()
    require(len(set(p.casefold() for p in public)) == len(public),'Duplicate public destination')
    return Plan(tuple(paths), tuple(public), copies, fingerprints, moves)
