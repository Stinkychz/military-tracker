import pandas as pd
G={'ALG':'DZA','ANG':'AGO','AUL':'AUS','AUS':'AUT','BAH':'BHR','BHU':'BTN','BNG':'BGD','BOS':'BIH','BOT':'BWA','BUI':'BDI','BUL':'BGR','CAM':'KHM','CAO':'CMR','CDI':'CIV','CEN':'CAF','CHA':'TCD','CON':'COG','COS':'CRI','CRO':'HRV','CZR':'CZE','DEN':'DNK','DRC':'COD','DRV':'VNM','VTM':'VNM','EQG':'GNQ','FRN':'FRA','GAM':'GMB','GMY':'DEU','GRG':'GEO','GUA':'GTM','GUI':'GIN','HAI':'HTI','HON':'HND','ICE':'ISL','INS':'IDN','IRE':'IRL','KUW':'KWT','KYR':'KGZ','KZK':'KAZ','LAT':'LVA','LEB':'LBN','LES':'LSO','LIB':'LBY','LIT':'LTU','MAA':'MRT','MAC':'MKD','MAL':'MYS','MLD':'MDA','MNG':'MNE','MOR':'MAR','MYA':'MMR','MZM':'MOZ','NEP':'NPL','NIG':'NGA','NIR':'NER','NTH':'NLD','OMA':'OMN','PAL':'PLW','PHI':'PHL','POR':'PRT','ROK':'KOR','ROM':'ROU','RUM':'ROU','SAF':'ZAF','SAL':'SLV','SIE':'SLE','SIN':'SGP','SLO':'SVK','SLV':'SVN','SOL':'SLB','SPN':'ESP','SRI':'LKA','SUD':'SDN','SWA':'SWZ','SWD':'SWE','SWZ':'CHE','TAJ':'TJK','TAW':'TWN','TAZ':'TZA','THI':'THA','TOG':'TGO','TRI':'TTO','UAE':'ARE','UKG':'GBR','YUG':'SRB','ZAM':'ZMB','ZIM':'ZWE','KOS':'KSV','LBR':'LBR','SSD':'SSD'}
# GDELT older codes folded into one: see fold()
FOLD={'ROM':'ROU','YUG':'SRB','SCG':'SRB','TMP':'TLS','ZAR':'COD','PSE':'PSE','KSV':'KSV','WBG':'PSE','GZS':'PSE'}
V={14,16,17,20,21}
def load():
    I=pd.read_csv('/tmp/lab/mid/MIDIP_5.01.csv'); out=[]
    for _,g in I.groupby('incidnum'):
        A=g[g.action.isin(V)]
        for r in A.itertuples():
            for s in g[g.insidea!=r.insidea].itertuples():
                d=r.stday if r.stday>0 else 15
                if r.stmon<1: continue
                out.append((G.get(r.stabb,r.stabb),G.get(s.stabb,s.stabb),pd.Timestamp(r.styear,r.stmon,min(d,28 if r.stday<0 else d)),'mid'))
    num={}
    for r in I[['stabb','ccode']].drop_duplicates().itertuples(): num[r.ccode]=G.get(r.stabb,r.stabb)
    num.update({678:'YEM',316:'CZE',345:'SRB'})
    for f in ['/tmp/lab/ged/GEDEvent_v26_1.csv','/tmp/lab/c_26_01_26_09.csv','/tmp/lab/c_26_0_10.csv']:
        e=pd.read_csv(f,low_memory=False);e=e[(e.type_of_violence==1)&e.gwnoa.notna()&e.gwnob.notna()&(e.date_prec<=3)]
        e=e[['gwnoa','gwnob','date_start']].drop_duplicates()
        for r in e.itertuples():
            for a in str(r.gwnoa).split(';'):
                for b in str(r.gwnob).split(';'):
                    a_,b_=num.get(int(float(a))),num.get(int(float(b)))
                    if a_ and b_:
                        t=pd.Timestamp(r.date_start[:10]); out+= [(a_,b_,t,'ucdp'),(b_,a_,t,'ucdp')]
    return pd.DataFrame(out,columns=['a','b','t','src']).drop_duplicates()
if __name__=='__main__':
    d=load();d.to_pickle('/tmp/v2/labels.pkl');print(len(d),d.src.value_counts().to_dict());print(d.groupby(d.t.dt.year).size().to_dict())
    m=d[d.src=='mid'];print(m.groupby(['a','b']).size().sort_values(ascending=False).head(25))
