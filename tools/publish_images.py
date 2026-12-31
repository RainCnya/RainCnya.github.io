"""Resolve selected shared images and legacy embeds before writing anything."""
from pathlib import Path, PurePosixPath
import re

EMBED = re.compile(r'!\[\[([^|\]\n]+)(?:\|[^\]\n]*)?\]\]')
FENCE = re.compile(r'^\s*(`{3,}|~{3,})')
RASTER = {'.webp', '.jpg', '.jpeg', '.gif', '.png', '.avif'}

IMAGE_EXTS = RASTER | {'.svg'}

def image_refs(body):
    fence = None
    for line in body.splitlines():
        mark = FENCE.match(line)
        if mark:
            marker = mark[1]
            if not fence:
                fence = marker
            elif marker.startswith(fence):
                fence = None
        elif not fence:
            for m in EMBED.finditer(re.sub(r'`[^`]*`', '', line)):
                target = m[1].strip().replace('\\', '/')
                if target.startswith('200_Publish/'):
                    target = target[len('200_Publish/'):]
                if PurePosixPath(target).suffix.lower() in IMAGE_EXTS:
                    yield target

def checked_destination(root, rel):
    current = root
    for part in rel.parts:
        current /= part
        if current.is_symlink() or getattr(current, 'is_junction', lambda: False)():
            raise ValueError('Unexpected link in image destination: '+str(current))
    if not current.resolve().is_relative_to(root.resolve()):
        raise ValueError('Image outside repository')
    return current

def legacy_source(shared, vault, ref):
    """Prefer an exact relative path. Never choose among duplicate basenames."""
    matches = []
    filename = PurePosixPath(ref).name
    for base in (shared, vault):
        if base is None or not base.is_dir():
            continue
        if base.is_symlink() or base.is_junction():
            raise ValueError('Linked attachment directory')
        direct = checked_destination(base, PurePosixPath(ref))
        if '/' in ref and direct.is_file():
            matches.append(direct)
            continue
        for folder, dirs, files in base.walk():
            dirs[:] = [d for d in dirs if not (folder/d).is_junction() and not (folder/d).is_symlink()]
            for f in files:
                if f.casefold() == filename.casefold():
                    matches.append(checked_destination(base, (folder/f).relative_to(base)))
    if len(matches) > 1:
        raise ValueError('Ambiguous image: '+filename)
    return matches[0] if matches else None


def move_images(moves, copies):
    # Create all private destinations exclusively and verify before removing any source.
    original = {source: data for source, data in copies.values()}
    for src, dest in moves.items():
        if dest.exists() or src.read_bytes() != original[src]:
            raise ValueError('Attachment changed: '+src.name)
    for src, dest in moves.items():
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as stream:
            stream.write(original[src])
    for src, dest in moves.items():
        if dest.read_bytes() != original[src] or src.read_bytes() != original[src]:
            raise ValueError('Attachment changed during move: '+src.name)
    for src in moves:
        src.unlink()


def plan_images(root, paths, *, vault=None, moves=None):
    """Inputs are already validated file paths relative to the repository."""
    root = Path(root)
    paths = list(dict.fromkeys(paths))
    private = [p for p in paths if p.casefold().startswith('source/_posts/attachments/')]
    public = [p for p in paths if p not in private]
    notes = [p for p in public if p.lower().endswith('.md')]
    if private and len(notes) != 1:
        raise ValueError('Select shared images with exactly one note')
    copies = {}
    used = set()
    shared = (root/'source/_posts').resolve()/'Attachments'
    if moves is None:
        moves = {}
    for name in notes:
        text = (root/name).read_text(encoding='utf-8-sig')
        fm = re.match(r'^---\s*\n(.*?)\n---(?:\n|$)', text, re.S)
        if not fm:
            raise ValueError('Missing front matter: '+name)
        refs = set(image_refs(text[fm.end():]))
        if not refs:
            continue
        abbr = re.search(r"""^abbrlink:[ \t]*['"]?([a-zA-Z0-9_-]+)['"]?[ \t]*(?:#.*)?$""",fm[1],re.M)
        if not abbr:
            raise ValueError('Use a stable alphanumeric abbrlink for shared images: '+name)
        seen = set()
        for ref in sorted(refs):
            filename = PurePosixPath(ref).name
            if filename.casefold() in seen:
                raise ValueError('Image basename collision: '+filename)
            seen.add(filename.casefold())
            if any(part in ('', '.', '..') or part != part.rstrip(' .') or
                   set(':"*?<>|').intersection(part) for part in ref.split('/')):
                raise ValueError('Invalid attachment path: '+ref)
            dest = PurePosixPath('source/img/posts',abbr[1],filename)
            target = checked_destination(root, dest)
            if ref.split('/')[0].casefold() != 'attachments':
                # The renderer uses an existing central image first, then the post folder.
                if not target.exists() and ((root/name).with_suffix('')/filename).is_file():
                    continue
                src = legacy_source(shared, vault, ref)
                if target.is_file():
                    if src and src.read_bytes() != target.read_bytes():
                        raise ValueError('Existing public image differs. Use a new name: '+filename)
                    if dest.as_posix() not in public:
                        public.append(dest.as_posix())
                    continue
                if src is None:
                    raise ValueError('Missing image: '+ref)
                if vault and src.is_relative_to(vault):
                    local = checked_destination(shared, Path(Path(name).stem)/filename)
                    if shared.is_symlink() or shared.is_junction() or local.exists() or (
                            src in moves and moves[src] != local) or (
                            src not in moves and local in moves.values()):
                        raise ValueError('Conflicting attachment move: '+filename)
                    moves[src] = local
                copies[dest.as_posix()] = (src, src.read_bytes())
                continue
            if not ref.startswith('Attachments/') or dest.suffix.lower() not in RASTER:
                raise ValueError('Use the exact Attachments/ prefix and a raster image')
            source = 'source/_posts/'+ref
            if source not in private:
                if not target.is_file():
                    raise ValueError('Select the referenced image explicitly: '+ref)
                continue
            used.add(source)
            data = (root/source).read_bytes()
            if target.exists() and target.read_bytes() != data:
                raise ValueError('Existing public image differs. Use a new name: '+str(dest))
            copies[dest.as_posix()] = (source, data)
    if set(private) != used:
        raise ValueError('Unused or unsupported attachment. Select only referenced raster images.')
    return public + [name for name in copies if name not in public], copies

def create_images(root, copies):
    for name, (_, data) in copies.items():
        dest = checked_destination(Path(root), PurePosixPath(name))
        if dest.exists():
            if dest.read_bytes() != data:
                raise ValueError('Image changed: '+name)
            continue
        dest.parent.mkdir(parents=True, exist_ok=True)
        with dest.open('xb') as stream:
            stream.write(data)
