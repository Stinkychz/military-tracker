// Official US sources that answer without an account. All are US government works or marked public domain by the publisher.
const article = (host, type, site) => `https://www.${host}/DesktopModules/ArticleCS/RSS.ashx?ContentType=${type}&Site=${site}&max=20`;
export const NEWS = {
  'navy.mil': ['US Navy', article('navy.mil', 1, 1067)],
  'marines.mil': ['US Marine Corps', article('marines.mil', 1, 481)],
  'af.mil': ['US Air Force', article('af.mil', 1, 1)],
  'war.gov releases': ['US Department of War', article('war.gov', 9, 945)],
  'war.gov news': ['US Department of War', article('war.gov', 1, 945)],
};
export const DVIDS = 'https://www.dvidshub.net';
// Forces that move or sit overseas, by their DVIDS page name.
export const UNITS = `USARCENT ASG-KU AFCENT USNF-5F 379AEW 378AEW 386AEW SOUTHCOM DMA-GTMO JTF-B CJTFHOA SETAF-AF USArmyEURAF VCorps 7ATC 21TSC 10AAMDC USAFE 173IBCT-A
USARJ EighthArmy 2ID PACAFPA USNF-7F CSS15 III-MEF 3MD MRF-D 7ID 25ID 11MEU 13MEU 22MEU 24MEU 26MEU 31MEU MRF-SEA
HQ-82ABN 2BCT-82ABN 18ABN HQ-10MT HQ-1CD 1BCT-1CD 3BCT-1CD 1ID-HQ 1ABCT 3BCT-1ID HQ-1AD 1ABCT-1AD USNORTHCOM`.split(/\s+/);
export const troopFile = (yymm) => `https://dwp.dmdc.osd.mil/dwp/api/download?fileName=DMDC_Website_Location_Report_${yymm}.xlsx&groupName=milRegionCountry`;
export const TROOP_PAGE = 'https://dwp.dmdc.osd.mil/dwp/app/dod-data-reports/workforce-reports';
export const MIRTA = 'https://services7.arcgis.com/n1YM8pTrFmm7L4hs/ArcGIS/rest/services/mirta/FeatureServer/0/query?where=1%3D1&outFields=OBJECTID,FEATURENAME,SITENAME,SITEREPORTINGCOMPONENT,SITEOPERATIONALSTATUS,STATENAMECODE,ISJOINTBASE&outSR=4326&resultRecordCount=2000&f=json';
export const MIRTA_PAGE = 'https://geospatial-usace.opendata.arcgis.com/maps/fc0f38c5a19a46dbacd92f2fb823ef8c/about';
