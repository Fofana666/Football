"""Inspect PulseScore coverage without publishing credentials or treating ambiguous markets as shots."""
import json
import os
import re
import sys
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

URL = 'https://api.pulsescore.net/api/onexbet/soccer/events?page=1&limit=100'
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
            if not re.search(r'\b(shots?|tirs?)\b', name + ' ' + canonical, re.I):
                continue
            selections = market.get('selections') or []
            labels = [text(x.get('rawName'), secret) for x in selections if isinstance(x, dict)][:4]
            found.append({'market': name, 'canonical': canonical,
                          'period': text(market.get('period'), secret), 'selections': labels})
    return {'events': len(events), 'shot_markets': len(found), 'examples': found[:8]}

def main():
    key = os.environ.get('PULSESCORE_API_KEY', '').strip()
    status = {'checked_at': datetime.now(timezone.utc).isoformat(), 'status': 'unavailable',
              'message': 'Données de tirs indisponibles ; aucune cote automatique affichée.'}
    if not key:
        print('PulseScore : secret indisponible dans ce workflow.')
        status['status'] = 'missing_secret'
    else:
        try:
            req = Request(URL, headers={'X-Secret': key, 'Accept': 'application/json', 'User-Agent': 'SafePick/1.0'})
            with build_opener(NoRedirect).open(req, timeout=25) as response:
                payload = json.loads(response.read(4_000_001))
            report = inspect(payload, key)
            status.update({'status': 'checked', 'events_checked': report['events'], 'shot_markets_found': report['shot_markets']})
            print('PulseScore :', report['events'], 'match(s),', report['shot_markets'], 'marché(s) mentionnant les tirs.')
            # Diagnostic only; never publish these examples as verified prices.
            for example in report['examples']:
                print('Marché:', json.dumps(example, ensure_ascii=True))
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
