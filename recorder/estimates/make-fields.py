# Names and places of the world's larger airfields, from OurAirports (public domain). Usage: python3 -I make-fields.py airports.csv out.json.gz
import csv, gzip, json, sys
rows = [[round(float(r['latitude_deg']), 3), round(float(r['longitude_deg']), 3), r['name']] for r in csv.DictReader(open(sys.argv[1], encoding='utf-8')) if r['type'] in ('large_airport', 'medium_airport')]
with gzip.GzipFile(sys.argv[2], 'wb', mtime=0) as f: f.write(json.dumps(sorted(rows), ensure_ascii=False, separators=(',', ':')).encode())
print(len(rows))
