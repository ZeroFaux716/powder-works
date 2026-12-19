# Real melting points, boiling points and densities for the compounds the game makes from pairs of elements,
# and a refit of the estimate it uses for compounds nobody has measured.
#
# Needs: pip install chemicals scikit-learn
# Data: the open `chemicals` library (Caleb Bell), which gathers the CRC Handbook of
# Chemistry and Physics' inorganic table and other published collections.
#
# Usage: node tools/dump_cpd.mjs > tools/cpd_list.json   (writes tools/elements_props.json too)
#        python3 tools/gen_cpd.py tools/cpd_list.json > src/sim/cpd.gen.js   (writes tools/cpd-report.md too)
import json, math, random, statistics, sys, warnings
warnings.filterwarnings('ignore')
from chemicals import identifiers, phase_change, miscdata
from chemicals.elements import atoms_to_Hill, simple_formula_parser

cpds = json.load(open(sys.argv[1]))
db = identifiers.pubchem_db
db.finish_loading()
crc = miscdata.CRC_inorganic_data

def nan(v):
    return v is None or (isinstance(v, float) and math.isnan(v))

def real(c):
    """Handbook values for a compound, in °C and g/cm³ (None where not known), and where they came from."""
    try:
        hill = atoms_to_Hill(simple_formula_parser(c['plain']))
    except Exception:
        return None
    r = db.formula_index.get(hill)
    if not r:
        return None
    cas = r.CASs
    tm = tb = rho = None
    if cas in crc.index:
        row = crc.loc[cas]
        tm = None if nan(row['Tm']) else float(row['Tm'])
        tb = None if nan(row['Tb']) else float(row['Tb'])
        rho = None if nan(row['rho']) else float(row['rho']) / 1000
    if tm is None:
        tm = phase_change.Tm(cas)
    if tb is None:
        tb = phase_change.Tb(cas)
    if tm is None and tb is None:
        return None
    out = {'name': r.common_name, 'cas': cas,
           'melt': None if tm is None else round(tm - 273.15), 'boil': None if tb is None else round(tb - 273.15),
           'dens': None if rho is None or not (0.05 < rho < 25) else round(rho, 2)}
    return out

# ---------- the real values ----------
known = {}
for c in cpds:
    r = real(c)
    if r:
        known[c['plain']] = r

# ---------- estimating the rest ----------
# Every compound the game can make is known in advance, so the estimates for unmeasured ones are worked out
# here and stored. Tree models (scikit-learn) learn from the measured compounds, using the charges and
# electronegativities, the masses, each element's place in the periodic table and its own melting point,
# boiling point and density: a forest for melting points, boosted trees for boiling points and densities.
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestRegressor
from sklearn.model_selection import KFold
EL = json.load(open('tools/elements_props.json'))
FAMS = ['alkali', 'alkaline', 'transition', 'lanthanide', 'actinide', 'post', 'metalloid', 'nonmetal', 'halogen', 'noble']
def group_period(z):
    ends = [2, 10, 18, 36, 54, 86, 118]
    p = next(i for i, e in enumerate(ends) if z <= e) + 1
    pos = z - [0, 2, 10, 18, 36, 54, 86][p - 1]
    if z == 2: g = 18
    elif p <= 3: g = pos if pos <= 2 else (pos + 10 if p > 1 else 18)
    elif p <= 5: g = pos
    else: g = pos if pos <= 2 else (3 if pos <= 17 else pos - 14)
    return p, g
def feats(c):
    a, b = EL[c['A']], EL[c['B']]
    pa, ga = group_period(a['z']); pb, gb = group_period(b['z'])
    return [c['qA'], c['qB'], c['qA'] * c['qB'], c['dX'], c['enA'], c['enB'], math.log(c['mass']), c['x'], c['y'],
            a['melt'], a['boil'], a['dens'], b['melt'], b['boil'], pa, ga, pb, gb, a['z'], b['z'],
            1 if c['kind'] == 'molecule' else 0, 1 if c['kind'] == 'network' else 0] + [1 if a['fam'] == f else 0 for f in FAMS]
MODEL = {'melt': lambda: RandomForestRegressor(400, min_samples_leaf=2, random_state=1),
         'boil': lambda: GradientBoostingRegressor(n_estimators=400, max_depth=3, learning_rate=0.05, subsample=0.8, random_state=1),
         'dens': lambda: GradientBoostingRegressor(n_estimators=400, max_depth=3, learning_rate=0.05, subsample=0.8, random_state=1)}

# sublimers (boiling below melting in the tables: they go straight from solid to gas)
for k, r in known.items():
    if r['melt'] is not None and r['boil'] is not None and r['boil'] <= r['melt']:
        r['sublimes'] = True
def learnable(key):
    return [c for c in cpds if c['plain'] in known and known[c['plain']][key] is not None and not known[c['plain']].get('sublimes')]

# how good it is on compounds it was not fitted to: a five-fold cross-check, against the old rule
err = {}; old = {}
for key in ('melt', 'boil', 'dens'):
    rows = learnable(key)
    X = np.array([feats(c) for c in rows]); y = np.array([known[c['plain']][key] for c in rows], float)
    err[key] = []; old[key] = []
    for tr, te in KFold(5, shuffle=True, random_state=1).split(X):
        m = MODEL[key]().fit(X[tr], y[tr])
        err[key] += list(abs(m.predict(X[te]) - y[te]))
        old[key] += [abs(rows[i][key] - y[i]) for i in te]
FIT = {}
for key in ('melt', 'boil', 'dens'):
    rows = learnable(key)
    FIT[key] = MODEL[key]().fit(np.array([feats(c) for c in rows]), np.array([known[c['plain']][key] for c in rows], float))
solid = lambda c: c['kind'] != 'molecule'
def estimate(c):
    x = np.array([feats(c)])
    tm, tb, d = (float(FIT[k].predict(x)[0]) for k in ('melt', 'boil', 'dens'))
    tm = max(-260, tm)
    tb = max(tb, tm + (100 if solid(c) else 20))
    return round(tm), round(tb), round(min(15, max(0.5, d)), 2)

# ---------- writing it out ----------
rows = []
for c in cpds:
    r = known.get(c['plain'])
    em, eb, ed = estimate(c)
    if r:
        melt = r['melt'] if r['melt'] is not None else None
        boil = r['boil'] if r['boil'] is not None else None
        if r.get('sublimes'):
            melt = boil - 1                 # it goes straight to gas: the game's liquid lasts one degree
        if melt is None:
            melt = min(em, boil - 1) if boil is not None else em
        if boil is None:
            # (for most salts the tables give no boiling point: many fall apart first. The estimate stands in.)
            boil = max(eb, melt + 100) if solid(c) else max(eb, melt + 20)
        dens = r['dens']
        src = 'real'
    else:
        melt, boil, dens, src = em, eb, ed, 'estimated'
    rows.append((c['plain'], melt, boil, dens, src))

lines = ['// Made by tools/gen_cpd.py from the open `chemicals` library (CRC Handbook and other published tables).',
         '// Do not edit by hand. Melting and boiling points in °C, density in g/cm³ (0: keep the estimate).',
         '// Real values where they are known; for the rest, the estimate refitted on the known ones.',
         'export const CPD_DATA = {']
for p, mt, bt, d, src in rows:
    lines.append("  '%s': [%d, %d, %s, %d]," % (p, mt, bt, 0 if d is None else d, 1 if src == 'real' else 0))
lines.append('};')
print('\n'.join(lines))

# ---------- the report ----------
def med(v): return statistics.median(v) if v else float('nan')
rep = ['# Compound data', '',
       'Melting points, boiling points and densities of the %d compounds the game makes from pairs of elements.' % len(cpds), '',
       'Made by `tools/gen_cpd.py` from the open [`chemicals`](https://github.com/CalebBell/chemicals) library, which gathers the CRC Handbook of Chemistry and Physics inorganic table and other published collections.', '',
       '## Coverage', '',
       '- Compounds with a real melting point: %d' % sum(1 for r in known.values() if r['melt'] is not None),
       '- with a real boiling point: %d (%d of them go straight from solid to gas)' % (sum(1 for r in known.values() if r['boil'] is not None), sum(1 for r in known.values() if r.get('sublimes'))),
       '- with a real density: %d' % sum(1 for r in known.values() if r['dens'] is not None),
       '- with no data at all (estimated): %d, mostly compounds of radioactive or rare elements' % (len(cpds) - len(known)), '',
       '## How good the estimate is', '',
       'Checked on measured compounds the models were not trained on (five-fold cross-check), against the old rule of thumb on the same compounds. Typical (median) error, then the error nine in ten compounds come within:', '',
       '| | old rule | new estimate |', '|---|---|---|']
for key, unit in (('melt', '°C'), ('boil', '°C'), ('dens', 'g/cm³')):
    q9 = lambda v: sorted(v)[int(0.9 * len(v))] if v else float('nan')
    rep.append('| %s (%d compounds) | %.3g %s, 90%%: %.3g | %.3g %s, 90%%: %.3g |' % ({'melt': 'Melting point', 'boil': 'Boiling point', 'dens': 'Density'}[key], len(err[key]), med(old[key]), unit, q9(old[key]), med(err[key]), unit, q9(err[key])))
rep += ['', '## Biggest changes', '', '| Compound | melting point, old → new | boiling point, old → new | from |', '|---|---|---|---|']
byp = {c['plain']: c for c in cpds}
changes = sorted(rows, key=lambda r: -(abs(r[1] - byp[r[0]]['melt']) + abs(r[2] - byp[r[0]]['boil'])))
for p, mt, bt, d, src in changes[:40]:
    c = byp[p]
    name = known[p]['name'] if p in known else ''
    rep.append('| %s %s | %d → %d °C | %d → %d °C | %s |' % (p, name, c['melt'], mt, c['boil'], bt, 'handbook' if src == 'real' else 'estimate'))
open('tools/cpd-report.md', 'w').write('\n'.join(rep) + '\n')
print('known %d of %d; cross-check median errors new %s old %s' % (len(known), len(cpds), {k: round(med(v)) if k != 'dens' else round(med(v), 2) for k, v in err.items()}, {k: round(med(v)) if k != 'dens' else round(med(v), 2) for k, v in old.items()}), file=sys.stderr)
