const forecastCities = {
  seoul:'lat=37.5665&lon=126.9780', jeonju:'lat=35.8242&lon=127.1480',
  ulsan:'lat=35.5384&lon=129.3114', jeju:'lat=33.4996&lon=126.5312',
  muju:'lat=36.0063&lon=127.6608', tongyeong:'lat=34.8544&lon=128.4332'
};
const weatherZone = 9 * 3600000;
const weatherDate = time => new Date(time + weatherZone).toISOString().slice(0,10);
const weatherSymbol = data => data.next_1_hours?.summary?.symbol_code ||
  data.next_6_hours?.summary?.symbol_code || data.next_12_hours?.summary?.symbol_code || '';
const forecastCache = new Map();
const forecastRequests = new Map();

export function formatSeoulForecast(payload, now = Date.now()) {
  const updated = Date.parse(payload?.properties?.meta?.updated_at);
  const series = payload?.properties?.timeseries;
  if (!Number.isFinite(updated) || Math.abs(now-updated) > 24*3600000 || !Array.isArray(series)) return null;
  const points = series.map(({time,data})=>({
    time:Date.parse(time), temperature:data?.instant?.details?.air_temperature, data
  })).filter(point=>Number.isFinite(point.time) && Number.isFinite(point.temperature));
  if (!points.length) return null;
  const nearest = (entries, time) => entries.reduce((a,b)=>Math.abs(a.time-time) <= Math.abs(b.time-time) ? a : b);
  const current = nearest(points,now);
  if (Math.abs(current.time-now) > 3*3600000) return null;
  const midnight = Date.parse(weatherDate(now)+'T00:00:00+09:00');
  const days = Array.from({length:7},(_,index)=>{
    const start = midnight + index*86400000;
    const entries = points.filter(point=>point.time >= start && point.time < start+86400000);
    if (!entries.length) return null;
    const noon = nearest(entries,start+12*3600000);
    const temps = entries.map(point=>point.temperature);
    return {date:weatherDate(start), high:Math.round(Math.max(...temps)), low:Math.round(Math.min(...temps)), symbol:weatherSymbol(noon.data)};
  }).filter(Boolean);
  const hourly = points.filter(point=>point.time > current.time && point.time < now+86400000).slice(0,24).map(point=>({
    at:new Date(point.time).toISOString(), temperature:Math.round(point.temperature), symbol:weatherSymbol(point.data)
  }));
  const details = current.data.instant.details;
  return {temperature:Math.round(current.temperature), symbol:weatherSymbol(current.data),
    humidity:details.relative_humidity, wind:details.wind_speed, updatedAt:new Date(updated).toISOString(),days,hourly};
}

export async function cityWeather(city) {
  if (!Object.hasOwn(forecastCities,city)) return new Response(null,{status:404});
  const now = Date.now();
  let cached = forecastCache.get(city);
  if (!cached || cached.expires <= now) {
    if (!forecastRequests.has(city)) {
      forecastRequests.set(city,updateCityWeather(city).finally(()=>forecastRequests.delete(city)));
    }
    try { cached = await forecastRequests.get(city); }
    catch { return Response.json({unavailable:true},{status:503,headers:{'Cache-Control':'no-store'}}); }
  }
  const seconds = Math.max(0,Math.min(900,Math.floor((cached.expires-now)/1000)));
  return Response.json(cached.data,{headers:{'Cache-Control':'public, max-age='+seconds}});
}

async function updateCityWeather(city) {
  const response = await fetch('https://api.met.no/weatherapi/locationforecast/2.0/compact?'+forecastCities[city],{
    signal:AbortSignal.timeout(6500),
    headers:{'User-Agent':'CheonglaRadio/1.0 https://cheongla-radio.logincj.chatgpt.site/'}
  });
  if (!response.ok) throw new Error('Forecast unavailable');
  const data = formatSeoulForecast(await response.json());
  if (!data) throw new Error('Invalid forecast');
  const expires = Date.parse(response.headers.get('Expires'));
  const record = {data,expires:Number.isFinite(expires) && expires > Date.now() ? expires : Date.now()+15*60000};
  forecastCache.set(city,record);
  return record;
}
