from t import *
I=pd.read_csv('/tmp/lab/mid/MIDIP_5.01.csv');I=I[I.stmon>0]
E=[]
for _,g in I.groupby('incidnum'):
    for r in g.itertuples():
        if r.action<1: continue
        for s in g[g.insidea!=r.insidea].itertuples():
            E.append((G.get(r.stabb,r.stabb),G.get(s.stabb,s.stabb),d0(pd.Timestamp(r.styear,r.stmon,min(r.stday if r.stday>0 else 15,28 if r.stday<0 else 31))),r.action))
E=pd.DataFrame(E,columns=['a','b','d','act']).drop_duplicates()
H={k:g for k,g in E.groupby(['a','b'])}
def cnt(a,b,d,S):
    g=H.get((a,b)); return 0 if g is None else int(((g.d<=d)&(g.d>d-60)&g.act.isin(S)).sum())
def feat(a,b,d): return [math.log(last(a,b,d)),math.log(last(b,a,d)),math.log1p(cnt(a,b,d,{1,2,3,4,5,6})),math.log1p(cnt(a,b,d,{7,11,12,13})),math.log1p(cnt(a,b,d,{8,9,10})),math.log1p(cnt(b,a,d,set(range(1,22))))]
FN=['A last hit B','B last hit A','threats','shows','alerts','B acts']
if __name__=='__main__':
    S=E[E.act.between(1,10)&(E.d<d0('2014-10-01'))][['a','b','d']].drop_duplicates();S=S[S.d>=d0('1993-01-01')]
    S['y']=[outcome(a,b,d) for a,b,d in S[['a','b','d']].itertuples(index=False)]
    S['past']=[past(a,b,d) for a,b,d in S[['a','b','d']].itertuples(index=False)]
    X=np.array([feat(a,b,d) for a,b,d in S[['a','b','d']].itertuples(index=False)]);y=S.y.values
    tr=S.d.values<d0('2004-10-01');te=S.d.values>=d0('2005-01-01');print(len(S),tr.sum(),te.sum(),y[tr].mean(),y[te].mean(),S[['a','b']].drop_duplicates().shape)
    rep(y[te],np.full(te.sum(),y[tr].mean()),'average');out={}
    for n,c in {'A track':[0],'both track':[0,1],'words+hw':[2,3,4],'A track+acts':[0,2,3,4],'both track+acts':[0,1,2,3,4],'all':[0,1,2,3,4,5],'both+B acts':[0,1,5]}.items():
        m=make_pipeline(StandardScaler(),LogisticRegression()).fit(X[tr][:,c],y[tr]);p=m.predict_proba(X[te][:,c])[:,1];out[n]=p;rep(y[te],p,n);print('    ',[FN[i] for i in c],(m[-1].coef_[0]).round(2))
    g=(S.a+S.b).values[te];u=np.unique(g);ix=[np.where(g==k)[0] for k in u];rng=np.random.default_rng(0)
    def bt(p,q):
        dl=(p-y[te])**2-(q-y[te])**2;s=np.array([(dl[i].sum(),len(i)) for i in ix]);b=[(lambda z:z[:,0].sum()/z[:,1].sum())(s[rng.integers(0,len(u),len(u))]) for _ in range(2000)];return dl.mean().round(4),np.percentile(b,[2.5,97.5]).round(4)
    print('gain both over avg',bt(np.full(te.sum(),y[tr].mean()),out['both track']),'both over A',bt(out['A track'],out['both track']),'all over both',bt(out['both track'],out['all']))
    np.savez('t3.npz',X=X,y=y,tr=tr,te=te);S.to_pickle('t3.pkl')
