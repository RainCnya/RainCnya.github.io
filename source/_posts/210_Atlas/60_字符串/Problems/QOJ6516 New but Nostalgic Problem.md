---
title: QOJ6516 New but Nostalgic Problem
tags:
  - 字符串/Trie
  - 字符串/LCP
status: solved
categories:
  - 210_Atlas
  - 60_字符串
  - Problems
abbrlink: e9bb5639
date: 2026-12-17 00:00:00
updated: 2026-12-17 00:00:00
---

# QOJ6516 New but Nostalgic Problem

> [!question] [New but Nostalgic Problem - 题目 - QOJ.ac](https://qoj.ac/problem/6516/statement/zh_cn)
> 
> 从 $n$ 个小写字母字符串中选取 $k$ 个不同下标。对选出的字符串两两求最长公共前缀，取字典序最大的一个作为本次选择的结果，求所有选择中字典序最小的结果。答案为空串时输出 `EMPTY`。
>
> 数据规模：每组满足 $2\le k\le n\le 10^6$，所有测试中字符串总长至多为 $10^6$。

这是当时赛场上想了一半的题。本质是一个字典序 + LCP 的字符串问题。

既然涉及到 【最长公共前缀】，那就很显然想到 Trie 这个数据结构。两两取 LCP，为了让最小化最大的 LCP，应该尽可能让字符串分散到 Trie 树上的不同分支。

那就应该尽可能让选出的字符串分散到不同分支，若是刚好能每个分支都分到一个，那 LCP 都是 空集，也就是最小的，如果分完了还有多，那就优先从字典序小的开始塞，直到塞完为止，最后一个有两个字符串的分支，就是当前位置最小的 LCP 字符。

节点容量可以用一个例子说明。字符串为 `a`、`aa`、`aab`、`aac`、`ad` 时，前缀 `a` 对应的节点上恰好结束 1 个字符串，直接子分支有 2 个，分别以 `aa` 和 `ad` 为前缀。因此，若要求任意两个选中字符串的 LCP 都不超过前缀 `a`，最多能选 3 个。

一般地，`ed[u]` 是恰好在节点 `u` 结束的字符串个数，`son[u]` 是它的非空直接子分支数。在节点 `u` 的子树内，若要求任意两个选中字符串的 LCP 都不超过该节点对应的前缀，所有恰好在 `u` 结束的字符串都能选，每个直接子分支最多选一个。因此最多能选 `ed[u] + son[u]` 个。

所以直接从 Trie 树上，一层一层模拟分配，然后做一次 DFS 搜索就可以了。

```cpp title:"QOJ-6516.cpp" fold
struct Trie {
/* ================================================== */
int nxt[maxn][26], cnt[maxn], ed[maxn], tot;

int getid( char c ) {
    if( 'a' <= c && c <= 'z' ) return c - 'a';
    return -1;
}

void init( ) {
    for( int i = 0; i <= tot; ++ i ) {
        for( int j = 0; j < 26; ++ j ) nxt[i][j] = 0;
        cnt[i] = ed[i] = 0;
    }
    tot = 0;
}

void insert( const string &s ) {
    for( char c : s ) if( getid( c ) == -1 ) return;
    int u = 0;
    cnt[u] ++;
    for( char c : s ) {
        int v = getid( c );
        if( !nxt[u][v] ) nxt[u][v] = ++ tot;
        u = nxt[u][v];
        cnt[u] ++;
    }
    ed[u] ++;
}
/* ================================================== */
} trie;

string ans;

void dfs( int u, int need ) {
    int sum = 0;
    for( int v = 0; v < 26; ++ v ) {
        if( trie.nxt[u][v] ) sum ++;
    }
    
    need -= trie.ed[u] + sum;
    if( need <= 0 ) return;

    for( int v = 0; v < 26; ++ v ) {
        int to = trie.nxt[u][v];
        if( !to ) continue;
        int sz = trie.cnt[to] - 1;
        if( need > sz ) {
            need -= sz;
        } else {
            ans.push_back( 'a' + v );
            dfs( to, need + 1 );
            return;
        }
    }
}

void solve( ) {
    int n = read( ), k = read( );

    trie.init( );
    for( int i = 1; i <= n; ++ i ) {
        string s;
        cin >> s;
        trie.insert( s );
    }

    ans.clear( );
    dfs( 0, k );
    if( ans.empty( ) ) cout << "EMPTY" << "\n";
    else cout << ans << "\n";
}
```

```cpp title:"LCP 的数组理解" fold
int lcp( const string &s, const string &t ) {
    int len = min( s.length( ), t.length( ) );
    int i = 0;
    while( i < len && s[i] == t[i] ) i ++;
    return i;
}

void solve( ) {
    int n = read( ), k = read( );

    vector<string> s( n );
    for( int i = 0; i < n; ++ i ) {
        cin >> s[i];
    }
    sort( s.begin( ), s.end( ) );

    vector<string> h;
    for( int i = 0; i + 1 < n; ++ i ) {
        int len = lcp( s[i], s[i+1] );
        h.push_back( s[i].substr( 0, len ) );
    }
    sort( h.begin( ), h.end( ) );
    
    if( h[k-2].empty( ) ) cout << "EMPTY" << "\n";
    else cout << h[k-2] << '\n';
}
```
