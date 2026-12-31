---
title: 'ABC482 A~F'
status: reviewed
categories:
  - 270_Solutions
  - ABC
abbrlink: 1acdc9d9
date: 2026-10-31 20:00:00
updated: 2026-11-01 00:00:00
---

# [Solution] ABC482

## 一、比赛概况

- **时间**：2026.10.31 20:00—21:40
- **结果**：ABCDEF | Rk.86
- **主要时间损耗**：思考

## 二、题解

### [A - Nigiri](https://atcoder.jp/contests/abc482/tasks/abc482_a)

> [!Question]
> 给定一个仅由字符 `o` 和 `.` 组成的字符串，判断 `o` 的个数是奇数还是偶数，分别输出 `odd` 或 `even`。
>
> 字符串长度满足 $1\le |S|\le 10$。

遍历字符串，统计 `o` 的个数，然后判断奇偶即可。没有 `o` 时个数为零，也属于偶数。

```cpp title:"AAA" fold
void solve( ) {
    string s;
    cin >> s;
    int cnt = 0;
    for( int i = 0; i < s.length( ); ++ i ) {
        if( s[i] == 'o' ) cnt ++;
    }
    if( cnt & 1 ) cout << "odd" << '\n';
    else cout << "even" << '\n';
}
```

### [B - Blank Bingo](https://atcoder.jp/contests/abc482/tasks/abc482_b)

> [!Question]
> 给定一个 $5\times 5$ 的棋盘，其中 `o` 表示已标记，`.` 表示未标记。求至少还需要标记多少格，才能让某一整行、整列或一条对角线全部被标记。

Bingo(宾果) 游戏知道不，就是练成一条线。

由于只需要填满一条线，所以可以分别计算每条线中 `.` 的个数，取最小值。

对于任意一条线，其中所有的 `.` 都必须填上，一共有五行、五列和两条对角线，共十二种选择枚举一下就行了。

```cpp title:"BBB" fold
void solve( ) {
    string s[6];
    for( int i = 1; i <= 5; ++ i ) {
        cin >> s[i];
        s[i] = " " + s[i];
    }

    int ans = 25;

    for( int i = 1; i <= 5; ++ i ) {
        int cnt = 0;
        for( int j = 1; j <= 5; ++ j ) {
            if( s[i][j] == '.' ) cnt ++;
        }
        ans = min( ans, cnt );
    }
    
    for( int i = 1; i <= 5; ++ i ) {
        int cnt = 0;
        for( int j = 1; j <= 5; ++ j ) {
            if( s[j][i] == '.' ) cnt ++;
        }
        ans = min( ans, cnt );
    }

    int cnt = 0;
    for( int i = 1; i <= 5; ++ i ) {
        if( s[i][i] == '.' ) cnt ++;
    }
    ans = min( ans, cnt );

    cnt = 0;
    for( int i = 1; i <= 5; ++ i ) {
        if( s[i][5 - i + 1] == '.' ) cnt ++;
    }
    ans = min( ans, cnt );

    cout << ans << '\n';
}
```

### [C - Band Count](https://atcoder.jp/contests/abc482/tasks/abc482_c)

> [!Question]
> 在一个 $H\times W$ 的网格中放有 $N$ 个棋子，位置分别为 $(R_i,C_i)$。有 $Q$ 次询问，每次统计某个连续行区间或连续列区间内的棋子数量。
>
> 数据规模满足 $H,W\le 10^9$，以及 $N,Q\le 3\times 10^5$。

如果只问行区间，那么一个棋子在哪一列并不影响答案，列区间同理。于是发现行和列的处理可以分开，区间查询不难想到可以用前缀和处理。

在 WA 了一发后注意到，题目给定的 $H, W \le 1e9$，这就不是数组能开的下的规模了，但是 $N \le 3e5$ 是一个很小的值，实际出现的行和列坐标，总共最多只有 $2N$ 个，所以可以使用 [[离散化]] 来处理。

查询闭区间 $[a,b]$ 时，令 `l = lower_bound( a )` ，`r = upper_bound( b )`。前者也是严格小于 $a$ 的坐标数量，后者也是不大于 $b$ 的坐标数量，因此答案就是对应前缀和的 $pre[r]-pre[l]$。

> 注：查询端点不一定进到离散化数组，所以这里我在查询的时候使用了两次二分。

预处理时间为 $O(N\log N)$，每次询问为 $O(\log N)$，总时间复杂度为 $O((N+Q)\log N)$，空间复杂度为 $O(N)$。

```cpp title:"CCC" fold
struct Disc {
/* ================================================== */
vector<ll> v;
void clear( ) { v.clear( ); }
void add( ll x ) { v.push_back( x ); }
void init( ) {
    sort( v.begin( ), v.end( ) );
    v.erase( unique( v.begin( ), v.end( ) ), v.end( ) );
}
int size( ) { return v.size( ); }
int get_idx( ll x ) { return lower_bound( v.begin( ), v.end( ), x ) - v.begin( ) + 1; }
ll get_val( int idx ) { return v[idx - 1]; }
/* ================================================== */
} disc; // 个人的离散化板子

int rs[maxn], cs[maxn];
int cc[maxn], rr[maxn];
int prec[maxn], prer[maxn];

void solve( ) {
    int h = read( ), w = read( ), n = read( ), q = read( );

    for( int i = 1; i <= n; ++ i ) {
        rs[i] = read( ), cs[i] = read( );
        disc.add( rs[i] ), disc.add( cs[i] );
    }
    disc.init( );

    for( int i = 1; i <= n; ++ i ) {
        int r = disc.get_idx( rs[i] );
        int c = disc.get_idx( cs[i] );
        rr[r] ++, cc[c] ++;
    }

    int m = disc.size( );

    for( int i = 1; i <= m; ++ i ) {
        prec[i] = prec[i-1] + cc[i];
    }

    for( int i = 1; i <= m; ++ i ) {
        prer[i] = prer[i-1] + rr[i];
    }

    for( int i = 1; i <= q; ++ i ) {
        int opt = read( ), a = read( ), b = read( );

        int l = lower_bound( disc.v.begin( ), disc.v.end( ), a ) - disc.v.begin( );
        int r = upper_bound( disc.v.begin( ), disc.v.end( ), b ) - disc.v.begin( );

        if( opt == 1 ) {
            cout << prer[r] - prer[l] << '\n';
        } else {
            cout << prec[r] - prec[l] << '\n';
        }
    }

}
```

### [D - Wannabe Zombie](https://atcoder.jp/contests/abc482/tasks/abc482_d)

> [!Question]
> 数轴上有 $N$ 个人，初始坐标严格递增，且都是偶数。人和僵尸都可以以不超过一的速度自由移动，人与僵尸相遇就会变成僵尸。分别令每个人成为初始唯一的僵尸，求所有人都变成僵尸所需的最短时间。
>
> 数据规模满足 $N\le 2\times 10^5$，坐标范围为 $[0,10^9]$。

由于要求的是最短时间，于是发现对于每个人来说，它的瓶颈是，最左端以及最右端的两个人。假设当前初始僵尸为第 $i$ 个人，记它到最左、最右两人的距离分别为 $L=X_i-X_1$ 和 $R=X_N-X_i$。

由于人和僵尸是可以双向奔赴的，所以时间要除以 $2$，于是我最开始的想法就是记录当前节点到 $lmid = \frac{L+X_{i}}{2}, rmid = \frac{R+X_{i}}{2}$ 的情况，到了一边，然后再回头去另一边。

但是发现过不了样例，重新阅读题目后发现，僵尸是可以感染的，也就是说，最终不止 “初始僵尸” 在场上，好吧，那再改改。

发现感染掉第一个人之后，可以让两个僵尸分别去两侧感染。恍然大悟，那就直接对每个初始位置都 check 一下左右两个方向感染的时间，然后取 $min$ 就好啦。

考虑第一次感染左侧，$d = X_i-X_{i-1}$，那么两人在 $d/2$ 时相遇。注意这段时间其他人也在移动，所以此时两侧剩下的距离分别是 $L-d$ 和 $R$。两个僵尸分别往两侧走，要等两边都感染完，因此总时间为 $T_L=\max(L-d,R)/2+d/2=\max(L,R+d)/2$。右侧同理，令 $d=X_{i+1}-X_i$，可以得到 $T_R=\max(R,L+d)/2$，于是直接计算即可。

然后需要特殊判断只有一个人的时候，此时不用感染了。

每个人只需检查两个邻居，总时间复杂度为 $O(N)$，保存坐标的空间复杂度为 $O(N)$。

```cpp title:"DDD" fold
ll a[maxn];

void solve( ) {
    int n = read( );
    for( int i = 1; i <= n; ++ i ) {
        a[i] = read( );
    }

    if( n == 1 ) {
        cout << 0 << '\n';
        return;
    }

    for( int i = 1; i <= n; ++ i ) {
        ll l = a[i] - a[1];
        ll r = a[n] - a[i];

        ll res = inf;
        if( i > 1 ) {
            ll d = a[i] - a[i-1];
            res = min( res, max( l, r + d ) / 2 );
        }
        if( i < n ) {
            ll d = a[i+1] - a[i];
            res = min( res, max( l + d, r ) / 2 );
        }
        // ll res = max( l, r ) / 2 + min( l, r );
        cout << res << '\n';
    }
}
```

### [E - Diameter Endpoint Colors](https://atcoder.jp/contests/abc482/tasks/abc482_e)

> [!Question]
> 给定一棵有 $N$ 个点的树，每个点有一种颜色。统计有多少对不同的同色点，它们之间的距离恰好等于树的直径。每对无序点只计算一次。
>
> 数据规模满足 $2\le N\le 2\times 10^5$，颜色范围为 $[1,N]$。

首先是一个树上问题，跟直径相关，于是掏出我的 DFS 板子先把直径算出来。

接着考虑，树上的直径唯一吗？显然是不唯一的，那么如何高效的处理呢？注意到，直径的具体条数不唯一，但是长度是唯一的，所以我们可以找到一条直径的中点，那么其他直径也一定通过这个中心点，我是不是在哪写过这个？ [[CF2253E Diameter Intersections]]

> [!tricks] 关于树直径的性质
> 直径长度为偶数时，中心是一个点；直径长度为奇数时，中心是一条边。
> 以中心为基准，树中任意点到中心的距离都不会超过直径的一半。因此，距离达到直径的点对必须在中心两侧。

那么接下来分类讨论一下就行了，感觉。

#### 直径长度为奇数

那么此时存在中心边，也就是两个中心点，那么删掉中心边后，分别在两边找到距离中心距离为 $\lfloor Diam / 2\rfloor$ 的点，然后统计即可。

因此，先用 `map` 统计一侧的颜色数量，再遍历另一侧。遇到颜色为 $c$ 的候选点，就加上第一侧颜色为 $c$ 的点数，这就保证了每对只会被统计一次。

#### 直径长度为偶数

此时只有一个中心点，那么以中心点为根，所有到中心距离为 $\lfloor Diam / 2 \rfloor$ 的点都可能作为直径端点。

但这时候就需要处理了，因为两个点如果属于中心的东一个儿子子树，它们之间的路径不会经过中心，所以这条路径长度也就小于 $Diam$，于是我们需要选取不同儿子子树之间的候选点。

这里我采用分组计数，对每个儿子子树先收集到中心距离为 $Diam/2$ 的候选点，再计算贡献，最后将整组加入统计。查询时只包含之前子树的信息，因此不会误计同一子树的点对。按组处理后，每对合法点会在较晚处理的那一组中被统计一次，就避免了重复的情况。

DFS 与分组均为线性时间；按原代码使用 `map` 和 `set`，总时间复杂度为 $O(N\log N)$，空间复杂度为 $O(N)$。答案可能达到点对数量级，需要使用 `long long`。

```cpp title:"EEE" fold
int col[maxn];
vector<int> adj[maxn];
ll dis[maxn];
int fa[maxn], ed;

void dfs( int u, int p ) {
    dis[u] = dis[p] + 1, fa[u] = p;
    if( ed == 0 || dis[u] > dis[ed] ) ed = u;
    for( int v: adj[u] ) {
        if( v == p ) continue;
        dfs( v, u );
    }
}

vector<int> nodes;
void dfs2( int u, int p, int need ) {
    dis[u] = dis[p] + 1;
    if( dis[u] == need ) {
        nodes.push_back( u );
        return;
    }
    for( int v : adj[u] ) {
        if( v == p ) continue;
        dfs2( v, u, need );
    }
}

void solve( ) {
    int n = read( );

    for( int i = 1; i < n; ++ i ) {
        int u = read( ), v = read( );
        adj[u].push_back( v );
        adj[v].push_back( u );
    }

    for( int i = 1; i <= n; ++ i ) {
        col[i] = read( );
    }

    int s, t;
    memset( dis, -1, sizeof dis );
    ed = 0; dfs( 1, 0 ); s = ed;
    ed = 0; dfs( s, 0 ); t = ed;

    int Diam = dis[t];

    int cur = t;
    for( int i = 1; i <= Diam / 2; ++ i ) {
        cur = fa[cur];
    }

    map<ll, ll> mp;
    if( Diam & 1 ) {
        int mid1 = cur, mid2 = fa[cur];

        memset( dis, -1, sizeof dis );
        dfs( mid1, mid2 );

        for( int i = 1; i <= n; ++ i ) {
            if( dis[i] == Diam / 2 ) {
                mp[col[i]] ++;
            }
        }

        memset( dis, -1, sizeof dis );
        dfs( mid2, mid1 );
        
        ll ans = 0;
        for( int i = 1; i <= n; ++ i ) {
            if( dis[i] == Diam / 2 ) {
                ans += mp[col[i]];
            }
        }
        cout << ans << '\n';

    } else {
        int mid = cur;

        memset( dis, -1, sizeof dis );
        dis[mid] = 0;
        
        ll ans = 0;
        for( int v : adj[mid] ) {
            nodes.clear( );
            dfs2( v, mid, Diam / 2 );
            for( int u : nodes ) {
                ans += mp[col[u]];
            }
            for( int u : nodes ) {
                mp[col[u]] ++;
            }
        }
        cout << ans << '\n';
    }
}
```

### [F - Mod M Divisor](https://atcoder.jp/contests/abc482/tasks/abc482_f)

> [!Question]
> 给定正整数 $N,M$，对每个余数 $k\in[0,M-1]$，求最小正整数 $t$，使得 $N^t$ 存在一个正约数 $x$，满足 $x\equiv k\pmod M$。不存在时输出负一。
>
> 数据规模满足 $N\le 10^{14}$，以及 $M\le 4\times 10^5$。

数论.....

一个数，什么时候才能成为 $N^t$ 的因数呢？

Example: $N = 6, M = 7$，然后以 $5$ 为例，发现 $5 + 7 = 12 = 2^2 \cdot 3$ 可以整除 $6^2$，所以可以把状态压缩到余数类里。

由于最后是计算最小的 $t$，那么不妨从 $1$ 出发，经过 $t$ 次能到达的余数类里的状态，是不是都是 $t$ 步内合法的呢？

那就转化成了一个图上的最短路问题，这里就有一个卡点，如果 $N$ 很大，那就会存在非常多的因数，直接枚举转移显然是会 T 掉的...

反正也是一轮一轮转移，不妨按照质因子来转移，每一个质因子选或不选，一轮凑下来刚好就能考虑到所有情况，于是前期数论的推导就这样结束了。

将 $N$ 的质因子按重复的数展开为 $p_0,p_1,\ldots,p_{s-1}$。注意重复的质因子也要保留，例如 $12$ 应当拆成 `2, 2, 3`，这样一轮中才能选出 $12$ 的所有因数。

设状态 $(r, idx)$ 表示当前乘积模 $M$ 的余数为 $r$，接下来处理这一轮的第 $idx$ 个质因子。

不选它，那么保持余数不变；选择它，那么余数变为 $r \leftarrow r \cdot p[idx] \pmod{M}$。中间的转移代价都是 $0$，只有在最后一个质因子处理完往下一轮转移的时候，转移代价才为 $1$。

初始状态为 $(1\bmod M,0)$，距离为 $0$，最后读取状态 $(k,0)$ 的最短距离即可。

由于边权只有 0 / 1，可以直接使用 0-1 BFS，这里为了避免对 BFS 做优化，直接使用了 Dijkstra 求最短路，也是可以实现的。

> 注：当 $N=1$ 时没有质因子，需要单独处理。不过题目要求正整数，所以可达答案还要和 1 取max。

设质因子按重数共有 $s$ 个，图中有 $sM$ 个状态，每个状态只有两条出边，因此 Dijkstra 的时间复杂度为 $O(sM\log(sM))$，另需加上试除分解的时间。

```cpp title:"FFF" fold
struct State {
    int r, idx;
    ll d;
    bool operator< ( const State &oth ) const {
        return d > oth.d;
    }
};

ll dis[50][maxn];

void solve( ) {
    ll n = read( );
    ll m = read( );

    ll tmp = n;
    vector<ll> facs;
    for( ll i = 2; i <= tmp / i; ++ i ) {
        while( tmp % i == 0 ) {
            tmp /= i;
            facs.push_back( i );
        }
    }
    if( tmp > 1 ) facs.push_back( tmp );

    if( n == 1 ) {
        for( int k = 0; k < m; ++ k ) {
            if( k == 1 % m ) cout << 1 << ' ';
            else cout << -1 << ' ';
        }
        cout << '\n';
        return;
    }

    int sz = facs.size( );
    for( int i = 0; i < sz; ++ i ) {
        facs[i] %= m;
        for( int j = 0; j <= m; ++ j ) {
            dis[i][j] = inf;
        }
    }

    // debug( facs );

    priority_queue<State> pq;
    dis[0][1 % m] = 0;
    pq.push({ 1 % m, 0, 0 });

    while( !pq.empty( ) ) {
        auto [r, idx, d] = pq.top( );
        pq.pop( );

        if( d > dis[idx][r] ) continue;

        int nxt = idx + 1;
        int w = 0;
        if( nxt == sz ) {
            nxt = 0, w = 1;
        }

        if( d + w < dis[nxt][r] ) {
            dis[nxt][r] = d + w;
            pq.push({ r, nxt, dis[nxt][r] });
        }

        int nr = 1ll * r * facs[idx] % m;
        if( d + w < dis[nxt][nr] ) {
            dis[nxt][nr] = d + w;
            pq.push({ nr, nxt, dis[nxt][nr] });
        } 
    }

    for( int k = 0; k < m; ++ k ) {
        if( dis[0][k] == inf ) cout << -1 << " ";
        else cout << max( 1ll, dis[0][k] ) << " ";
        cout << '\n';
    }

}
```

### G

G 显然是一道难度超出我能力范围两个数量级的玩意 Skip 了。