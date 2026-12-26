import warnings;warnings.filterwarnings('ignore')
exec(open('a.py').read().split("if __name__")[0])
S={i:(series(x),int(x.gwnob.notna().mean()>.5)) for i,x in g.groupby('conflict_new_id')};R=[]
for t in pd.date_range('1990-06-01','2025-10-01',freq='MS'):
    t_=(t-pd.Timestamp('1989-01-01')).days
    for i,(c,it) in S.items():
        f,d90,d365=feat(c,t_,it)
        if d365>=25:R.append((i,t,cls(c[t_+91]-c[t_+1],d90),d90,d365,*f))
R=pd.DataFrame(R,columns=['i','t','y','d90','d365','a','b','c','act','inter']);cols=['a','b','c','act','inter']
R['sq']=(R.a-R.c)**2;R['lo']=np.minimum(R.a,np.log1p(25));tr=(R.t<='2010-12-01').values;te=(R.t>='2012-01-01').values;y=R.y.values;O=np.eye(4)[y[te]]
def run(cs,n):
    m=make_pipeline(StandardScaler(),LogisticRegression(max_iter=3000)).fit(R[cs][tr],y[tr]);p=m.predict_proba(R[cs][te]);print(n,'Brier %.4f'%((p-O)**2).sum(1).mean());
    for lo,hi in((.2,.3),(.3,.5)):
        z=(p[:,3]>=lo)&(p[:,3]<hi);print('   worse',lo,hi,z.sum(),R.i[te][z].nunique(),'said %.2f true %.2f'%(p[z,3].mean(),O[z,3].mean()) if z.any() else '')
    return p
run(cols,'live');
fr=lambda q:(len(q),q.i.nunique(),(np.bincount(q.y,minlength=4)/max(len(q),1)).round(2))
print('like Iran d90<25,d365>1000',fr(R[(R.d90<25)&(R.d365>1000)]));print('like Lebanon d90 25-100,d365>1000',fr(R[R.d90.between(25,100)&(R.d365>1000)]))
print('d90>5000',fr(R[R.d90>5000]),'Ukraine since 2022',fr(R[(R.d90>5000)&(R.t>'2022-06')&(R.i==R[R.d90>20000].i.mode()[0])]))
print('like AfPak',fr(R[(R.d90<60)&(R.d365.between(300,1000))]))
# shrink toward shares, weight chosen inside the training years only
a=(R.t<='2002-12-01').values;b=((R.t>='2004-01-01')&(R.t<='2010-12-01')).values
m=make_pipeline(StandardScaler(),LogisticRegression(max_iter=3000)).fit(R[cols][a],y[a]);p=m.predict_proba(R[cols][b]);s=np.bincount(y[a],minlength=4)/a.sum();o=np.eye(4)[y[b]]
for w in(0,.1,.2,.3):print('shrink',w,round((((1-w)*p+w*s-o)**2).sum(1).mean(),4))
