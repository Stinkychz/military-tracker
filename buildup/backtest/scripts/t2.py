import sys
from t import *
P={'us-somalia-1993':('USA','SOM'),'us-haiti-1994':('USA','HTI'),'nato-bosnia-1995':('USA','BIH'),'us-china-1996':('USA','CHN'),'nato-serbia-1998-10':('USA','SRB'),'nato-serbia-1999':('USA','SRB'),'us-afghanistan-2001':('USA','AFG'),'us-nkorea-2003':('USA','PRK'),'us-liberia-2003':('USA','LBR'),'us-isis-iraq-2014':('USA','IRQ'),'us-libya-2011':('USA','LBY'),'us-syria-2013':('USA','SYR'),'us-iran-yemen-2015':('USA','IRN'),'us-russia-2022':('USA','RUS'),'us-houthis-2023-12':('USA','YEM'),'us-venezuela-2025-08':('USA','VEN'),'us-cuba-2026-05':('USA','CUB'),'iraq-kirkuk-2017':None,'iran-taliban-1998':('IRN','AFG'),'ecowas-gambia-2017':('SEN','GMB'),'china-india-doklam-2017':('CHN','IND')}
N=dict(iraq='IRQ',iran='IRN',kuwait='KWT',turkey='TUR',syria='SYR',india='IND',pakistan='PAK',russia='RUS',georgia='GEO',ukraine='UKR',china='CHN',taiwan='TWN',venezuela='VEN',guyana='GUY',serbia='SRB',kosovo='KSV',azerbaijan='AZE',armenia='ARM',colombia='COL',ethiopia='ETH',eritrea='ERI',cambodia='KHM',thailand='THA')
B='/mnt/project-files/military-tracker/backtest/cases/'
def pair(i):
    if i in P:return P[i]
    w=i.split('-')
    if w[0]=='us':
        if 'north' in w or 'nkorea' in w:return('USA','PRK')
        return('USA',N[w[1]])
    return N[w[0]],N[w[1]]
tk=json.load(open('track.json'));W1=dict(deadline=.8,evac=.8,legal=.8,disavow=-.7,talks=-.4,nuclear=-1.5)
W0=dict(air=.7,naval=.5,ground=.7,deadline=.8,evac=.8,legal=.8,recent=.8,disavow=-.7,talks=-.4,nuclear=-1.5)
def size(z): c,a,t,b,f_,g=z; return math.log(1+c+.5*a)+math.log(1+(t+2*b+f_)/24)+math.log(1+g/1e4)
def load():
    r=[]
    for fn in ['us-1990-2003','us-2004-2022','us-2023-2026','non-us']:
        for c in json.load(open(B+fn+'.json')):
            for a,z in zip(c['assess'],SZ[c['id']]):
                t=pd.Timestamp(a['date']);ff=pd.Timestamp(c['first_force']) if c['first_force'] else None
                y=int(ff is not None and (ff-t).days<=90)
                if c.get('open') and not y and (pd.Timestamp('2026-12-26')-t).days<90: continue
                s=a['signals'];pr=pair(c['id']);l=last(*pr,d0(t)) if pr else 9999
                if s['recent'] and l>365:l=180
                r.append(dict(id=c['id'],t=t,y=y,us=fn!='non-us',last=l,track=tk['b0']+tk['b1']*math.log(l),size=size(z),words=sum(W1[k]*s[k] for k in W1),
                  old=1/(1+math.exp(1.4-sum(W0[k]*s[k] for k in W0))),conf=c['confidence']))
    return pd.DataFrame(r)
def wt(ids): return 1/ids.groupby(ids).transform('size')
def fitp(tr,te,cols,C=1):
    if not cols:return np.full(len(te),np.average(tr.y,weights=wt(tr.id)))
    m=make_pipeline(StandardScaler(),LogisticRegression(C=C));m.fit(tr[cols],tr.y,logisticregression__sample_weight=wt(tr.id));return m.predict_proba(te[cols])[:,1]
def loco(D,cols,C=1):
    q=np.zeros(len(D))
    for i in D.id.unique():
        k=(D.id==i).values;q[k]=fitp(D[~k],D[k],cols,C)
    return q
def br(D,q): w=wt(D.id);return float((w*(q-D.y)**2).sum()/w.sum())
def boot(D,q0,q1):
    d=((q0-D.y)**2-(q1-D.y)**2).groupby(D.id).mean().values;r=np.random.default_rng(0);b=d[r.integers(0,len(d),(5000,len(d)))].mean(1);return d.mean().round(3),np.percentile(b,[2.5,97.5]).round(3),(b>0).mean().round(3)
if __name__=='__main__':
    D=load();print(len(D),D.id.nunique());base=loco(D,[])
    Q={'average':base,'method 1':D.old.values}
    for n,c in {'track':['track'],'size':['size'],'words':['words'],'track+size':['track','size'],'track+words':['track','words'],'ALL':['track','size','words']}.items():Q[n]=loco(D,c)
    for n,q in Q.items():
        print(f'{n:12s} Brier {br(D,q):.3f} AUC {roc_auc_score(D.y,q):.2f} | US {br(D[D.us],q[D.us]):.3f} other {br(D[~D.us],q[~D.us]):.3f} | since2010 {br(D[D.t>="2010"],q[D.t>="2010"]):.3f} | gain v avg {boot(D,base,q)} v m1 {boot(D,Q["method 1"],q)}')
    q=Q['ALL'];print('at50 TP',((q>=.5)&(D.y==1)).sum(),'FP',((q>=.5)&(D.y==0)).sum(),'FN',((q<.5)&(D.y==1)).sum(),'TN',((q<.5)&(D.y==0)).sum())
    for lo,hi in((0,.1),(.1,.2),(.2,.3),(.3,.5),(.5,.7),(.7,1.01)):
        k=(q>=lo)&(q<hi)
        if k.any():print(lo,hi,k.sum(),D.id[k].nunique(),'said %.2f true %.2f'%(q[k].mean(),D.y[k].mean()))
    m=make_pipeline(StandardScaler(),LogisticRegression(C=1));m.fit(D[['track','size','words']],D.y,logisticregression__sample_weight=wt(D.id));print(m[-1].coef_,m[-1].intercept_,m[0].mean_,m[0].scale_)
    D['q']=q;D.to_pickle('D.pkl');print(D.groupby('id')[['last','size','words','old','q','y']].agg('last').round(2).to_string())
