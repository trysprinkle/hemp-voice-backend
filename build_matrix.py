#!/usr/bin/env python3
"""Build Hemp Voice congressional contact URL matrix from public legislative data.

Data source: https://github.com/unitedstates/congress-legislators
URLs are unverified leads, not validated submissions. No browser automation.
"""
import argparse
import csv
import datetime as dt
import json
import pathlib
import urllib.request
import yaml

SOURCE = 'https://raw.githubusercontent.com/unitedstates/congress-legislators/main/legislators-current.yaml'
COLUMNS = ['bioguide_id','chamber','state','district','legislator','party','contact_form_url',
           'official_website','phone','form_url_status','automation_status','captcha_status',
           'last_verified_utc','source_url']

def get_members(source_file=None):
    if source_file:
        raw=pathlib.Path(source_file).read_bytes()
    else:
        request=urllib.request.Request(SOURCE,headers={'User-Agent':'HempVoiceContactMatrix/1.0 (public data lookup)'})
        with urllib.request.urlopen(request,timeout=45) as response:
            raw=response.read()
    return yaml.safe_load(raw)

def extract(members, as_of):
    rows=[]
    for member in members:
        terms=[t for t in member.get('terms',[]) if t.get('start','9999-99-99')<=as_of and (not t.get('end') or t['end']>=as_of)]
        if not terms: continue
        term=terms[-1]
        if term.get('type') not in ('sen','rep'):continue
        direct=(term.get('contact_form') or '').strip()
        site=(term.get('url') or '').strip()
        name=member.get('name',{}).get('official_full') or ' '.join(str(member.get('name',{}).get(k,'')).strip() for k in ['first','last']).strip()
        rows.append({
            'bioguide_id':member.get('id',{}).get('bioguide',''),
            'chamber':'Senate' if term['type']=='sen' else 'House',
            'state':term.get('state',''),
            'district':'Statewide' if term['type']=='sen' else f"{int(term.get('district',0)):02d}",
            'legislator':name,
            'party':term.get('party',''),
            'contact_form_url':direct,
            'official_website':site,
            'phone':term.get('phone',''),
            'form_url_status':'UNVERIFIED - source-provided link' if direct else 'MISSING - manual research',
            'automation_status':'NOT TESTED',
            'captcha_status':'UNKNOWN',
            'last_verified_utc':'',
            'source_url':SOURCE,
        })
    return sorted(rows,key=lambda r:(r['state'],0 if r['chamber']=='Senate' else 1,r['district'],r['legislator']))

def main():
    ap=argparse.ArgumentParser()
    ap.add_argument('--input',help='Use locally saved YAML instead of network (for testing)')
    ap.add_argument('--output',default='data/congress_contact_matrix.csv')
    ap.add_argument('--json-output',default='data/congress_contact_matrix.json')
    ap.add_argument('--as-of',default=dt.date.today().isoformat())
    args=ap.parse_args()
    records=extract(get_members(args.input),args.as_of)
    for output in [args.output,args.json_output]:pathlib.Path(output).parent.mkdir(parents=True,exist_ok=True)
    with open(args.output,'w',newline='',encoding='utf-8') as f:
        writer=csv.DictWriter(f,fieldnames=COLUMNS)
        writer.writeheader();writer.writerows(records)
    with open(args.json_output,'w',encoding='utf-8') as f:
        json.dump({'as_of':args.as_of,'source':SOURCE,'members':records},f,ensure_ascii=False,indent=2)
    # Print a list of missing URLs so a maintainer can research them separately.
    missing_path=pathlib.Path(args.output).with_name('missing_contact_forms.csv')
    with missing_path.open('w',newline='',encoding='utf-8') as handle:
        writer=csv.DictWriter(handle,fieldnames=COLUMNS)
        writer.writeheader();writer.writerows([r for r in records if not r['contact_form_url']])
    from collections import Counter
    print(f"Built {len(records)} entries for {args.as_of}; {sum(bool(x['contact_form_url']) for x in records)} source contact URLs. Chambers: {dict(Counter(x['chamber'] for x in records))}")
    print('Warning: Links are NOT independently verified and are NOT proof of automation readiness.')

if __name__=='__main__':main()
