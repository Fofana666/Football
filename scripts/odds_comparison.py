"""Build a small human-readable comparison; never publish the API response or key."""
import html
import json
import math
import os
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode
from urllib.request import HTTPRedirectHandler, Request, build_opener

SPORTS = [('soccer_epl', 'Premier League'), ('soccer_spain_la_liga', 'Liga'),
          ('soccer_france_ligue_one', 'Ligue 1'), ('soccer_germany_bundesliga', 'Bundesliga')]
BOOKS = {'onexbet': '1xBet', 'betclic_fr': 'Betclic France'}
OUTPUT = Path('data/odds-comparison.html')

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def iso(value):
    try:
        d = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
        return d if d.tzinfo else None
    except (ValueError, TypeError):
        return None

def collect(payload, league, now):
    rows = []
    if not isinstance(payload, list):
        raise ValueError('invalid response')
    for e in payload:
        if not isinstance(e, dict):
            continue
        home, away = e.get('home_team'), e.get('away_team')
        kickoff = iso(e.get('commence_time'))
        if not isinstance(home, str) or not isinstance(away, str) or not home or not away or not kickoff or kickoff <= now:
            continue
        prices = []
        for book in e.get('bookmakers', []):
            if not isinstance(book, dict) or book.get('key') not in BOOKS:
                continue
            updated = iso(book.get('last_update'))
            if not updated or updated > now or (now-updated).total_seconds() > 14*3600:
                continue
            for market in book.get('markets', []):
                if not isinstance(market, dict) or market.get('key') != 'h2h':
                    continue
                outcomes = {}
                for item in market.get('outcomes', []):
                    if not isinstance(item, dict) or item.get('name') not in (home, away, 'Draw'):
                        continue
                    try:
                        price = float(item.get('price'))
                    except (ValueError, TypeError):
                        continue
                    if math.isfinite(price) and 1.01 <= price <= 100:
                        outcomes[item['name']] = price
                if all(name in outcomes for name in (home, 'Draw', away)):
                    prices.append((BOOKS[book['key']], updated, [outcomes[home], outcomes['Draw'], outcomes[away]]))
        if prices:
            rows.append((kickoff, league, home, away, prices))
    return rows

def render(rows, now, failures, missing=False):
    esc = lambda x: html.escape(str(x), quote=True)
    message = ('Clé indisponible dans GitHub Actions : aucune cote chargée.' if missing else
               'Certaines compétitions sont indisponibles : relevé partiel.' if failures else
               'Aucune cote 1N2 exploitable trouvée pour le moment.' if not rows else
               'Relevé terminé pour les compétitions interrogées.')
    cards = []
    for kickoff, league, home, away, books in sorted(rows, key=lambda x: x[0])[:20]:
        book_rows = ''.join('<tr data-updated="'+esc(updated.isoformat())+'"><td>'+esc(name)+'</td>'+''.join('<td class="price" data-price="'+format(p, '.10g')+'">'+format(p, '.2f')+'</td>' for p in vals)+'<td>'+esc(updated.strftime('%d/%m %H:%M UTC'))+'</td></tr>' for name, updated, vals in books)
        cards.append('<article data-kickoff="'+esc(kickoff.isoformat())+'"><h3>'+esc(home)+' – '+esc(away)+'</h3><p>'+esc(league)+' · '+esc(kickoff.strftime('%d/%m/%Y %H:%M UTC'))+'</p><table><thead><tr><th>Bookmaker</th><th>1</th><th>N</th><th>2</th><th>Source mise à jour</th></tr></thead><tbody>'+book_rows+'</tbody></table></article>')
    return '''<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>body{font:15px system-ui,sans-serif;color:#193631;background:#f4faf8;margin:0;padding:12px}article{background:#fff;border:1px solid #cbded8;border-radius:12px;padding:10px;margin:10px 0;overflow-x:auto}h3,p{margin:5px 0}table{border-collapse:collapse;width:100%;font-size:13px}td,th{text-align:left;padding:7px;border-bottom:1px solid #e0e9e6}small{color:#405951}input{box-sizing:border-box;width:100%;padding:10px;border:1px solid #abc8bd;border-radius:8px;margin:10px 0}.best{background:#dcfce7;color:#14532d;font-weight:700}.best::after{content:" ★"}th[scope=col]{white-space:nowrap}</style></head><body><p>'''+esc(message)+'''</p><small>Relevé : '''+esc(now.strftime('%d/%m/%Y %H:%M UTC'))+''' · The Odds API · 1N2 uniquement, temps réglementaire. Cotes susceptibles de changer : vérifiez chez chaque bookmaker. 18+ · Aucun gain garanti.</small><p><small>★ Meilleure cote parmi les bookmakers affichés pour la même issue, uniquement si au moins deux prix récents sont disponibles. Une cote plus élevée ne garantit pas une victoire.</small></p><label for="search">Filtrer par équipe ou compétition</label><input id="search" type="search" placeholder="Ex. Bayern, Liga" autocomplete="off"><p id="visible-count" aria-live="polite"></p>'''+''.join(cards)+'''<p id="expired" hidden>Aucune cote encore récente pour un match à venir. Attendez le prochain relevé.</p><script>(function(){const search=document.getElementById('search');function check(){let total=0,visible=0;const query=search.value.trim().toLocaleLowerCase('fr');document.querySelectorAll('article').forEach(a=>{const valid=[];a.querySelectorAll('tbody tr').forEach(r=>{const t=Date.parse(r.dataset.updated);r.hidden=!Number.isFinite(t)||t>Date.now()||Date.now()-t>14*3600000;if(!r.hidden)valid.push(r);r.querySelectorAll('.price').forEach(c=>{c.classList.remove('best');c.removeAttribute('title')})});if(valid.length>=2){for(let i=0;i<3;i++){const cells=valid.map(r=>r.querySelectorAll('.price')[i]);const max=Math.max(...cells.map(c=>Number(c.dataset.price)));cells.filter(c=>Number(c.dataset.price)===max).forEach(c=>{c.classList.add('best');c.title='Meilleure cote parmi les bookmakers affichés'})}}const t=Date.parse(a.dataset.kickoff),active=Number.isFinite(t)&&t>Date.now()&&valid.length>0;if(active)total++;a.hidden=!active||!a.textContent.toLocaleLowerCase('fr').includes(query);if(!a.hidden)visible++});document.getElementById('expired').hidden=total>0||!document.querySelector('article');document.getElementById('visible-count').textContent=total?visible+' match(s) affiché(s) sur '+total+' match(s) exploitables du relevé.':''}search.addEventListener('input',check);check();setInterval(check,60000)})();</script></body></html>'''

def main():
    now = datetime.now(timezone.utc)
    key = os.environ.get('THE_ODDS_API_KEY', '').strip()
    rows, failures = [], 0
    if key:
        for sport, league in SPORTS:
            params = urlencode({'apiKey': key, 'bookmakers': ','.join(BOOKS), 'markets': 'h2h', 'oddsFormat': 'decimal'})
            url = 'https://api.the-odds-api.com/v4/sports/' + sport + '/odds?' + params
            try:
                req = Request(url, headers={'Accept': 'application/json', 'User-Agent': 'SafePick/1.0'})
                with build_opener(NoRedirect).open(req, timeout=25) as response:
                    payload = json.loads(response.read(4_000_000))
                rows.extend(collect(payload, league, now))
            except HTTPError as e:
                failures += 1
                print('The Odds API : HTTP', e.code, 'pour', league)
                if e.code in (401, 403, 429):
                    break
            except (URLError, OSError, ValueError, TypeError):
                failures += 1
                print('The Odds API : réponse indisponible pour', league)
    else:
        print('The Odds API : secret indisponible.')
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(render(rows, now, failures, not bool(key)), encoding='utf-8')
    print('Comparaison :', len(rows), 'match(s),', failures, 'requête(s) échouée(s).')

if __name__ == '__main__':
    main()
