"""Inspect PulseScore coverage without publishing credentials or treating ambiguous markets as shots."""
import json
import math
import os
import re
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

EVENTS_URL = 'https://api.pulsescore.net/api/onexbet/soccer/events?page={page}&limit=30'
LEAGUES_URL = 'https://api.pulsescore.net/api/onexbet/soccer/leagues?page={page}&limit=30'
# 3 pages de matchs proches + 3 pages de championnats, au plus 372 appels planifiés
# pour un mois de 31 jours. Les déploiements manuels consomment des appels en plus.
MAX_BODY_BYTES = 32_000_000
OUTPUT = Path('data/pulsescore-status.json')
SHOTS_OUTPUT = Path('data/pulsescore-shots.json')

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

def extract_shots(payload, secret, now):
    """Only explicit full-time team shots-on-target markets; reject all ambiguous labels."""
    records = []
    types = {'HOME_SHOTS_ON_TARGET_OVER_UNDER': 'home', 'AWAY_SHOTS_ON_TARGET_OVER_UNDER': 'away'}
    for event in payload.get('events', []):
        if not isinstance(event, dict) or event.get('live') is not False:
            continue
        try:
            kickoff = datetime.fromisoformat(str(event.get('startTime', '')).replace('Z', '+00:00'))
            if kickoff.tzinfo is None or kickoff <= now:
                continue
        except (TypeError, ValueError):
            continue
        home, away = text(event.get('home'), secret), text(event.get('away'), secret)
        event_id = text(event.get('eventId'), secret)
        if not home or not away or not event_id:
            continue
        for market in event.get('markets', []) or []:
            if not isinstance(market, dict) or market.get('period') != 'FULL_TIME' or market.get('isActive') is not True:
                continue
            side = types.get(market.get('canonicalMarket'))
            if not side:
                continue
            for selection in market.get('selections', []) or []:
                if not isinstance(selection, dict) or selection.get('isActive') is not True:
                    continue
                label = text(selection.get('rawName'), secret)
                match = re.fullmatch(r'\s*(?:\((\d+(?:\.\d+)?)\)\s*(Over|Under)|(Over|Under)\s*\((\d+(?:\.\d+)?)\))\s*', label, re.I)
                if not match:
                    continue
                try:
                    line = float(match.group(1) or match.group(4))
                    odds = float(selection.get('odds'))
                except (ValueError, TypeError):
                    continue
                if not math.isfinite(odds) or not 1.01 <= odds <= 80 or not math.isfinite(line) or line < 0 or line > 40 or line % 1 != .5:
                    continue
                records.append({'id': event_id, 'home': home, 'away': away, 'kickoff': kickoff.isoformat(),
                                'team': home if side == 'home' else away, 'side': side,
                                'kind': 'Tirs cadrés', 'direction': 'Plus de' if (match.group(2) or match.group(3)).lower() == 'over' else 'Moins de',
                                'line': line, 'odds': odds})
    return records

def main():
    key = os.environ.get('PULSESCORE_API_KEY', '').strip()
    status = {'checked_at': datetime.now(timezone.utc).isoformat(), 'status': 'unavailable',
              'message': 'Données de tirs indisponibles ; aucune cote automatique affichée.'}
    shot_data = {'checked_at': status['checked_at'], 'status': 'unavailable', 'selections': []}
    if not key:
        print('PulseScore : secret indisponible dans ce workflow.')
        status['status'] = 'missing_secret'
    else:
        try:
            total_events, total_markets, total_team_candidates, examples, pages, selections = 0, 0, 0, [], 0, []
            # L'API renvoie les rencontres complètes dans chaque page de ligues.
            # On fait tourner les pages de ligues pour ne pas rester sur les mêmes pays.
            rotation = (datetime.now(timezone.utc).timetuple().tm_yday - 1) % 4
            urls = [EVENTS_URL.format(page=n) for n in (1, 2, 3)] + [
                LEAGUES_URL.format(page=rotation * 3 + n) for n in (1, 2, 3)]
            failures = 0
            for index, url in enumerate(urls):
                if index:
                    time.sleep(1.1)  # Offre gratuite : au maximum une requête par seconde.
                try:
                    req = Request(url, headers={'X-Secret': key, 'Accept': 'application/json', 'User-Agent': 'SafePick/1.0'})
                    with build_opener(NoRedirect).open(req, timeout=30) as response:
                        raw = response.read(MAX_BODY_BYTES + 1)
                    if len(raw) > MAX_BODY_BYTES:
                        raise ValueError('Réponse trop volumineuse')
                    payload = json.loads(raw)
                    if '/leagues?' in url:
                        leagues = payload.get('leagues')
                        if not isinstance(leagues, list):
                            raise ValueError('Réponse sans liste de ligues')
                        payload = {'events': [event for league in leagues if isinstance(league, dict)
                                              for event in (league.get('events') or []) if isinstance(event, dict)]}
                    report = inspect(payload, key)
                    selections.extend(extract_shots(payload, key, datetime.now(timezone.utc)))
                    total_events += report['events']
                    total_markets += report['shot_markets']
                    total_team_candidates += report['team_candidates']
                    examples.extend(report['examples'])
                    pages += 1
                except HTTPError as exc:
                    failures += 1
                    print('PulseScore : erreur HTTP', exc.code, '(corps non affiché).')
                    if exc.code in (401, 403, 429):
                        break
                except (URLError, OSError, ValueError, TypeError):
                    failures += 1
                    print('PulseScore : page indisponible ou invalide (détails non affichés).')
            # Écarter les doublons entre pages de matchs et pages de ligues.
            unique = {(x['id'], x['side'], x['direction'], x['line']): x for x in selections}
            selections = list(unique.values())
            if pages:
                status.update({'status': 'checked', 'events_checked': total_events, 'pages_checked': pages,
                               'failed_pages': failures, 'shot_markets_found': total_markets,
                               'possible_team_markets': total_team_candidates, 'market_examples': examples[:12]})
                shot_data.update({'status': 'ok', 'partial': failures > 0, 'selections': selections})
            else:
                status['status'] = 'error'
            print('PulseScore :', total_events, 'rencontres examinées sur', pages, 'pages ;',
                  len({x['id'] for x in selections}), 'match(s) avec tirs cadrés par équipe.')
        except HTTPError as exc:
            status['status'] = 'http_error'
            print('PulseScore : erreur HTTP', exc.code, '(corps non affiché).')
        except (URLError, OSError, ValueError, TypeError, json.JSONDecodeError):
            status['status'] = 'error'
            print('PulseScore : réponse indisponible ou invalide (détails non affichés).')
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(status, ensure_ascii=False), encoding='utf-8')
    SHOTS_OUTPUT.write_text(json.dumps(shot_data, ensure_ascii=False), encoding='utf-8')

if __name__ == '__main__':
    main()
