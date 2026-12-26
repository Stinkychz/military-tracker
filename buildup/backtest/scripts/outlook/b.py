import sys;sys.path.insert(0,'/tmp/v2')
import warnings;warnings.filterwarnings('ignore')
from t import *
I=pd.read_csv('/tmp/lab/mid/MIDIP_5.01.csv');I=I[I.stmon>0];mi=pd.read_csv('/tmp/lab/mid/MIDI_5.01.csv').set_index('incidnum')
ev={};al={}
for n,h in I.groupby('incidnum'):
    s0,s1=h[h.insidea==1],h[h.insidea!=1];r=h.iloc[0];d=d0(pd.Timestamp(r.styear,r.stmon,min(r.stday,28) if r.stday>0 else 15));f=mi.fatality.get(n,0);f=f.max() if hasattr(f,'max') else f
    force=h.action.isin({14,16,17,19,20,21}).any();sev=0 if not force else 1 if f<=0 else 2 if f==1 else 3
    for a in s0.stabb:
        for b in s1.stabb:
            k=tuple(sorted((G.get(a,a),G.get(b,b))));al.setdefault(k,[]).append(d);ev.setdefault(k,[]).append((d,sev))
def lastboth(k,d): return min(last(*k,d),last(k[1],k[0],d))
R=[]
for t in pd.date_range('1993-04-01','2014-09-01',freq='MS'):
    d=d0(t)
    for k,v in al.items():
        if any(d-60<=x<=d for x in v): R.append(('-'.join(k),t,max([s for x,s in ev[k] if d<x<=d+90] or [0]),math.log(lastboth(k,d))))
R=pd.DataFrame(R,columns=['k','t','y','x']);tr=(R.t<'2004-10').values;te=(R.t>='2005').values;y=R.y.values;X=R[['x']].values
m=LogisticRegression(max_iter=1000).fit(X[tr],y[tr]);P0=np.bincount(y[tr],minlength=4)/tr.sum();O=np.eye(4)[y[te]];p=m.predict_proba(X[te])
print(tr.sum(),te.sum(),R.k.nunique(),'shares',P0.round(3),O.mean(0).round(3),'Brier shares %.3f model %.3f'%(((P0-O)**2).sum(1).mean(),((p-O)**2).sum(1).mean()))
for lo,hi in((0,.5),(.5,.7),(.7,.85),(.85,.95),(.95,1)):
    z=(p[:,0]>=lo)&(p[:,0]<hi)
    if z.any():print('no force',lo,hi,z.sum(),'said %.2f true %.2f'%(p[z,0].mean(),O[z,0].mean()))
M=LogisticRegression(max_iter=1000).fit(X,y);json.dump(dict(coef=M.coef_.round(4).tolist(),intercept=M.intercept_.round(4).tolist(),n=len(R)),open('/tmp/w/tension.json','w'));print(open('/tmp/w/tension.json').read())
T=d0('2026-12-26')
for n,k in dict(taiwan=('CHN','TWN'),scs=('CHN','PHL'),korea=('PRK','KOR'),russia_fin=('RUS','FIN'),russia_rou=('RUS','ROU'),russia_pol=('RUS','POL'),russia_usa=('RUS','USA'),thaicam=('THA','KHM'),cuba=('USA','CUB')).items():
    l=lastboth(k,T);print(n,l,str(pd.Timestamp('2026-12-26')-pd.Timedelta(days=l))[:10],M.predict_proba([[math.log(l)]])[0].round(3))
