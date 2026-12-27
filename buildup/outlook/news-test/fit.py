import warnings;warnings.filterwarnings('ignore')
import pandas as pd,numpy as np,glob,sys,pickle
from sklearn.linear_model import LogisticRegression
from sklearn.preprocessing import StandardScaler
from sklearn.pipeline import make_pipeline
D0=lambda s:(pd.Timestamp(s)-pd.Timestamp('1989-01-01')).days
FIPS={'Afghanistan':'AF','Algeria':'AG','Angola':'AO','Azerbaijan':'AJ','Armenia':'AM','Bangladesh':'BG','Bosnia-Herzegovina':'BK','Burkina Faso':'UV','Burundi':'BY','Cambodia (Kampuchea)':'CB','Cameroon':'CM','Central African Republic':'CT','Chad':'CD','Colombia':'CO','Congo':'CF','Croatia':'HR','DR Congo (Zaire)':'CG','Djibouti':'DJ','Egypt':'EG','El Salvador':'ES','Eritrea':'ER','Ethiopia':'ET','Georgia':'GG','Guatemala':'GT','Guinea':'GV','Guinea-Bissau':'PU','Haiti':'HA','India':'IN','Indonesia':'ID','Iran':'IR','Iraq':'IZ','Israel':'IS','Ivory Coast':'IV','Kenya':'KE','Kuwait':'KU','Kosovo':'KV','Lebanon':'LE','Liberia':'LI','Libya':'LY','Mali':'ML','Mauritania':'MR','Mexico':'MX','Moldova':'MD','Morocco':'MO','Mozambique':'MZ','Myanmar (Burma)':'BM','Nepal':'NP','Nicaragua':'NU','Niger':'NG','Nigeria':'NI','Pakistan':'PK','Panama':'PM','Peru':'PE','Philippines':'RP','Russia (Soviet Union)':'RS','Rwanda':'RW','Saudi Arabia':'SA','Senegal':'SG','Serbia (Yugoslavia)':'RI','Sierra Leone':'SL','Somalia':'SO','South Africa':'SF','South Sudan':'OD','Spain':'SP','Sri Lanka':'CE','Sudan':'SU','Syria':'SY','Tajikistan':'TI','Thailand':'TH','Turkey':'TU','Uganda':'UG','Ukraine':'UP','United Kingdom':'UK','United States of America':'US','Uzbekistan':'UZ','Venezuela':'VE','Yemen (North Yemen)':'YM','North Macedonia':'MK','Macedonia, FYR':'MK','Madagascar (Malagasy)':'MA','Malaysia':'MY','Laos':'LA','Comoros':'CN','Lesotho':'LT','China':'CH','Tunisia':'TS','Jordan':'JO','Honduras':'HO','Kyrgyzstan':'KG','Benin':'BN','Togo':'TO','Ecuador':'EC','Papua New Guinea':'PP','Eswatini':'WZ','Zimbabwe (Rhodesia)':'ZI','Zambia':'ZA','Namibia':'WA','Kingdom of eSwatini (Swaziland)':'WZ','Bahrain':'BA','Qatar':'QA','Oman':'MU','United Arab Emirates':'AE'}
ALIAS={'IS':['IS','GZ','WE'],'RI':['RI','YI','RB','KV','MW'],'KV':['KV','RI','YI'],'OD':['OD'],'ET':['ET']}
def ucdp():
    u=['conflict_new_id','conflict_name','dyad_name','type_of_violence','date_end','best','country','gwnob']
    P=[pd.read_csv('/tmp/lab/ged/GEDEvent_v26_1.csv',usecols=u,low_memory=False)]
    for f,a in(('c_26_01_26_09.csv','2026-01-01'),('c_26_0_10.csv','2026-10-01'),('c11.csv','2026-11-01')):
        x=pd.read_csv('/tmp/lab/'+f,usecols=u,low_memory=False);b={'c_26_01_26_09.csv':'2026-09-31','c_26_0_10.csv':'2026-10-32','c11.csv':'2026-11-31'}[f];P.append(x[(x.date_end.str[:10]>=a)&(x.date_end.str[:10]<=b)])
    g=pd.concat(P);g=g[g.type_of_violence==1];g['d']=(pd.to_datetime(g.date_end.str[:10])-pd.Timestamp('1989-01-01')).dt.days;return g
NN=D0('2027-02-01')
def news():
    X=[]
    for f in glob.glob('/tmp/n/geo/*.tsv'):
        try:X.append(pd.read_csv(f,sep='\t',header=None,names=['d','c','n','m','k'],keep_default_na=False))
        except Exception as e:print(f,e)
    x=pd.concat(X);x['d']=(pd.to_datetime(x.d.astype(str),errors='coerce')-pd.Timestamp('1989-01-01')).dt.days;x=x[x.d.between(0,NN-1)];x['d']=x.d.astype(int)
    T=np.zeros(NN);t=x[x.c=='TOT'];np.add.at(T,t.d.values,t.n.values);C={}
    for c,h in x[x.c!='TOT'].groupby('c'):v=np.zeros(NN);np.add.at(v,h.d.values,h.n.values);C[c]=np.r_[0,np.cumsum(v)]
    return np.r_[0,np.cumsum(T)],C
def cls(n,d90):
    r=n/max(d90,25);return 0 if r<.1 else 1 if r<.5 else 2 if r<=2 else 3
def rows(g,T,C,fixed=None):
    R=[]
    S={i:(np.r_[0,np.cumsum(np.bincount(x.d,weights=x.best,minlength=NN))],int(x.gwnob.notna().mean()>.5),x) for i,x in g.groupby('conflict_new_id')}
    for mi,t in enumerate(pd.date_range('1991-01-01','2026-09-01',freq='MS')):
        t_=D0(t);last=(t-pd.DateOffset(months=1+mi%2)) - pd.Timedelta(days=1)
        k=D0(last)+1 if fixed is None else t_-fixed   # days < k are known
        for i,(c,it,x) in S.items():
            s=lambda a,b:c[b]-c[max(a,0)]
            d365=s(k-365,k)
            if d365<25:continue
            d90,d30=s(k-90,k),s(k-30,k);act=np.mean([s(k-30*(j+1),k-30*j)>0 for j in range(12)])
            q=x[(x.d>=k-365)&(x.d<k)].country.value_counts();cc=FIPS.get(q.index[0]) if len(q) else None
            r=np.nan;lv=np.nan
            if cc:
                f=lambda a,b:sum((C[z][b]-C[z][max(a,0)]) for z in ALIAS.get(cc,[cc]) if z in C)
                tot=lambda a,b:T[b]-T[max(a,0)]
                if tot(k,t_)>0 and tot(k-90,k)>0:
                    e=5;A=(f(k,t_)+e)/(tot(k,t_)+e*1000);B=(f(k-90,k)+e)/(tot(k-90,k)+e*1000);r=float(np.clip(np.log(A/B),-np.log(8),np.log(8)));lv=np.log(A)
            R.append((i,t,cls(c[t_+91]-c[t_+1],d90),d90,d365,np.log1p(d90),np.log1p(3*d30),np.log1p(d365),act,it,t_-k,cc,r,lv))
    R=pd.DataFrame(R,columns='i t y d90 d365 a b c act inter lag cc r lv'.split())
    R['big']=np.maximum(R.a-np.log1p(1000),0);R['drop']=np.maximum(R.c-R.a-1.5,0);R['small']=np.maximum(np.log1p(25)-R.a,0)
    R['miss']=R.r.isna().astype(int);R['r']=R.r.fillna(0);R['rs']=R.r*(R.d90<100);R['rb']=R.r*(R.d90>=1000);return R
BASE=['a','b','c','act','inter','big','drop','small']
mk=lambda C=1.:make_pipeline(StandardScaler(),LogisticRegression(max_iter=4000,C=C))
br=lambda p,y:((p-np.eye(4)[y])**2).sum(1)
def cap(p):
    p=p.copy();z=p[:,3]>.3;p[z,:3]*=((.7)/(1-p[z,3]))[:,None];p[z,3]=.3;return p
