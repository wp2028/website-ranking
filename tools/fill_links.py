"""补齐「链接待补充」的站点。

用法（在 website-ranking 目录下）：
    python3 tools/fill_links.py

- 读取 tools/pending.json，逐个（单线程、每次间隔 3 秒）查询站点的真实地址；
- 成功的条目写回 assets/data.js，并从 pending.json 中移除；
- 一旦对方返回 429（限流），立即停止并显示需等待的时间，进度已保存，之后重跑即可继续。
"""
import json, re, sys, time, urllib.error, urllib.request
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / 'assets' / 'data.js'
PENDING = ROOT / 'tools' / 'pending.json'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
RX = re.compile(r'<a class="favicon-bar-domain[^"]*" href="([^"]+)"[^>]*>\s*<span class="site_url">([^<]+)</span>')
REDIR = re.compile(r'theporndude\.com|pdude\.link', re.I)
TRACK = {'promo', 'promoid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref', 'aff', 'affid', 'campaign', 'track', 'nats'}


def clean(u):
    p = urlsplit(u)
    host = p.netloc.lower()
    labels = host.split('.')
    if len(labels) > 2 and re.fullmatch(r'(the)?porndude', labels[0]):
        host = '.'.join(labels[1:])
    qs = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True) if k.lower() not in TRACK and 'porndude' not in v.lower()]
    return urlunsplit((p.scheme or 'https', host, p.path or '/', urlencode(qs), ''))


def compact(u):
    m = re.fullmatch(r'https://([^/?#]+)/', u)
    return m.group(1) if m else u


def lookup(url):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9'})
    with urllib.request.urlopen(req, timeout=25) as r:
        buf = b''
        while True:
            chunk = r.read(16384)
            if not chunk:
                return None
            buf += chunk
            m = RX.search(buf.decode('utf-8', 'ignore'))
            if m:
                href, dom = m.group(1), m.group(2).strip()
                if not REDIR.search(href):
                    return clean(href)
                return clean('https://' + dom.strip('/').lower() + '/')


def main():
    src = DATA.read_text(encoding='utf-8')
    head, body = src.split('window.NOX = ', 1)
    data = json.loads(body.rstrip().rstrip(';'))
    pending = json.loads(PENDING.read_text(encoding='utf-8'))
    print(f'待补 {len(pending)} 个')
    left, filled = [], 0
    stop = False
    for i, p in enumerate(pending):
        if stop:
            left.append(p); continue
        try:
            link = lookup(p['review'])
        except urllib.error.HTTPError as e:
            if e.code == 429:
                wait = e.headers.get('Retry-After', '?')
                print(f'被限流（429），需等待约 {wait} 秒后再运行。进度已保存。')
                stop = True; left.append(p); continue
            link = None
        except Exception:
            link = None
        if link:
            for slug, _, lst in data['cats']:
                if slug != p['cat']:
                    continue
                for row in lst:
                    if row[0] == p['name'] and not row[1]:
                        row[1] = compact(link)
            filled += 1
            print(f'  ✓ {p["name"]} → {link}')
        else:
            left.append(p)
            print(f'  · {p["name"]}：未取到')
        time.sleep(3)
    if filled:  # 只有真的补上了链接才改数据和更新日期
        data['updated'] = time.strftime('%Y-%m-%d')
        DATA.write_text(head + 'window.NOX = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    PENDING.write_text(json.dumps(left, ensure_ascii=False, indent=0), encoding='utf-8')
    print(f'本次补齐 {filled} 个，剩余 {len(left)} 个。')


if __name__ == '__main__':
    sys.exit(main())
