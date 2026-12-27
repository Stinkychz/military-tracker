# Fits the live war model on every past row and writes model.json and the longer death history. Run by hand when the model changes.
import sys,json,re;sys.path.insert(0,'/tmp/n')
from hist import *
O='/home/user/military-tracker/buildup/outlook/'
R=pd.read_pickle('/tmp/n/HR.pkl');F=pd.read_pickle('/tmp/n/HF.pkl');A=pd.concat([R,F]).sort_values('t');cols=BASE+X;A[cols]=A[cols].round(9)
P=mk(.1).fit(A[cols],A.y);sc,lr=P[0],P[1];coef=lr.coef_/sc.scale_;ic=lr.intercept_-(coef*sc.mean_).sum(1)
h=hg(n=150,l=15,m=60).fit(A[cols],A.y);sg=lambda v:float('%.6g'%v)
T=[]
for it in h._predictors:
    T.append([[[int(n['feature_idx']),float('%.12g'%(n['num_threshold'])),int(n['left']),int(n['right'])] if not n['is_leaf'] else sg(n['value']) for n in p.nodes] for p in it])
json.dump(dict(terms=cols,n=len(A),fitted='2026-12-27',coef=[[sg(v) for v in r] for r in coef],intercept=[sg(v) for v in ic],start=[sg(v) for v in h._baseline_prediction.ravel()],trees=T),open(O+'model.json','w'),separators=(',',':'))
ck=A.sample(300,random_state=1);json.dump(dict(x=ck[cols].values.tolist(),L=P.predict_proba(ck[cols]).tolist(),G=h.predict_proba(ck[cols]).tolist()),open('/tmp/n/ck.json','w'))
# history
u2=['conflict_new_id','type_of_violence','date_end','best','country','dyad_name'];g=[pd.read_csv('/tmp/lab/ged/GEDEvent_v26_1.csv',usecols=u2,low_memory=False)]
for f,a,b in(('c_26_01_26_09.csv','2026-01-01','2026-09-31'),('c_26_0_10.csv','2026-10-01','2026-10-32'),('c11.csv','2026-11-01','2026-11-31')):
    x=pd.read_csv('/tmp/lab/'+f,usecols=u2,low_memory=False);d=x.date_end.str[:10];g.append(x[(d>=a)&(d<=b)])
g=pd.concat(g);g['k']=g.date_end.str[:10];cf=json.load(open(O+'config.json'));dj=json.load(open(O+'deaths.json'));out=dict(to='2025-11-01',first={},days={},country={});dj['country']={}
tot=lambda z:{a:int(b) for a,b in z.groupby('k').best.sum().items() if b>0}
for i,s in cf['situations'].items():
    if s['kind']!='war':continue
    m=g[(g.type_of_violence==1)&g.dyad_name.str.contains(re.sub(r'\((?!\?)','(?:',s['dyads']) if 0 else s['dyads'])];l=m[m.k>='2025-12-01']
    home=s.get('others',{}).get('country') or '^'+re.escape(l.groupby('country').best.sum().idxmax()).replace('\\ ',' ')+'$';s['home']=home
    cid=l.groupby('conflict_new_id').best.sum().idxmax();out['first'][i]=g[(g.conflict_new_id==cid)&(g.type_of_violence==1)].k.min()
    c=g[g.country.str.contains(home)];w=lambda z:tot(z[(z.k>='2021-01-01')&(z.k<out['to'])]);out['days'][i]=w(m);out['country'][i]=w(c);dj['country'][i]=tot(c[c.k>=out['to']])
    a=tot(m[m.k>=out['to']]);b=dj['days'][i];print(i,home,out['first'][i],'match' if a==b else ('diff',sum(a.values()),sum(b.values())))
json.dump(out,open(O+'history.json','w'),separators=(',',':'));json.dump(dj,open(O+'deaths.json','w'),separators=(',',':'));json.dump(cf,open(O+'config.json','w'),indent=1,ensure_ascii=False)
