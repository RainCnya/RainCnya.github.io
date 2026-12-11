import pathlib, re, subprocess, sys
root = pathlib.Path(__file__).resolve().parents[1]
junction = root / 'source/_posts'
publish = pathlib.Path(r'H:\MiQiu\200_Publish')
held = {p.casefold() for p in ["source/_posts/210_Atlas/10_数据结构/11_树形结构/树状数组/Pasted image 20260119225818.png","source/_posts/210_Atlas/20_图论/生成树题型整理.md","source/_posts/210_Atlas/30_动态规划/旧笔记/背包DP.md","source/_posts/210_Atlas/30_动态规划/线性DP.md","source/_posts/210_Atlas/40_数学/公平组合博弈建模.md","source/_posts/220_Library/00_基础算法/02_解题思维/交互/CF2196C1 Interactive Graph (Simple Version)/Pasted image 20260212100703.png","source/_posts/220_Library/00_基础算法/04_搜索战术/ZJ2022M BpbBppbpBB/Pasted image 20260124213409.png","source/_posts/220_Library/20_图论/21_图论基础/例题/P1119 灾后重建.md","source/_posts/220_Library/20_图论/21_图论基础/例题/P1993 小K的农场.md","source/_posts/220_Library/30_动态规划/图形DP/P2656 采蘑菇.md","source/_posts/220_Library/30_动态规划/图形DP/P3953 逛公园.md","source/_posts/220_Library/30_动态规划/图形DP/P4316 绿豆蛙的归宿.md","source/_posts/220_Library/30_动态规划/图形DP/P6772 美食家.md","source/_posts/220_Library/30_动态规划/图形DP/P7077 函数调用.md","source/_posts/220_Library/30_动态规划/树形DP/P2986 Great Cow Gathering G.md","source/_posts/220_Library/30_动态规划/线性DP/ABC442F Diagonal Separation 2.md","source/_posts/220_Library/30_动态规划/线性DP/CF2193F Pizza Delivery.md","source/_posts/220_Library/30_动态规划/线性DP/CF2194E The Turtle Strikes Back.md","source/_posts/220_Library/30_动态规划/线性DP/P1006 传纸条.md","source/_posts/220_Library/30_动态规划/线性DP/P1052 过河.md","source/_posts/220_Library/30_动态规划/线性DP/P1544 三倍经验.md","source/_posts/220_Library/30_动态规划/线性DP/P1874 快速求和.md","source/_posts/220_Library/30_动态规划/线性DP/P4933 大师.md","source/_posts/240_Math/03_数论/01_整数分解与筛法.md","source/_posts/240_Math/03_数论/02_同余方程与逆元.md","source/_posts/240_Math/03_数论/04_模意义下的指数问题.md","source/_posts/270_Solutions/NKSummer/NKSummer4.md","source/_posts/280_Study/XCPC_综合题单.md","source/_posts/HomePage.md"]}
remote = 'https://github.com/RainCnya/RainCnya.github.io.git'

def git(*args):
    return subprocess.check_output(['git', '-c', 'core.hooksPath=NUL', '--literal-pathspecs', *args], cwd=root).decode('utf-8').strip()

def require(ok, message):
    if not ok:
        raise ValueError(message)

def main():
    args = sys.argv[1:]
    dry = bool(args and args[0] == '--dry-run')
    if dry:
        args.pop(0)
    require(str(root) == r'H:\Hexo_Blog' and junction.is_junction() and junction.resolve() == publish.resolve(), 'Unexpected workspace or Junction')
    require(git('branch','--show-current') == 'main' and git('remote','get-url','origin') == remote, 'Unexpected branch or remote')
    require(not git('diff','--cached','--name-only'), 'Existing staged changes. Stop.')
    paths = []
    for value in args or input('Enter source/_posts paths separated by semicolons: ').split(';'):
        path = pathlib.PurePosixPath(value.strip().replace('\\','/'))
        name = path.as_posix()
        require(name.startswith('source/_posts/') and '..' not in path.parts and ':' not in name, 'Path outside article scope')
        require('temp' not in [x.casefold() for x in path.parts] and 'abc482' not in name.casefold() and name.casefold() not in held, 'Held or private path: '+name)
        item = root / path
        require(item.is_file() and item.resolve().is_relative_to(publish.resolve()), 'Missing or outside Publish: '+name)
        for entry in [item, *item.parents]:
            if entry == junction:
                break
            require(not entry.lstat().st_file_attributes & 1024, 'Unexpected link: '+name)
        require(item.suffix.lower() in {'.md','.png','.jpg','.jpeg','.gif','.svg','.webp','.pdf','.avif'}, 'Unsupported file type')
        if item.suffix.lower() == '.md':
            fm = re.match(r'^---\s*\n(.*?)\n---(?:\n|$)', item.read_text(encoding='utf-8-sig'), re.S)
            require(fm and re.search(r'^abbrlink:[ \t]*\S+', fm[1], re.M), 'Missing stable abbrlink: '+name)
            require(not re.search(r"""^\s*(?:status\s*:\s*['"]?developing\b|published\s*:\s*false\b)""", fm[1], re.M|re.I), 'Unpublished: '+name)
        paths.append(name)
    paths = list(dict.fromkeys(paths))
    if not dry:
        git('fetch','origin','refs/heads/main:refs/remotes/origin/main')
    require(git('rev-parse','HEAD') == git('rev-parse','origin/main'), 'Local main differs from origin/main. Stop.')
    print('Selected paths:\n'+'\n'.join(paths))
    if dry or input('Type PUBLISH to commit and push these paths: ') != 'PUBLISH':
        return
    git('add','--',*paths)
    fields = git('diff','--cached','--name-status','-z').split('\0')
    if fields == ['']:
        print('No changes to publish.')
        return
    require(not fields[-1] and all(s in {'A','M'} and p in paths for s,p in zip(fields[::2],fields[1::2])), 'Unexpected staged delta. Stop.')
    git('commit','-m','chore: update selected blog content')
    git('push','origin','HEAD:refs/heads/main')
    print('Published.')

if __name__ == '__main__':
    try:
        main()
    except (ValueError, OSError, subprocess.CalledProcessError) as error:
        raise SystemExit(str(error))
