"""把各分类详情页里的全部站点补进 assets/data.js（顺带补齐「链接待补充」的条目）。

用法（在 website-ranking 目录下）：
    python3 tools/fetch_more.py            # 抓取 + 解析链接 + 合并
    python3 tools/fetch_more.py --offline  # 只用已缓存的页面和链接重新合并，不联网

做法：
1. 逐个下载分类页（缓存到 tools/cache/pages/），只取站点名和链接，不取任何介绍文字；
2. 链接若指向原站评测页或跳转短链，再读一次评测页拿到真实地址（缓存到 tools/cache/links.json）；
3. 按分类页的完整排序合并进 data.js；首页已有、分类页没出现的条目保留在末尾，不会丢；
4. 单线程、默认每次请求间隔 4 秒；一旦返回 429（限流）立即停下并保存进度，之后重跑会从断点继续。
"""
import argparse, json, re, shutil, sys, time, urllib.error, urllib.request
from datetime import datetime, timedelta
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit, parse_qsl, urlencode

BASE = 'https://theporndude.com/zh/'
UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'
REDIR = re.compile(r'theporndude\.com|pdude\.link', re.I)
SELF = re.compile(r'porndude', re.I)  # 原站自家推广，视为广告
TRACK = {'promo', 'promoid', 'utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'ref', 'aff', 'affid', 'campaign', 'track', 'nats'}
ADDR = re.compile(r'<a class="favicon-bar-domain[^"]*" href="([^"]+)"[^>]*>\s*<span class="site_url">([^<]+)</span>')
MANUAL = {'GroobyVR': 'https://www.groobyvr.com/', 'CzechAV': 'https://www.czechav.com/', 'Czech Casting': 'https://www.czechcasting.com/'}


class RateLimited(Exception):
    def __init__(self, wait):
        self.wait = wait


# ---------- 链接整理 ----------
def clean(u):
    p = urlsplit(u)
    host = p.netloc.lower()
    labels = host.split('.')
    if len(labels) > 2 and re.fullmatch(r'(the)?porndude', labels[0]):
        host = '.'.join(labels[1:])          # porndude.xxx.com → xxx.com
    qs = [(k, v) for k, v in parse_qsl(p.query, keep_blank_values=True) if k.lower() not in TRACK and 'porndude' not in v.lower()]
    return urlunsplit((p.scheme or 'https', host, p.path or '/', urlencode(qs), ''))


def compact(u):
    m = re.fullmatch(r'https://([^/?#]+)/', u)
    return m.group(1) if m else u


def norm(name):
    return re.sub(r'\s+', ' ', name).strip().lower()


# ---------- 网络 ----------
def get(url, stop_when=None):
    req = urllib.request.Request(url, headers={'User-Agent': UA, 'Accept-Language': 'zh-CN,zh;q=0.9'})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            buf = b''
            while True:
                chunk = r.read(32768)
                if not chunk:
                    break
                buf += chunk
                if stop_when and stop_when.search(buf.decode('utf-8', 'ignore')):
                    break
            return buf.decode('utf-8', 'ignore')
    except urllib.error.HTTPError as e:
        if e.code == 429:
            raise RateLimited(e.headers.get('Retry-After'))
        raise


# ---------- 分类页解析（只取站点 id / 名称 / 链接 / 评测页） ----------
class SiteParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.sites, self.cur, self.depth, self.cap, self.buf = [], None, 0, False, ''

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if self.cur is None:
            if a.get('data-site-id') and tag in ('li', 'div', 'article'):
                self.cur = {'id': a['data-site-id'], 'name': '', 'url': None, 'review': None, 'tag': tag}
                self.depth = 1
            return
        if tag == self.cur['tag']:
            self.depth += 1
        if tag != 'a':
            return
        cls = (a.get('class') or '').split()
        href = a.get('href') or ''
        if 'review' in cls or re.search(r'theporndude\.com/zh/\d+/', href):
            self.cur['review'] = self.cur['review'] or href
        if self.cur['url'] is None and href and ('link-analytics' in cls or 'review' not in cls):
            self.cur['url'] = href
            self.cap, self.buf = True, ''

    def handle_endtag(self, tag):
        if self.cur is None:
            return
        if tag == 'a' and self.cap:
            self.cur['name'] = self.cur['name'] or self.buf.strip()
            self.cap = False
        if tag == self.cur['tag']:
            self.depth -= 1
            if self.depth == 0:
                if self.cur['name'] and self.cur['url']:
                    if not self.cur['review'] and re.search(r'theporndude\.com', self.cur['url']):
                        self.cur['review'] = self.cur['url']
                    self.sites.append(self.cur)
                self.cur = None

    def handle_data(self, d):
        if self.cap:
            self.buf += d


def parse_sites(html):
    # 只看正文，跳过页头页脚里的推荐位
    m = re.search(r'<main[\s>].*?</main>', html, re.S)
    p = SiteParser()
    p.feed(m.group(0) if m else html)
    seen, out = set(), []
    for s in p.sites:
        if s['id'] in seen:
            continue
        seen.add(s['id'])
        out.append(s)
    return out


def extra_fragments(html):
    """分类页若把后续条目放在懒加载索引里（如 includes/pi/*.json），一并找出来。"""
    return sorted(set(re.findall(r'(?:https://theporndude\.com)?/includes/pi/[\w.\-]+\.json', html)))


# ---------- 主流程 ----------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--offline', action='store_true', help='不联网，只用缓存重新合并')
    ap.add_argument('--delay', type=float, default=4.0, help='两次请求的间隔秒数（默认 4）')
    ap.add_argument('--root', default=str(Path(__file__).resolve().parent.parent))
    args = ap.parse_args()

    root = Path(args.root)
    data_js = root / 'assets' / 'data.js'
    tools = root / 'tools'
    pages_dir = tools / 'cache' / 'pages'
    pages_dir.mkdir(parents=True, exist_ok=True)
    links_path = tools / 'cache' / 'links.json'
    links = json.loads(links_path.read_text(encoding='utf-8')) if links_path.exists() else {}
    expected = json.loads((tools / 'expected.json').read_text(encoding='utf-8')) if (tools / 'expected.json').exists() else {}
    pending_old = json.loads((tools / 'pending.json').read_text(encoding='utf-8')) if (tools / 'pending.json').exists() else []

    src = data_js.read_text(encoding='utf-8')
    head, body = src.split('window.NOX = ', 1)
    data = json.loads(body.rstrip().rstrip(';'))

    def save_links():
        links_path.write_text(json.dumps(links, ensure_ascii=False), encoding='utf-8')

    def wait_note(e):
        try:
            t = datetime.now() + timedelta(seconds=int(e.wait))
            return f'约 {int(e.wait) // 3600} 小时 {int(e.wait) % 3600 // 60} 分（{t:%m-%d %H:%M} 之后）'
        except (TypeError, ValueError):
            return '一段时间'

    limited = None

    # 1) 分类页
    page_sites = {}
    for slug, name, _ in data['cats']:
        f = pages_dir / f'{slug}.html'
        if not f.exists():
            if args.offline or limited:
                continue
            try:
                html = get(BASE + slug)
                for frag_url in extra_fragments(html):
                    time.sleep(args.delay)
                    full = frag_url if frag_url.startswith('http') else 'https://theporndude.com' + frag_url
                    frag = get(full)
                    try:
                        html += '\n<main>' + ''.join(x for x in json.loads(frag) if isinstance(x, str)) + '</main>'
                    except ValueError:
                        pass
                f.write_text(html, encoding='utf-8')
                time.sleep(args.delay)
            except RateLimited as e:
                limited = e
                print(f'分类页抓取被限流（429），需等待{wait_note(e)}。进度已保存。')
                continue
            except Exception as e:
                print(f'  ! {name}：{e}')
                continue
        sites = parse_sites(f.read_text(encoding='utf-8'))
        page_sites[slug] = sites
        exp = expected.get(slug)
        want = exp['home'] + exp['more'] if exp else None
        flag = '' if want is None or len(sites) >= want else f'  ← 预期约 {want}，可能有未加载的部分'
        print(f'  {name}: {len(sites)} 个{flag}')

    # 2) 解析真实链接
    def final_of(s):
        u = s['url']
        if u and not REDIR.search(u):
            return clean(u)
        r = links.get(s['id'])
        if r:
            href, dom = r
            if href and not REDIR.search(href):
                return clean(href)
            if dom:
                return clean('https://' + dom.strip('/').lower() + '/')
        return MANUAL.get(s['name'])

    known = {(slug, norm(n)): u for slug, _, lst in data['cats'] for n, u in lst if u}
    todo = []
    for slug, sites in page_sites.items():
        for s in sites:
            if (slug, norm(s['name'])) in known or final_of(s) or not s['review'] or s['id'] in links:
                continue
            todo.append(s)
    for p in pending_old:  # 上次没补上的
        if p.get('id') and p['id'] not in links and not any(t['id'] == p['id'] for t in todo):
            todo.append({'id': p['id'], 'name': p['name'], 'url': p['review'], 'review': p['review']})

    if todo and not args.offline and not limited:
        print(f'需要查询真实链接：{len(todo)} 个（每 {args.delay:g} 秒 1 个，约 {len(todo) * (args.delay + 0.6) / 60:.0f} 分钟）')
        for i, s in enumerate(todo, 1):
            try:
                html = get(s['review'], stop_when=ADDR)
                m = ADDR.search(html)
                links[s['id']] = [m.group(1), m.group(2).strip()] if m else None
            except RateLimited as e:
                limited = e
                print(f'查询链接被限流（429），需等待{wait_note(e)}。已完成 {i - 1}/{len(todo)}，进度已保存。')
                break
            except Exception:
                pass
            if i % 50 == 0:
                save_links()
                print(f'  … {i}/{len(todo)}')
            time.sleep(args.delay)
        save_links()

    # 3) 合并
    out_cats, pending, added, dropped = [], [], 0, 0
    for slug, name, lst in data['cats']:
        # 现有条目按名称排队（同一分类里可能有重名但域名不同的站点，逐个对应，不合并）
        queue = {}
        for idx, (n, u) in enumerate(lst):
            queue.setdefault(norm(n), []).append(idx)
        used = set()
        merged = []
        for s in page_sites.get(slug, []):
            k = norm(s['name'])
            hit = next((i for i in queue.get(k, []) if i not in used), None)
            if hit is not None:
                used.add(hit)
            link = (lst[hit][1] if hit is not None else '') or final_of(s)
            if SELF.search(s['name']) or (link and SELF.search(urlsplit(link if '://' in link else 'https://' + link).netloc)):
                dropped += 1
                continue
            if hit is None:
                added += 1
            if not link:
                pending.append({'cat': slug, 'name': s['name'], 'id': s['id'], 'review': s['review']})
            merged.append([s['name'], compact(link) if '://' in link else link] if link else [s['name'], ''])
        for idx, (n, u) in enumerate(lst):  # 首页有、分类页没有的，保留
            if idx not in used:
                merged.append([n, u])
                if not u:
                    old = next((p for p in pending_old if p['cat'] == slug and norm(p['name']) == norm(n)), None)
                    if old:
                        r = final_of({'id': old['id'], 'name': n, 'url': old['review']})
                        if r:
                            merged[-1][1] = compact(r)
                        else:
                            pending.append(old)
        out_cats.append([slug, name, merged])

    backup = data_js.with_suffix('.js.bak')
    if not backup.exists():
        shutil.copyfile(data_js, backup)
    changed = out_cats != data['cats']
    if changed:  # 只有站点或链接真的变了才改数据和更新日期
        data['cats'] = out_cats
        data['updated'] = datetime.now().strftime('%Y-%m-%d')
        data_js.write_text(head + 'window.NOX = ' + json.dumps(data, ensure_ascii=False, separators=(',', ':')) + ';\n', encoding='utf-8')
    (tools / 'pending.json').write_text(json.dumps(pending, ensure_ascii=False, indent=0), encoding='utf-8')
    if not changed:
        print('\n数据没有变化，data.js 和更新日期保持原样。')

    total = sum(len(c[2]) for c in out_cats)
    print(f'\n完成：{len(page_sites)}/{len(data["cats"])} 个分类页已处理，新增 {added} 条，去掉原站自家推广 {dropped} 条；'
          f'现共 {total} 条，其中链接待补充 {len(pending)} 条。')
    if limited:
        print(f'还没做完：请在{wait_note(limited)}再运行一次 python3 tools/fetch_more.py，会从断点继续。')
    return 0


if __name__ == '__main__':
    sys.exit(main())
