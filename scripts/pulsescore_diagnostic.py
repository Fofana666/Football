"""Inspect PulseScore coverage without publishing credentials or treating ambiguous markets as shots."""
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

URL = 'https://api.pulsescore.net/api/onexbet/soccer/events?page={page}&limit=30'
MAX_PAGES = 3
OUTPUT = Path('data/pulsescore-status.json')

class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def text(value, secret):
    # Only use descriptive market labels, never echo arbitrary response bodies or the key.
    return str(value or '').replace(secret, '[redacted]')[:160] if secret else ''

def inspect(payload, secret):
    events = payload.get('events')
    if not isinstance(events, list):
        raise ValueError('Réponse sans liste de matchs')
    found = []
    for event in events:
        if not isinstance(event, dict):
            continue
        for market in event.get('markets', []) or []:
            if not isinstance(market, dict):
                continue
            name = text(market.get('rawName'), secret)
            canonical = text(market.get('canonicalMarket'), secret)
            if not re.search(r'(?<![a-z])(shots?|tirs?)(?![a-z])', name + ' ' + canonical, re.I):
                continue
            selections = market.get('selections') or []
            labels = [text(x.get('rawName'), secret) for x in selections if isinstance(x, dict)][:4]
            found.append({'market': name, 'canonical': canonical,
                          'period': text(market.get('period'), secret), 'selections': labels})
    team_candidates = [m for m in found if not re.search(r'player|joueur', m['market'] + ' ' + m['canonical'], re.I)]
    return {'events': len(events), 'shot_markets': len(found), 'team_candidates': len(team_candidates), 'examples': team_candidates[:12]}

def main():
    key = os.environ.get('PULSESCORE_API_KEY', '').strip()
    status = {'checked_at': datetime.now(timezone.utc).isoformat(), 'status': 'unavailable',
              'message': 'Données de tirs indisponibles ; aucune cote automatique affichée.'}
    if not key:
        print('PulseScore : secret indisponible dans ce workflow.')
        status['status'] = 'missing_secret'
    else:
        try:
            total_events, total_markets, total_team_candidates, examples, pages = 0, 0, 0, [], 0
            for page in range(1, MAX_PAGES + 1):
                req = Request(URL.format(page=page), headers={'X-Secret': key, 'Accept': 'application/json', 'User-Agent': 'SafePick/1.0'})
                with build_opener(NoRedirect).open(req, timeout=25) as response:
                    payload = json.loads(response.read(4_000_001))
                report = inspect(payload, key)
                total_events += report['events']
                total_markets += report['shot_markets']
                total_team_candidates += report['team_candidates']
                examples.extend(report['examples'])
                pages += 1
                if not payload.get('hasNextPage'):
                    break
            status.update({'status': 'checked', 'events_checked': total_events, 'pages_checked': pages,
                           'shot_markets_found': total_markets, 'possible_team_markets': total_team_candidates, 'market_examples': examples[:12]})
            print('PulseScore :', total_events, 'match(s),', total_markets, 'marché(s) mentionnant les tirs.')
            # Descriptive diagnostic only; never publish these examples as verified prices.
        except HTTPError as exc:
            status['status'] = 'http_error'
            print('PulseScore : erreur HTTP', exc.code, '(corps non affiché).')
        except (URLError, OSError, ValueError, TypeError, json.JSONDecodeError):
            status['status'] = 'error'
            print('PulseScore : réponse indisponible ou invalide (détails non affichés).')
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(status, ensure_ascii=False), encoding='utf-8')

if __name__ == '__main__':
    main()
