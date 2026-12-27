// Where China's and Russia's ships belong. The lists give a port for a few ships and only the fleet for most.
// A port goes into `homePort` and `home`; a fleet goes into `fleet` and stays off the map, because a fleet has several bases.
const PORT = { zhoushan: ['Zhoushan', 30.0106, 122.0656], zhanjiang: ['Zhanjiang', 21.2, 110.42], qingdao: ['Qingdao', 36.0958, 120.3132], 'dalian naval academy': ['Dalian', 38.87, 121.56], severomorsk: ['Severomorsk', 69.075, 33.42], baltiysk: ['Baltiysk', 54.64, 19.89], vladivostok: ['Vladivostok', 43.11, 131.89], novorossiysk: ['Novorossiysk', 44.72, 37.8], sevastopol: ['Sevastopol', 44.62, 33.53], kaspiysk: ['Kaspiysk', 42.87, 47.66], kronstadt: ['Kronstadt', 59.98, 29.76] };
// Carriers: US report on China's military of December 2025, and China's own reports of Fujian joining the fleet at Sanya.
const SHIP = { 'CN|16': ['Yuchi, Qingdao', 35.7236, 119.9967], 'CN|17': ['Yulin, Hainan', 18.225, 109.555], 'CN|18': ['Yulin, Hainan', 18.225, 109.555] };
const FLEETS = [['CN', /north sea fleet/i, 'North Sea Fleet'], ['CN', /east sea fleet/i, 'East Sea Fleet'], ['CN', /south sea fleet/i, 'South Sea Fleet'], ['RU', /northern/i, 'Northern Fleet'], ['RU', /pacific/i, 'Pacific Fleet'], ['RU', /baltic/i, 'Baltic Fleet'], ['RU', /black sea/i, 'Black Sea Fleet'], ['RU', /caspian/i, 'Caspian Flotilla']];
export function setHomes(units) {
  for (const u of units) {
    if (!['CN', 'RU'].includes(u.country)) continue;
    const said = u.homePort || '', fleets = FLEETS.filter(([c, re]) => c === u.country && re.test(said)), own = SHIP[`${u.country}|${u.hull}`], port = own || PORT[said.trim().toLowerCase()];
    if (fleets.length === 1) u.fleet = fleets[0][2];
    if (/fleet|flotilla/i.test(said)) u.homePort = ''; // several fleets, or one: either way no port is named
    if (port) { u.homePort = port[0]; u.home = { lat: port[1], lon: port[2] }; }
  }
  return units;
}
